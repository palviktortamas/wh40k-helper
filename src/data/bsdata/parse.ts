/**
 * Turns a BSData catalogue into the app's internal model.
 *
 * Scope note: this parser produces what the *datasheet browser* needs, and
 * preserves the raw constraint/association graph untouched so the Phase 2
 * constraint evaluator can work from the source of truth rather than from a
 * lossy summary. It does not evaluate modifiers — a datasheet's displayed
 * points are the base cost; conditional costs are a roster-time concern.
 */

import type {
  Catalogue,
  GameSystem,
  Profile,
  SelectionEntry,
  SelectionEntryGroup,
  EntryLink,
  CategoryEntry,
  Modifier,
  Rule,
} from './schema'
import { COST_TYPE } from './schema'
import { titleCase } from '@/missions/types'
import { abilityText, classifyProfile } from './profiles'
import type {
  Ability,
  Datasheet,
  Detachment,
  ModelEntry,
  ParsedCatalogue,
  UnitStats,
  WeaponProfile,
} from '../model'

/**
 * Bump when the parsed model changes shape or content; installed catalogues
 * with an older number are re-parsed from their stored raw text at app start.
 * 2: datasheet abilities no longer follow group links (Crusade tree), detachment
 *    rules and enhancement texts added (Phase 5).
 * 3: linked library catalogues are indexed; datasheets are discovered through the
 *    catalogue's root entry links (Phase 6, second-faction test).
 * 4: Force Dispositions are stored title-cased whichever source they came from,
 *    so an army holding several detachments shows one casing.
 * 5: weapon profiles reached only through a shared option tree (the Crusade
 *    relics every datasheet links) are flagged `shared`, so the datasheet no
 *    longer offers weapons the unit has no access to.
 * 6: profiles are classified by their characteristics rather than by the name
 *    of their type, so abilities and weapons a codex files under a type of its
 *    own invention (psychic abilities, aura tables, a star god's attacks) are
 *    no longer dropped; an ability keeps that type name as its heading.
 * 7: a rule linked with a `name` modifier keeps the value the link appends —
 *    the number that is the whole point of the rule on that unit — and a
 *    transport's capacity is listed as an ability like the datasheet prints it.
 * 8: an ability the data hides unless the army holds a detachment records
 *    which (`onlyWith`), so an army without it no longer gets the rule.
 * 9: an ability hidden unless a character is attached records which
 *    (`onlyWithAttached`); enhancements nested in a unit are no longer its own
 *    abilities; rule links on nested model entries are collected; identical
 *    weapon profiles on one unit are one weapon; a relic weapon's enhancement
 *    text is its profile.
 * 10: a datasheet carries the price list's wargear prices (`wargearPoints`).
 */
export const PARSER_VERSION = 10

const FACTION_PREFIX = 'faction:'
/** The roster setup entry's role — army configuration, not a unit. */
const CONFIGURATION_ROLE = 'Configuration'
/** BSData tags variants in brackets: "Some Unit [Legends]". */
const VARIANT_TAG = /\s*\[([^\]]+)\]\s*$/

type Index = {
  entries: Map<string, SelectionEntry>
  groups: Map<string, SelectionEntryGroup>
  profiles: Map<string, Profile>
  rules: Map<string, Rule>
  categories: Map<string, CategoryEntry>
}

const characteristic = (profile: Profile, name: string): string | undefined => {
  const hit = profile.characteristics?.find((c) => c.name.toLowerCase() === name.toLowerCase())
  const text = hit?.$text?.trim()
  return text ? text : undefined
}

/**
 * The name a link gives the rule it points at.
 *
 * A shared rule is named once in the source and every datasheet that links it
 * appends its own value through a `name` modifier on the link: the D3, the 12,
 * the 5+, the 9". That value is the only part of the rule that differs per
 * unit — how far, how many, on what roll — so reading `rule.name` on its own
 * hands the owner a rule with the answer cut off.
 *
 * Only unconditional modifiers are applied. A conditional rename depends on
 * what a roster settles, which is the evaluator's business, not a datasheet's.
 * The sources spell out a `join` only when they want a non-breaking space; the
 * rest mean an ordinary one — run together, the name and its value read as one
 * unpronounceable word.
 */
