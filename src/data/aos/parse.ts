/**
 * Age of Sigmar (4th edition) factions from Wahapedia's export
 * (https://wahapedia.ru/aos4/the-rules/data-export/). BSData has no AoS
 * source; Wahapedia's is complete and kept current: warscrolls, weapons,
 * abilities with their timing, points, and each faction's rules (battle
 * traits, formations, lores, heroic traits, artefacts, armies of renown).
 *
 * A warscroll becomes a `Datasheet`, so the browser and the Collection work as
 * they do for 40k. The characteristics go into the stat line's fields — Move
 * into `m`, Save `sv`, Control `oc`, Health `w`, Ward `invSv` — and a weapon's
 * Hit / Wound / Rend into `skill` / `s` / `ap`; the screens label them by game
 * (`data/games.ts`). This file knows the export's *format*; the content only
 * ever exists on the device and on the owner's server.
 */

import type { Ability, AosProfile, AosRuleGroup, Datasheet, ParsedCatalogue, RegimentOption, WeaponProfile } from '../model'
import { htmlToMarked } from '@/stratagems/marked'
import { parsePipeCsv } from '@/stratagems/parseCsv'
import { titleCase } from '@/missions/types'
import { fullTextKey, isCut } from './fullText'

export const AOS_EXPORT = 'https://wahapedia.ru/aos4'

/** The export files a faction is built from, by the bundle's own names. */
export const AOS_FILES = {
  factions: 'Factions.csv',
  warscrolls: 'Warscrolls.csv',
  abilities: 'Warscrolls_abilities.csv',
  weapons: 'Warscrolls_weapons.csv',
  keywords: 'Warscrolls_keywords.csv',
  factionAbilities: 'Faction_abilities.csv',
  subtypes: 'Faction_ability_subtypes.csv',
  organisation: 'Warscrolls_organisation.csv',
  rorFactions: 'Warscrolls_RoRfactions.csv',
  sources: 'Source.csv',
  lastUpdate: 'Last_update.csv',
} as const

export type AosExport = Record<keyof typeof AOS_FILES, string>

/** One faction's slice of the export: what is installed, kept and shared between devices. */
export type AosBundle = {
  factionId: string
  factionName: string
  /** The export's date, "2026-11-22 21:15:57". */
  version: string
  /** `subtypes` is absent from bundles saved before it was fetched. */
  files: Omit<AosExport, 'factions' | 'lastUpdate' | 'subtypes' | 'organisation' | 'rorFactions' | 'sources'> & {
    subtypes?: string
    organisation?: string
    /** The publications the warscrolls come from ("Legends Warscrolls" among them). */
    sources?: string
  }
  /**
   * Whole texts for the descriptions the export cut short (`fullText.ts`), by
   * `warscroll id|name key` for a warscroll's ability and `faction|name key`
   * for a faction rule.
   */
  fullTexts?: Record<string, string>
  /**
   * Points the faction page's battle profiles print for battle formations,
   * lores and enhancements, by name key (`fullTextKey`). The CSV files carry
   * none. Absent on bundles saved before it was read.
   */
  profilePoints?: Record<string, number>
  /**
   * Each warscroll's points as its own page prints them, by warscroll id. They win over the
   * CSV's Cost column, which can lag the site. Absent on bundles saved before it was read.
   */
  pagePoints?: Record<string, number>
  /** The core rules' commands, read from the core rules page at install (`commandBlocks`). */
  coreCommands?: { name: string; timing: string; cost: number; html: string }[]
}

/** Bump when the parsed model changes: installed factions re-parse from their bundle. */
export const AOS_PARSER_VERSION = 9

/** The id an installed AoS faction goes by, beside BSData's catalogue ids. */
export const aosCatalogueId = (factionId: string) => `aos:${factionId}`

/** The export's factions, for the install list. */
export function listAosFactions(factionsCsv: string): { id: string; name: string }[] {
  return parsePipeCsv(factionsCsv)
    .map((f) => ({ id: f['id'] ?? '', name: clean(f['name'] ?? '') }))
    .filter((f) => f.id && f.name)
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Keeps the header and the rows `keep` accepts — the files stay in the export's format. */
function cut(text: string, keep: (row: Record<string, string>) => boolean): string {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/)
  const header = lines[0] ?? ''
  const rows = parsePipeCsv(text)
  const kept = lines.slice(1).filter((line) => line.trim()).filter((_line, i) => rows[i] && keep(rows[i]!))
  return [header, ...kept].join('\n') + '\n'
}