function linkedName(base: string, modifiers: Modifier[] | undefined): string {
  let name = base
  for (const mod of modifiers ?? []) {
    if (mod.field !== 'name') continue
    if (mod.conditions?.length || mod.conditionGroups?.length || mod.repeats?.length) continue
    if (typeof mod.value === 'boolean') continue
    const value = String(mod.value).trim()
    if (!value) continue
    if (mod.type === 'append') name = `${name}${mod.join ?? ' '}${value}`
    else if (mod.type === 'set') name = value
  }
  return name.trim()
}

/**
 * The entries a link is shown only alongside: a `set hidden` modifier whose
 * every condition is "the army holds fewer than 1 of X". That is how the data
 * gives a unit an extra rule with one detachment (a psychic power, a Deep
 * Strike), and listing it regardless hands every army a rule only that
 * detachment grants. Any other condition is left alone — the rule is listed.
 */
function onlyWith(modifiers: Modifier[] | undefined, index: Index): string[] | undefined {
  for (const mod of modifiers ?? []) {
    if (mod.field !== 'hidden' || mod.type !== 'set' || String(mod.value) !== 'true') continue
    if (mod.conditionGroups?.length || mod.repeats?.length || !mod.conditions?.length) continue
    const absent = mod.conditions.every(
      (c) =>
        c.type === 'lessThan' &&
        c.value === 1 &&
        c.field === 'selections' &&
        (c.scope === 'force' || c.scope === 'roster') &&
        c.childId !== undefined,
    )
    if (!absent) continue
    return mod.conditions.map((c) => index.entries.get(c.childId!)?.name ?? c.childName ?? c.childId!)
  }
  return undefined
}

/**
 * The characters a link is shown only while attached: a `set hidden` modifier
 * whose every condition is "fewer than 1 association" on the unit itself (or
 * its root entry) — a Feel No Pain the unit has only with its Technomancer, a
 * Stealth only with an attached character. The condition's `childId` names the
 * character's datasheet; `any` (or none) means any attached character, which is
 * recorded as an empty list. Anything fancier is left alone — the rule is listed.
 */
function onlyWithAttached(modifiers: Modifier[] | undefined, index: Index): string[] | undefined {
  for (const mod of modifiers ?? []) {
    if (mod.field !== 'hidden' || mod.type !== 'set' || String(mod.value) !== 'true') continue
    if (mod.conditionGroups?.length || mod.repeats?.length || !mod.conditions?.length) continue
    const absent = mod.conditions.every(
      (c) =>
        c.type === 'lessThan' &&
        c.value === 1 &&
        c.field === 'associations' &&
        (c.scope === 'self' || c.scope === 'root-entry'),
    )
    if (!absent) continue
    const named = mod.conditions.map((c) =>
      !c.childId || c.childId === 'any' ? undefined : (index.entries.get(c.childId)?.name ?? c.childName ?? c.childId),
    )
    return named.some((n) => n === undefined) ? [] : (named as string[])
  }
  return undefined
}

/** What a link makes an ability depend on: detachments held, characters attached. */
type Needs = { onlyWith?: string[]; onlyWithAttached?: string[] }

function needsOf(modifiers: Modifier[] | undefined, index: Index): Needs | undefined {
  const onlyWithNames = onlyWith(modifiers, index)
  const attached = onlyWithAttached(modifiers, index)
  return onlyWithNames || attached
    ? { ...(onlyWithNames ? { onlyWith: onlyWithNames } : {}), ...(attached ? { onlyWithAttached: attached } : {}) }
    : undefined
}

/** Weapon keyword cells read "Sustained Hits 1, Lethal Hits" or "-". */
const splitKeywords = (raw: string | undefined): string[] =>
  !raw || raw === '-'
    ? []
    : raw
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)

function buildIndex(gs: GameSystem, cat: Catalogue, libraries: Catalogue[]): Index {
  const index: Index = {
    entries: new Map(),
    groups: new Map(),
    profiles: new Map(),
    rules: new Map(),
    categories: new Map(),
  }

  // Shared nodes are addressed by id from anywhere in these files, so index them
  // all and let the catalogue win on collision (it is the most specific source).
  // Libraries are the catalogues this one imports through `catalogueLinks` -
  // some factions keep every datasheet there and the catalogue is only links.
  for (const source of [gs, ...libraries, cat]) {
    for (const e of source.sharedSelectionEntries ?? []) indexEntry(e, index)
    for (const g of source.sharedSelectionEntryGroups ?? []) indexGroup(g, index)
    for (const p of source.sharedProfiles ?? []) index.profiles.set(p.id, p)
    for (const r of [...(source.sharedRules ?? []), ...(source.rules ?? [])])
      index.rules.set(r.id, r)
    for (const c of source.categoryEntries ?? []) index.categories.set(c.id, c)
  }
  return index
}

function indexEntry(entry: SelectionEntry, index: Index): void {
  index.entries.set(entry.id, entry)
  for (const p of entry.profiles ?? []) index.profiles.set(p.id, p)
  for (const r of entry.rules ?? []) index.rules.set(r.id, r)
  for (const child of entry.selectionEntries ?? []) indexEntry(child, index)
  for (const group of entry.selectionEntryGroups ?? []) indexGroup(group, index)
}

function indexGroup(group: SelectionEntryGroup, index: Index): void {
  index.groups.set(group.id, group)
  for (const child of group.selectionEntries ?? []) indexEntry(child, index)
  for (const nested of group.selectionEntryGroups ?? []) indexGroup(nested, index)
}

/**
 * Collects every profile reachable from an entry: its own, those pulled in by
 * infoLinks, and those on nested entries (a model's weapons hang off the model,
 * not the unit). Depth is bounded because entry links can form cycles.
 */
function collectProfiles(
  entry: SelectionEntry | SelectionEntryGroup,
  index: Index,
  seen: Set<string>,
  depth = 0,
  /**
   * Whether to follow entry links that point at shared *groups*. A datasheet's
   * own abilities must not: those links are the option trees every unit shares
   * (Crusade upgrades, Enhancements, the Warlord pick), hidden until a
   * condition holds, and following them made every datasheet carry hundreds of
   * abilities that are not its own. Weapons still need them.
   */
  followGroupLinks = true,
  /** Filled with the detachments a profile reached through a link needs — see `onlyWith`. */
  needs?: Map<string, Needs>,
): Profile[] {
  if (depth > 8) return []
  const out: Profile[] = []

  const visitEntry = (node: SelectionEntry) => {
    if (seen.has(node.id)) return
    seen.add(node.id)
    for (const p of node.profiles ?? []) if (!seen.has(p.id)) (seen.add(p.id), out.push(p))
    for (const link of node.infoLinks ?? []) {
      if (link.type !== 'profile') continue
      const target = index.profiles.get(link.targetId)
      if (!target || seen.has(target.id)) continue
      seen.add(target.id)
      out.push(target)
      const required = needsOf(link.modifiers, index)
      if (required && needs) needs.set(target.id, required)
    }
    for (const child of node.selectionEntries ?? []) visitEntry(child)
    for (const group of node.selectionEntryGroups ?? []) visitGroup(group)
    for (const link of node.entryLinks ?? []) visitLink(link)
  }

  const visitGroup = (node: SelectionEntryGroup) => {
    if (seen.has(node.id)) return
    seen.add(node.id)
    for (const child of node.selectionEntries ?? []) visitEntry(child)
    for (const nested of node.selectionEntryGroups ?? []) visitGroup(nested)
    for (const link of node.entryLinks ?? []) visitLink(link)
  }

  const visitLink = (link: EntryLink) => {
    if (link.type !== 'selectionEntry' && !followGroupLinks) return
    const target =
      link.type === 'selectionEntry'
        ? index.entries.get(link.targetId)
        : index.groups.get(link.targetId)
    if (!target) return
    out.push(...collectProfiles(target, index, seen, depth + 1, followGroupLinks, needs))
    for (const child of link.selectionEntries ?? []) visitEntry(child)
    for (const nested of link.entryLinks ?? []) visitLink(nested)
  }

  if ('type' in entry && (entry as SelectionEntry).type) visitEntry(entry as SelectionEntry)
  else visitGroup(entry as SelectionEntryGroup)

  return out
}