/** Cuts one faction out of the whole export. */
export function cutBundle(full: AosExport, factionId: string): AosBundle {
  const faction = listAosFactions(full.factions).find((f) => f.id === factionId)
  if (!faction) throw new Error(`The export has no faction "${factionId}".`)
  const all = parsePipeCsv(full.warscrolls)
  const organisation = parsePipeCsv(full.organisation)
  // The Regiments of Renown this faction may take, and the warscrolls of their members.
  const renown = new Set(parsePipeCsv(full.rorFactions).filter((r) => r['faction_id'] === factionId).map((r) => r['warscroll_id']))
  const members = new Set<string>()
  const memberRows = organisation.filter((o) => renown.has(o['warscroll_id']))
  const byName = new Map<string, Record<string, string>[]>()
  if (memberRows.length > 0)
    for (const w of all) {
      if (w['virtual'] === 'true' || /regiment of renown/i.test(w['role'] ?? '')) continue
      const key = nameKey(clean(w['name'] ?? ''))
      byName.set(key, [...(byName.get(key) ?? []), w])
    }
  for (const row of memberRows) {
    const home = all.find((w) => w['id'] === row['warscroll_id'])?.['faction_id']
    const named = byName.get(nameKey(memberName(row['unit'] ?? ''))) ?? []
    const pick = named.find((w) => w['faction_id'] === home) ?? named[0]
    if (pick) members.add(pick['id'] ?? '')
  }
  const keep = (w: Record<string, string>) => w['faction_id'] === factionId || renown.has(w['id'] ?? '') || members.has(w['id'] ?? '')
  const warscrolls = cut(full.warscrolls, keep)
  const ids = new Set(parsePipeCsv(warscrolls).map((w) => w['id']))
  const ofOurs = (row: Record<string, string>) => ids.has(row['warscroll_id'])
  const usedSources = new Set(parsePipeCsv(warscrolls).map((w) => w['source_id'] ?? ''))
  return {
    factionId,
    factionName: faction.name,
    version: parsePipeCsv(full.lastUpdate)[0]?.['last_update']?.trim() ?? '',
    files: {
      warscrolls,
      abilities: cut(full.abilities, ofOurs),
      weapons: cut(full.weapons, ofOurs),
      keywords: cut(full.keywords, ofOurs),
      factionAbilities: cut(full.factionAbilities, (r) => r['faction_id'] === factionId),
      subtypes: cut(full.subtypes, (r) => r['faction_id'] === factionId),
      organisation: cut(full.organisation, ofOurs),
      sources: cut(full.sources, (r) => usedSources.has(r['id'] ?? '')),
    },
  }
}

/** The export links rules as `%000011552Name%`; the link goes, the name stays. */
const unlink = (text: string) => text.replace(/%\d{6,}/g, '').replace(/%/g, '')
const clean = (text: string) => htmlToMarked(unlink(text)).replace(/\*\*|__/g, '').trim()
/**
 * The site writes a keyword as one span per word, in several classes ("kwb",
 * "kwb2", "kwb kwbu"); they become one `**DAUGHTERS OF KHAINE**`.
 */
const keywordSpans = (html: string) =>
  html
    .replace(/<span class="kwb[^"]*">([^<]*)<\/span>/g, '<span class="kwb">$1</span>')
    .replace(/<\/span>(\s*)<span class="kwb">/g, '$1')
const marked = (html: string) => htmlToMarked(keywordSpans(unlink(html)))