const hasEnhancementCost = (entry: SelectionEntry): boolean =>
  (entry.costs?.find((c) => c.typeId === COST_TYPE.enhancements)?.value ?? 0) > 0

/**
 * Every entry nested in a datasheet by its own tree (entries, groups and links
 * to entries — not links to shared groups, see `collectProfiles`), told apart
 * by whether an Enhancement-cost entry sits above it. Such an entry is an
 * upgrade the army may pay for, not something the unit is.
 */
function nestedEntries(entry: SelectionEntry, index: Index): { node: SelectionEntry; enhancement: boolean }[] {
  const out: { node: SelectionEntry; enhancement: boolean }[] = []
  const seen = new Set<string>([entry.id])
  const visitEntry = (node: SelectionEntry, under: boolean, depth: number) => {
    if (seen.has(node.id) || depth > 8) return
    seen.add(node.id)
    const enhancement = under || hasEnhancementCost(node)
    out.push({ node, enhancement })
    for (const child of node.selectionEntries ?? []) visitEntry(child, enhancement, depth + 1)
    for (const group of node.selectionEntryGroups ?? []) visitGroup(group, enhancement, depth + 1)
    for (const link of node.entryLinks ?? []) visitLink(link, enhancement, depth + 1)
  }
  const visitGroup = (group: SelectionEntryGroup, under: boolean, depth: number) => {
    if (seen.has(group.id) || depth > 8) return
    seen.add(group.id)
    for (const child of group.selectionEntries ?? []) visitEntry(child, under, depth + 1)
    for (const nested of group.selectionEntryGroups ?? []) visitGroup(nested, under, depth + 1)
    for (const link of group.entryLinks ?? []) visitLink(link, under, depth + 1)
  }
  const visitLink = (link: EntryLink, under: boolean, depth: number) => {
    if (link.type !== 'selectionEntry') return
    const target = index.entries.get(link.targetId)
    if (target) visitEntry(target, under, depth)
    for (const child of link.selectionEntries ?? []) visitEntry(child, under, depth)
  }
  for (const child of entry.selectionEntries ?? []) visitEntry(child, false, 1)
  for (const group of entry.selectionEntryGroups ?? []) visitGroup(group, false, 1)
  for (const link of entry.entryLinks ?? []) visitLink(link, false, 1)
  return out
}

const toStats = (p: Profile): UnitStats => ({
  name: p.name,
  ...(characteristic(p, 'M') !== undefined ? { m: characteristic(p, 'M')! } : {}),
  ...(characteristic(p, 'T') !== undefined ? { t: characteristic(p, 'T')! } : {}),
  ...(characteristic(p, 'SV') !== undefined ? { sv: characteristic(p, 'SV')! } : {}),
  ...(characteristic(p, 'W') !== undefined ? { w: characteristic(p, 'W')! } : {}),
  ...(characteristic(p, 'LD') !== undefined ? { ld: characteristic(p, 'LD')! } : {}),
  ...(characteristic(p, 'OC') !== undefined ? { oc: characteristic(p, 'OC')! } : {}),
  ...(characteristic(p, 'InSv') !== undefined ? { invSv: characteristic(p, 'InSv')! } : {}),
})

const toWeapon = (p: Profile, kind: 'ranged' | 'melee', shared = false): WeaponProfile => ({
  id: p.id,
  name: p.name,
  kind,
  ...(characteristic(p, 'Range') !== undefined ? { range: characteristic(p, 'Range')! } : {}),
  ...(characteristic(p, 'A') !== undefined ? { a: characteristic(p, 'A')! } : {}),
  ...(characteristic(p, kind === 'ranged' ? 'BS' : 'WS') !== undefined
    ? { skill: characteristic(p, kind === 'ranged' ? 'BS' : 'WS')! }
    : {}),
  ...(characteristic(p, 'S') !== undefined ? { s: characteristic(p, 'S')! } : {}),
  ...(characteristic(p, 'AP') !== undefined ? { ap: characteristic(p, 'AP')! } : {}),
  ...(characteristic(p, 'D') !== undefined ? { d: characteristic(p, 'D')! } : {}),
  keywords: splitKeywords(characteristic(p, 'Keywords')),
  ...(shared ? { shared: true } : {}),
})

/**
 * A unit that several model types carry the same gun (a mob's boss and its
 * boys, twin weapons on a walker) has one profile per carrier in the source, all
 * with their own ids. Counted by name, each such row would show the full count
 * again. Profiles that agree on every characteristic are one weapon; when only
 * the keywords differ the richer one stands for them (the datasheet lists the
 * weapon once, with the keywords it has).
 */
function dedupeWeapon(kept: WeaponProfile[], w: WeaponProfile): WeaponProfile[] {
  const same = kept.findIndex(
    (k) =>
      k.name === w.name && k.kind === w.kind && k.range === w.range && k.a === w.a &&
      k.skill === w.skill && k.s === w.s && k.ap === w.ap && k.d === w.d,
  )
  if (same < 0) return [...kept, w]
  const prev = kept[same]!
  const richer = w.keywords.length > prev.keywords.length ? w : prev
  // Reached through the unit's own tree if either copy was.
  const { shared: _a, ...rest } = richer
  const merged: WeaponProfile = prev.shared && w.shared ? richer : rest
  return kept.map((k, i) => (i === same ? merged : k))
}

/** Model entries are the nested `type: 'model'` entries of a unit. */
function collectModels(entry: SelectionEntry): ModelEntry[] {
  const models: ModelEntry[] = []

  const scanEntry = (node: SelectionEntry) => {
    if (node.type === 'model') {
      const parentBound = node.constraints ?? []
      const min = parentBound.find((c) => c.type === 'min')?.value
      const max = parentBound.find((c) => c.type === 'max')?.value
      models.push({
        id: node.id,
        name: node.name,
        ...(min !== undefined ? { min } : {}),
        ...(max !== undefined ? { max } : {}),
        optionGroupIds: (node.selectionEntryGroups ?? []).map((g) => g.id),
      })
    }
    for (const child of node.selectionEntries ?? []) scanEntry(child)
    for (const group of node.selectionEntryGroups ?? []) scanGroup(group)
  }
  const scanGroup = (group: SelectionEntryGroup) => {
    for (const child of group.selectionEntries ?? []) scanEntry(child)
    for (const nested of group.selectionEntryGroups ?? []) scanGroup(nested)
  }

  for (const child of entry.selectionEntries ?? []) scanEntry(child)
  for (const group of entry.selectionEntryGroups ?? []) scanGroup(group)
  // A single-model datasheet is itself the model.
  if (models.length === 0 && entry.type === 'model') {
    models.push({ id: entry.id, name: entry.name, optionGroupIds: [] })
  }
  return models
}