/** A Regiment of Renown's member line as a unit name: "Gossamid Archers unit with 5 models." → "Gossamid Archers". */
const memberName = (line: string) =>
  clean(line)
    .replace(/\.$/, '')
    .replace(/\s+(?:unit\s+)?with\s+\d+\s+models?$/i, '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim()

const nameKey = (s: string) => s.replace(/[‘’]/g, "'").replace(/[,.]/g, '').toLowerCase().trim()
const sameName = (a: string, b: string) => nameKey(a) === nameKey(b)

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

/** "This unit will move to Warhammer Legends on 1 June 2027." → 2027-06-01. */
function legendsDate(notes: string): string | undefined {
  // The notes sometimes space the date with non-breaking spaces ("1\u00a0June\u00a02027").
  const m = /legends on\s+(\d{1,2})\s+([a-z]+)\s+(\d{4})/i.exec(notes.replace(/\u00a0/g, ' '))
  if (!m) return undefined
  const month = MONTHS.indexOf(m[2]!.toLowerCase())
  if (month < 0) return undefined
  return `${m[3]}-${String(month + 1).padStart(2, '0')}-${m[1]!.padStart(2, '0')}`
}

/** One item of a hero's regiment options; "None" and empty give no items. */
export function parseRegimentOptions(text: string): RegimentOption[] {
  const items: RegimentOption[] = []
  for (const raw of text.split(',')) {
    let item = raw.trim()
    if (!item || /^none$/i.test(item)) continue
    const required = /\(required\)\s*$/i.test(item)
    item = item.replace(/\s*\(required\)\s*$/i, '')
    const counted = /^(any|\d+(?:\s*-\s*(\d+))?)\s+(.+)$/i.exec(item)
    let max: number | undefined
    let selector = item
    if (counted) {
      selector = counted[3]!.trim()
      if (!/^any$/i.test(counted[1]!)) max = Number(counted[2] ?? counted[1])
    }
    // A required companion is one unit, named.
    if (required && max === undefined) max = 1
    items.push({ selector, ...(required ? { required: true } : {}), ...(max !== undefined ? { max } : {}) })
  }
  return items
}

/** The names in "A or B", "A, B or a C's": each a unit name as written. */
const names = (text: string) =>
  text
    .split(/\s*,\s*|\s+or\s+/)
    .map((n) => n.replace(/^(?:an?|the)\s+(?=[A-Z])/, '').replace(/[’']s$/, '').trim())
    .filter(Boolean)

/** What the notes and the battle profile say about list building. */
function profileOf(notes: string, regimentOptions: string, hero: boolean, keywords: string[], reinforced: boolean): AosProfile {
  const n = notes.replace(/\u00a0/g, ' ')
  const joinsAs = /can join an eligible regiment as (?:an? )?(.+?)(?:\.|$)/i.exec(n)?.[1]?.trim()
  const joinsOf = /can join (.+?)[’']s regiment/i.exec(n)?.[1]
  const onlyIn = /can only be taken in (.+?)[’']s regiment/i.exec(n)?.[1]?.trim()
  const season = /General[’']s Handbook (\d{4}-\d{2})/i.exec(n)?.[1]
  const onePer = /include 1 unit of this type for each (.+?) in your army/i.exec(n)?.[1]?.trim()
  const excludes = /cannot include this unit and (.+?) in the same army/i.exec(n)?.[1]
  const unique = keywords.some((k) => /^unique$/i.test(k))
  return {
    ...(joinsAs ? { joinsAs } : {}),
    ...(joinsOf ? { joinsRegimentOf: names(joinsOf.replace(/[’']s\s+or\s+/g, ' or ')) } : {}),
    ...(onlyIn ? { onlyInRegimentOf: onlyIn } : {}),
    ...(/army of renown/i.test(n) && /can only be included in/i.test(n) ? { armyOfRenownOnly: true } : {}),
    ...(season ? { season } : {}),
    ...(onePer ? { onePerUnitOf: onePer } : {}),
    ...(excludes ? { excludes: names(excludes) } : {}),
    ...(!hero && regimentOptions ? { profileKeywords: regimentOptions.split(',').map((k) => k.trim()).filter(Boolean) } : {}),
    ...(hero ? { regiment: parseRegimentOptions(regimentOptions) } : {}),
    ...(unique ? { unique: true } : {}),
    ...(keywords.some((k) => /^warmaster$/i.test(k)) ? { warmaster: true } : {}),
    reinforceable: reinforced && !unique,
  }
}

/** Whether a unit has gone to Legends by `now` (legends are not offered). */
export const isLegends = (sheet: Pick<Datasheet, 'legendsFrom'>, now: Date = new Date()): boolean =>
  sheet.legendsFrom !== undefined && sheet.legendsFrom <= now.toISOString().slice(0, 10)

const value = (v: string | undefined) => {
  const t = (v ?? '').trim()
  return t === '' || t === '-' ? undefined : t
}

function abilityOf(
  row: Record<string, string>,
  id: string,
  kind: Ability['kind'],
  name: string,
  /** The whole text, when the export cut this one short. */
  full?: string,
): Ability {
  const description = row['description'] ?? ''
  const keywords = (row['keywords'] ?? '').split(',').map((k) => k.trim()).filter(Boolean)
  const points = Number(row['points'])
  return {
    id,
    name,
    kind,
    // A text the export cut and the site could not complete ends where it was
    // cut (inside a tag, sometimes) and says so.
    text:
      full !== undefined && isCut(description)
        ? marked(full)
        : isCut(description)
          ? `${marked(description.replace(/<[^>]*$/, ''))} … (cut short in the export)`
          : marked(description),
    ...(value(row['condition']) ? { timing: clean(row['condition']!) } : {}),
    ...(value(row['ability_phase']) ? { phase: row['ability_phase']!.trim() } : {}),
    ...(value(row['ability_type']) ? { effectType: row['ability_type']!.trim() } : {}),
    ...(keywords.length > 0 ? { keywords } : {}),
    ...(row['is_reaction'] === 'true' ? { reaction: true } : {}),
    ...(row['points'] !== '' && !Number.isNaN(points) ? { value: points, ...(value(row['points_type']) ? { valueType: row['points_type']!.trim() } : {}) } : {}),
  }
}

/** The core rules' command blocks (`commandBlocks`) as abilities: cost in `value`, phase from the timing. */
export function commandsFrom(blocks: readonly { name: string; timing: string; cost: number; html: string }[]): Ability[] {
  return blocks.map((c) => ({
    id: `core:${fullTextKey(c.name)}`,
    name: titleCase(c.name),
    kind: 'core' as const,
    text: marked(c.html),
    timing: c.timing,
    ...(phaseOfTiming(c.timing) ? { phase: phaseOfTiming(c.timing)! } : {}),
    value: c.cost,
    valueType: 'Command',
  }))
}

/** "Any Hero Phase", "Enemy Charge Phase", "End of Any Turn" → the export's phase name. */
function phaseOfTiming(timing: string): string | undefined {
  const t = timing.toLowerCase()
  if (/\bstart of\b/.test(t)) return 'Start of Turn'
  if (/\bend of\b/.test(t)) return 'End of Turn'
  for (const phase of ['Hero', 'Movement', 'Shooting', 'Charge', 'Combat']) if (t.includes(`${phase.toLowerCase()} phase`)) return `${phase} Phase`
  return undefined
}

/** A name written in capitals (a Regiment of Renown's abilities) reads like the others. */
const shout = (name: string) => (name === name.toUpperCase() && /[A-Z]/.test(name) ? titleCase(name) : name)

/** Heroes are one group in the builder and the browser, whatever they ride. */
const roleOf = (role: string) => (/\bhero\b/i.test(role) ? 'Hero' : role.trim())

const byWarscroll = (text: string) => {
  const map = new Map<string, Record<string, string>[]>()
  for (const row of parsePipeCsv(text)) {
    const id = row['warscroll_id'] ?? ''
    map.set(id, [...(map.get(id) ?? []), row])
  }
  for (const rows of map.values()) rows.sort((a, b) => Number(a['line']) - Number(b['line']))
  return map
}

function weaponOf(row: Record<string, string>, warscrollId: string): WeaponProfile {
  const melee = (row['type'] ?? '').toUpperCase() === 'MELEE'
  // "Anti-<span>HERO</span> (+1 Rend), Crit (Mortal)": the commas sit outside the brackets.
  const keywords = clean(row['abilities'] ?? '')
    .split(/,(?![^(]*\))/)
    .map((k) => k.trim())
    .filter(Boolean)
  return {
    id: `${warscrollId}:w${row['line']}`,
    name: clean(row['name'] ?? ''),
    kind: melee ? 'melee' : 'ranged',
    range: melee ? 'Melee' : (value(row['Rng']) ?? '—'),
    ...(value(row['Atk']) ? { a: row['Atk']!.trim() } : {}),
    ...(value(row['Hit']) ? { skill: row['Hit']!.trim() } : {}),
    ...(value(row['Wnd']) ? { s: row['Wnd']!.trim() } : {}),
    ap: value(row['Rnd']) ?? '-',
    ...(value(row['Dmg']) ? { d: row['Dmg']!.trim() } : {}),
    keywords,
  } as WeaponProfile
}

/** A faction's bundle as the app's catalogue. */
export function parseAosFaction(bundle: AosBundle): ParsedCatalogue {
  const abilities = byWarscroll(bundle.files.abilities)
  const weapons = byWarscroll(bundle.files.weapons)
  const keywords = byWarscroll(bundle.files.keywords)

  const legendsSources = new Set(
    parsePipeCsv(bundle.files.sources ?? '')
      .filter((r) => /\blegends\b/i.test(r['name'] ?? ''))
      .map((r) => r['id'] ?? ''),
  )
  const datasheets: Datasheet[] = []
  for (const w of parsePipeCsv(bundle.files.warscrolls)) {
    // Placeholder rows ("virtual") stand in for variants on the site — except
    // the Regiments of Renown, whose real rows are "virtual" and carry a cost.
    const renownRow = /regiment of renown/i.test(w['role'] ?? '')
    if (renownRow && (w['virtual'] !== 'true' || w['Cost'] === '')) continue
    if (!renownRow && w['virtual'] === 'true') continue
    const id = w['id'] ?? ''
    const name = clean(w['name'] ?? '')
    const size = Number(w['UnitSize']) || 1
    const pagePoints = bundle.pagePoints?.[id]
    const cost = pagePoints ?? Number(w['Cost'])
    const priced = pagePoints !== undefined || (w['Cost'] !== '' && !Number.isNaN(cost))
    const reinforced = w['no_reinforced'] !== 'true' && size > 1
    const kw = keywords.get(id) ?? []
    const keyword = (r: Record<string, string>) => (value(r['parameter']) ? `${r['keyword']} (${r['parameter']})` : r['keyword'] ?? '')
    const notes = clean(w['notes'] ?? '')
    // "Legends Warscroll" heads the notes of a unit already there.
    // A warscroll is Legends when its notes say so, or when the publication it is filed under is
    // the Legends one (the notes of those often say nothing).
    const legendsFrom = /^legends warscroll/i.test(notes) || legendsSources.has(w['source_id'] ?? '') ? '1970-01-01' : legendsDate(notes)
    const hero = /\bhero\b/i.test(w['role'] ?? '')
    const regimentOptions = clean(w['regiment_options'] ?? '')
    datasheets.push({
      id: aosCatalogueId(id),
      name,
      role: roleOf(w['role'] ?? ''),
      keywords: kw.filter((r) => r['is_faction_keyword'] !== 'true').map(keyword),
      factionKeywords: kw.filter((r) => r['is_faction_keyword'] === 'true').map(keyword),
      type: 'unit',
      stats: [
        {
          name,
          ...(value(w['Move']) ? { m: w['Move']!.trim() } : {}),
          ...(value(w['Save']) ? { sv: w['Save']!.trim() } : {}),
          ...(value(w['Control']) ? { oc: w['Control']!.trim() } : {}),
          ...(value(w['Health']) ? { w: w['Health']!.trim() } : {}),
          ...(value(w['Ward']) ? { invSv: w['Ward']!.trim() } : {}),
        },
      ],
      weapons: (weapons.get(id) ?? []).map((r) => weaponOf(r, id)),
      abilities: (abilities.get(id) ?? []).map((r) =>
        abilityOf(r, `${id}:a${r['line']}`, 'datasheet', shout(clean(r['name'] ?? '')), bundle.fullTexts?.[`${id}|${fullTextKey(r['name'] ?? '')}`]),
      ),
      models: [{ id: `${id}:m`, name, min: size, max: reinforced ? size * 2 : size, optionGroupIds: [] }],
      ...(priced ? { basePoints: cost, pricing: [{ from: 1, costs: [{ models: size, points: cost }, ...(reinforced ? [{ models: size * 2, points: cost * 2 }] : [])] }] } : {}),
      associations: [],
      constraints: [],
      sources: ['wahapedia'],
      ...(legendsFrom ? { legendsFrom } : {}),
      ...(regimentOptions ? { regimentOptions } : {}),
      ...(notes ? { notes } : {}),
      aos: {
        ...profileOf(notes, regimentOptions, hero, kw.map((r) => r['keyword'] ?? ''), reinforced && !renownRow),
        ...(!renownRow && w['faction_id'] !== bundle.factionId ? { renownOnly: true } : {}),
      },
    })
  }

  const subtypeLine = new Map(
    parsePipeCsv(bundle.files.subtypes ?? '').map((r) => [r['id'] ?? '', clean(r['description'] ?? '').replace(/^\(\s*|\s*\)$/g, '')]),
  )
  const groups: AosRuleGroup[] = []
  for (const row of parsePipeCsv(bundle.files.factionAbilities)) {
    const type = clean(row['type_name'] ?? '')
    const name = clean(row['subtype_name'] ?? '') || type
    let group = groups.find((g) => g.type === type && g.name === name)
    if (!group) {
      const description = subtypeLine.get(row['subtype_id'] ?? '')
      const points = bundle.profilePoints?.[fullTextKey(name)]
      groups.push((group = { type, name, ...(description ? { description } : {}), ...(points !== undefined ? { points } : {}), abilities: [] }))
    }
    const ability = abilityOf(
      row,
      `${bundle.factionId}:${row['subtype_id'] || row['type_id']}:${row['line']}:${group.abilities.length}`,
      'faction',
      titleCase(clean(row['name'] ?? '')),
      bundle.fullTexts?.[`faction|${fullTextKey(row['name'] ?? '')}`],
    )
    const points = bundle.profilePoints?.[fullTextKey(row['name'] ?? '')]
    group.abilities.push(points !== undefined ? { ...ability, points } : ability)
  }

  // A season's alternative warscroll carries the regular one's name after the season's own label.
  for (const variant of datasheets.filter((d) => d.aos?.season && d.role !== 'Regiment of Renown')) {
    const base = datasheets
      .filter((d) => d !== variant && !d.aos?.season && d.role !== 'Regiment of Renown' && variant.name.endsWith(` ${d.name}`))
      .sort((a, b) => b.name.length - a.name.length)[0]
    if (base) variant.aos = { ...variant.aos, variantOf: base.id, baseName: base.name, variantLabel: variant.name.slice(0, -base.name.length).trim() }
  }

  // A Regiment of Renown's members, matched to the warscrolls the bundle carries.
  const organisation = byWarscroll(bundle.files.organisation ?? '')
  for (const sheet of datasheets.filter((d) => d.role === 'Regiment of Renown')) {
    const rows = organisation.get(sheet.id.replace(/^aos:/, '')) ?? []
    const members = rows
      .filter((r) => r['size'] !== '' || !/<(div|table)/i.test(r['unit'] ?? ''))
      .map((r) => {
        const label = clean(r['unit'] ?? '').replace(/\.$/, '')
        const match = datasheets.find((d) => d.role !== 'Regiment of Renown' && sameName(d.name, memberName(r['unit'] ?? '')))
        return { label, count: (r['size'] ?? '').trim(), ...(match ? { sheetId: match.id } : {}) }
      })
      .filter((m) => m.label && !/^designer[’']s note/i.test(m.label))
    sheet.aos = { ...sheet.aos, reinforceable: false, renown: { members } }
    sheet.models = []
  }

  return {
    id: aosCatalogueId(bundle.factionId),
    name: bundle.factionName,
    revision: 0,
    gameSystemId: 'aos4',
    datasheets,
    detachments: [],
    rules: [],
    unsupported: [],
    game: 'aos',
    aos: {
      version: bundle.version,
      ruleGroups: groups,
      ...(bundle.coreCommands
        ? {
            commands: commandsFrom(bundle.coreCommands),
          }
        : {}),
      ...(() => {
        const missing = [
          ...(bundle.files.organisation === undefined ? ['Regiments of Renown'] : []),
          ...(bundle.files.subtypes === undefined ? ['who may take each enhancement'] : []),
          ...(bundle.profilePoints === undefined ? ['the points of formations, lores and enhancements'] : []),
          ...(bundle.coreCommands === undefined ? ['the commands'] : []),
          ...(bundle.files.sources === undefined ? ['which warscrolls are Legends'] : []),
        ]
        return missing.length > 0 ? { missing } : {}
      })(),
    },
  }
}