function toDatasheet(entry: SelectionEntry, index: Index): Datasheet {
  const profiles = collectProfiles(entry, index, new Set())
  // What each profile is, read from its characteristics (see profiles.ts).
  const kindOf = new Map(profiles.map((p) => [p.id, classifyProfile(p)]))
  const ofKind = (kind: 'stats' | 'weapon' | 'transport' | 'ability') =>
    profiles.filter((p) => kindOf.get(p.id)?.kind === kind)
  // Abilities come from the entry, its models and its infoLinks only — see collectProfiles.
  const needs = new Map<string, Needs>()
  const ownProfiles = collectProfiles(entry, index, new Set(), 0, false, needs)
  // …and so do the weapons the unit has real access to. The shared group links
  // reach the Crusade relic trees, which every datasheet in the game links, so
  // a weapon found only through those is flagged rather than offered.
  const own = new Set(ownProfiles.map((p) => p.id))

  const categoryNames = (entry.categoryLinks ?? []).map(
    (l) => index.categories.get(l.targetId)?.name ?? l.name ?? '',
  )
  const primaryLink = (entry.categoryLinks ?? []).find((l) => l.primary)
  const role = primaryLink
    ? (index.categories.get(primaryLink.targetId)?.name ?? primaryLink.name)
    : undefined

  const factionKeywords = categoryNames
    .filter((n) => n.toLowerCase().startsWith(FACTION_PREFIX))
    .map((n) => n.slice(FACTION_PREFIX.length).trim())
  const keywords = categoryNames.filter((n) => n && !n.toLowerCase().startsWith(FACTION_PREFIX))

  // An Enhancement the unit's own tree offers (Necron units list theirs inside
  // the datasheet) is an upgrade, so the rules text on it is not the unit's.
  const nested = nestedEntries(entry, index)
  const enhancementProfiles = new Set(
    nested
      .filter((n) => n.enhancement)
      .flatMap((n) => collectProfiles(n.node, index, new Set(), 0, false).map((p) => p.id)),
  )
  const abilities: Ability[] = ownProfiles.flatMap((p) => {
    const kind = classifyProfile(p)
    if (kind?.kind !== 'ability' || enhancementProfiles.has(p.id)) return []
    return [
      {
        id: p.id,
        name: p.name,
        kind: 'datasheet' as const,
        text: abilityText(p),
        // "Psychic Abilities", "Triarch Abilities": the codex's own heading,
        // without which a row called "1-2" means nothing on its own.
        ...(kind.group ? { group: kind.group } : {}),
        ...needs.get(p.id),
      },
    ]
  })
  // The capacity is printed on a real datasheet like any other rule, and "how
  // many fit?" is asked at the table, where the unit sheet lists abilities. So
  // it is listed as one, under the source's own heading, as well as kept on a
  // field of its own for the embark control.
  const ownTransport = ownProfiles.find((p) => classifyProfile(p)?.kind === 'transport')
  if (ownTransport) {
    abilities.push({
      id: ownTransport.id,
      name: ownTransport.typeName?.trim() || 'Transport',
      kind: 'datasheet',
      text: abilityText(ownTransport),
    })
  }

  // Rules linked by infoLink are faction/core rules shared across datasheets.
  // The links may sit on the unit or on one of its model entries (a lone
  // character's Deadly Demise hangs off the model), like profile links do.
  // Only model entries: a weapon's entry links the keyword rules it carries
  // (Assault, Anti-…), which are not abilities of the unit.
  const owners = nested.filter((n) => !n.enhancement && n.node.type === 'model').map((n) => n.node)
  for (const owner of [entry, ...owners]) {
    for (const link of owner.infoLinks ?? []) {
      if (link.type !== 'rule') continue
      const rule = index.rules.get(link.targetId)
      if (!rule || abilities.some((a) => a.id === rule.id && a.kind === 'faction')) continue
      abilities.push({
        id: rule.id,
        name: linkedName(rule.name, link.modifiers),
        kind: 'faction',
        text: rule.description ?? '',
        ...needsOf(link.modifiers, index),
      })
    }
  }

  const transport = ofKind('transport')[0]
  const points = entry.costs?.find((c) => c.typeId === COST_TYPE.points)?.value
  const variant = VARIANT_TAG.exec(entry.name)?.[1]

  return {
    id: entry.id,
    name: entry.name,
    ...(role ? { role } : {}),
    ...(variant ? { variant } : {}),
    keywords,
    factionKeywords,
    type: entry.type,
    stats: ofKind('stats').map(toStats),
    weapons: [
      ...ofKind('weapon')
        .filter((p) => kindOf.get(p.id)?.kind === 'weapon')
        .map((p) => {
          const kind = kindOf.get(p.id)
          const weapon = kind?.kind === 'weapon' ? kind.weapon : 'ranged'
          return toWeapon(p, weapon, !own.has(p.id))
        })
        .sort((a, b) => Number(a.kind === 'melee') - Number(b.kind === 'melee')),
    ].reduce(dedupeWeapon, [] as WeaponProfile[]),
    abilities,
    models: collectModels(entry),
    ...(transport && characteristic(transport, 'Capacity')
      ? { transportCapacity: characteristic(transport, 'Capacity')! }
      : {}),
    ...(points !== undefined ? { basePoints: points } : {}),
    associations: entry.associations ?? [],
    constraints: entry.constraints ?? [],
    sources: ['bsdata'],
  }
}

/**
 * Detachments are the entries that carry a non-zero Detachment Points cost.
 * That is the game system's own vocabulary for the 11e modular detachment
 * system, so it holds for any faction. Their remaining category links are the
 * Force Disposition(s) they may field.
 *
 * Verified 2026-09-13: this yields exactly the set the MFM mirror lists. The
 * `NDP Detachment` category noted in spec Appendix A.1 no longer exists in
 * catalogue revision 3 — do not key off it.
 */
function collectDetachments(cat: Catalogue, index: Index): Detachment[] {
  const detachments: Detachment[] = []
  const seen = new Set<string>()

  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const child of node) visit(child)
      return
    }
    if (!node || typeof node !== 'object') return
    const entry = node as SelectionEntry
    const dp = entry.costs?.find((c) => c.typeId === COST_TYPE.detachmentPoints)?.value
    if (dp !== undefined && dp > 0 && entry.id && !seen.has(entry.id)) {
      seen.add(entry.id)
      // One casing whatever the source shouts: an army may hold several
      // detachments and show their Force Dispositions side by side.
      const dispositions = (entry.categoryLinks ?? [])
        .map((l) => index.categories.get(l.targetId)?.name ?? l.name ?? '')
        .filter((name) => name && !/detachment/i.test(name))
        .map(titleCase)
      detachments.push({
        id: entry.id,
        name: entry.name,
        dp,
        forceDispositions: dispositions,
        enhancements: [],
        // The detachment's own rules hang off the entry (Phase 5 reminders read them).
        rules: [
          ...(entry.rules ?? []).map((r) => ({ id: r.id, name: r.name, kind: 'detachment' as const, text: r.description ?? '' })),
          ...(entry.infoLinks ?? [])
            .filter((l) => l.type === 'rule')
            .flatMap((l) => {
              const rule = index.rules.get(l.targetId)
              return rule
                ? [
                    {
                      id: rule.id,
                      name: linkedName(rule.name, l.modifiers),
                      kind: 'detachment' as const,
                      text: rule.description ?? '',
                    },
                  ]
                : []
            }),
        ],
        sources: ['bsdata'],
      })
    }
    for (const value of Object.values(node as Record<string, unknown>))
      if (value && typeof value === 'object') visit(value)
  }

  visit(cat)
  return detachments
}

/** "Name - Range 24", A 2, BS 4+, S 4, AP -1, D 2 [Assault, Heavy]" for a profile. */
function weaponSummary(p: Profile): string {
  const kind = classifyProfile(p)
  const melee = kind?.kind === 'weapon' && kind.weapon === 'melee'
  const parts = [
    ['Range', 'Range'],
    ['A', 'A'],
    [melee ? 'WS' : 'BS', melee ? 'WS' : 'BS'],
    ['S', 'S'],
    ['AP', 'AP'],
    ['D', 'D'],
  ]
    .map(([label, name]) => {
      const value = characteristic(p, name!)
      return value !== undefined ? (label === 'Range' ? `Range ${value}` : `${label} ${value}`) : undefined
    })
    .filter(Boolean)
  const keywords = splitKeywords(characteristic(p, 'Keywords'))
  return `${p.name} - ${parts.join(', ')}${keywords.length ? ` [${keywords.join(', ')}]` : ''}`
}

/**
 * Enhancements are the upgrade entries carrying an Enhancement cost, wherever
 * they sit in the tree; their rules text is an Abilities profile on the entry
 * (or reached through an infoLink). Keyed by entry id — the roster's `entryId`
 * for a taken enhancement — so Play Mode can find the text for a unit's picks.
 */
function collectEnhancements(cat: Catalogue, index: Index): Ability[] {
  const out: Ability[] = []
  const seen = new Set<string>()
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const child of node) visit(child)
      return
    }
    if (!node || typeof node !== 'object') return
    const entry = node as SelectionEntry
    const cost = entry.costs?.find((c) => c.typeId === COST_TYPE.enhancements)?.value
    if (cost !== undefined && cost > 0 && entry.id && entry.name && !seen.has(entry.id)) {
      seen.add(entry.id)
      const profiles = collectProfiles(entry, index, new Set())
      const ability = profiles.find((p) => classifyProfile(p)?.kind === 'ability')
      const rule = (entry.rules ?? [])[0]
      // A relic weapon has no rules text, only a profile: the profile is what
      // the owner is choosing, so it is the text.
      const weapon = profiles.find((p) => classifyProfile(p)?.kind === 'weapon')
      out.push({
        id: entry.id,
        name: entry.name,
        kind: 'enhancement',
        text: (ability && abilityText(ability)) || rule?.description || (weapon ? weaponSummary(weapon) : ''),
      })
    }
    for (const value of Object.values(node as Record<string, unknown>))
      if (value && typeof value === 'object') visit(value)
  }
  visit(cat)
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * The entries a catalogue offers at the root of a roster: the targets of its
 * root `entryLinks` (a catalogue that keeps its units in a library has nothing
 * else), the root links of libraries imported with `importRootEntries`, and -
 * as a fallback for older catalogues - its own shared entries with a primary
 * category. Order: link order, then the catalogue's own.
 */
export function rootEntries(
  cat: Catalogue,
  libraries: Catalogue[],
  entries: Map<string, SelectionEntry>,
): SelectionEntry[] {
  const seen = new Set<string>()
  const out: SelectionEntry[] = []
  const add = (e: SelectionEntry | undefined) => {
    if (e && !seen.has(e.id)) {
      seen.add(e.id)
      out.push(e)
    }
  }
  const linkedRoots = (source: Catalogue) => {
    for (const link of source.entryLinks ?? []) {
      if (link.type !== 'selectionEntry' || link.hidden) continue
      add(entries.get(link.targetId))
    }
  }
  linkedRoots(cat)
  const imported = new Set(
    (cat.catalogueLinks ?? []).filter((l) => l.importRootEntries).map((l) => l.targetId),
  )
  for (const lib of libraries) if (imported.has(lib.id)) linkedRoots(lib)
  for (const e of cat.sharedSelectionEntries ?? []) add(e)
  return out
}

export function parseCatalogue(gs: GameSystem, cat: Catalogue, libraries: Catalogue[] = []): ParsedCatalogue {
  const index = buildIndex(gs, cat, libraries)
  const unsupported: string[] = []

  // A datasheet is a root entry with a primary category link - that link is
  // the battlefield role, and only real datasheets carry one. Configuration is
  // the roster's own setup entry (the detachment picker), not a unit.
  // Which library an entry came from, so screens and the source check can tell
  // the faction's own units from imported ones (e.g. Legends fortifications).
  const libraryOf = new Map<string, string>()
  for (const lib of libraries) {
    for (const e of lib.sharedSelectionEntries ?? []) libraryOf.set(e.id, lib.name)
  }
  const datasheets = rootEntries(cat, libraries, index.entries)
    .filter((e) => (e.categoryLinks ?? []).some((l) => l.primary) && !e.hidden)
    .map((e) => {
      const sheet = toDatasheet(e, index)
      const library = libraryOf.get(e.id)
      return library ? { ...sheet, library } : sheet
    })
    .filter((d) => d.role !== CONFIGURATION_ROLE)
    .sort((a, b) => a.name.localeCompare(b.name))

  const detachments = [cat, ...libraries]
    .flatMap((source) =>
      collectDetachments(source, index).map((d) => (source === cat ? d : { ...d, library: source.name })),
    )
    .filter((d, i, all) => all.findIndex((o) => o.id === d.id) === i)
    .sort((a, b) => a.name.localeCompare(b.name))

  const rules: Ability[] = [...index.rules.values()].map((r) => ({
    id: r.id,
    name: r.name,
    kind: 'core',
    text: r.description ?? '',
  }))

  if (datasheets.length === 0) unsupported.push('No datasheets found — primary category links missing?')
  if (detachments.length === 0) unsupported.push('No detachments found — Detachment Points cost missing?')

  return {
    id: cat.id,
    name: cat.name,
    revision: cat.revision,
    gameSystemId: cat.gameSystemId,
    ...(cat.gameSystemRevision !== undefined ? { gameSystemRevision: cat.gameSystemRevision } : {}),
    datasheets,
    detachments,
    rules,
    enhancements: [cat, ...libraries]
      .flatMap((source) => collectEnhancements(source, index))
      .filter((e, i, all) => all.findIndex((o) => o.id === e.id) === i),
    unsupported,
  }
}
