/**
 * Building an Age of Sigmar army: the Army Composition rules (2026-27) read
 * from the warscrolls' battle profiles (`data/aos/parse.ts`). Nothing here
 * names a faction or a unit; regiment options are matched as the battle
 * profile writes them ("0-1 Coven Matriarch", "Any non-AELF").
 *
 * The rules, in short: 1-5 regiments, each a HERO and 0-3 other units (0-4
 * for the general's); a WARMASTER must be the general; reinforced units double
 * size and points (never single models, unique units or units marked so);
 * a unique unit once; auxiliary units cost a cumulative 20 points each after
 * the first; one faction terrain feature; one enhancement from each table on
 * an eligible, non-unique unit; one spell, prayer and manifestation lore; the
 * points limit, and no one unit over half of it.
 */

import type { Ability, AosRuleGroup, Datasheet, RegimentOption } from '@/data/model'
import { isLegends } from '@/data/aos/parse'
import type { AosIssue, AosList, AosRegiment, AosUnit } from './types'

export type AosBook = {
  sheets: readonly Datasheet[]
  groups: readonly AosRuleGroup[]
  now: Date
  /** Offer the season's alternative warscrolls in place of the regular ones (`AosList.seasonal`). */
  seasonal?: boolean
  /** The core rules' commands (`parsed.aos.commands`). */
  commands?: readonly Ability[]
  /** Offer units already announced for Warhammer Legends (still legal until the date) — off unless the list says. */
  showRetiring?: boolean
}

export const MAX_REGIMENTS = 5
export const REGIMENT_UNITS = 3
export const GENERAL_REGIMENT_UNITS = 4
export const AUXILIARY_STEP = 20

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`)

/** "2026-27": the General's Handbook season, which turns over on 1 June. */
export function currentSeason(now: Date): string {
  const start = now.getUTCMonth() >= 5 ? now.getUTCFullYear() : now.getUTCFullYear() - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}

// --- matching regiment options -------------------------------------------

const norm = (s: string) =>
  s
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[‐-―‑]/g, '-')
    .replace(/ /g, ' ')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()

/**
 * Whether a warscroll is the unit a note or an option names: the notes often
 * use the short form of a titled name ("Ma Maegran" for "Ma Maegran, Chooser
 * Of The Mighty").
 */
export function namesUnit(fullName: string, named: string): boolean {
  const a = norm(fullName)
  const b = norm(named)
  return a === b || a.startsWith(`${b},`) || b.startsWith(`${a},`)
}

/** A warscroll answers to its own name and, for a season's alternative, to the regular unit's. */
const nameMatches = (sheet: Datasheet, named: string) => namesUnit(sheet.name, named) || (sheet.aos?.baseName !== undefined && namesUnit(sheet.aos.baseName, named))

/** Everything a regiment option may name a unit by. */
function tagsOf(sheet: Datasheet): Set<string> {
  return new Set([sheet.name, ...(sheet.aos?.baseName ? [sheet.aos.baseName] : []), ...sheet.keywords, ...sheet.factionKeywords, ...(sheet.aos?.profileKeywords ?? [])].map(norm))
}

/** Whether `words` can be read as one tag after another ("DAUGHTERS OF KHAINE AELF"). */
function segments(words: string[], tags: Set<string>): boolean {
  const ok = new Array<boolean>(words.length + 1).fill(false)
  ok[0] = true
  for (let i = 0; i < words.length; i++) {
    if (!ok[i]) continue
    for (let j = i + 1; j <= words.length; j++) if (tags.has(words.slice(i, j).join(' '))) ok[j] = true
  }
  return ok[words.length]!
}

/** Whether a unit answers to a regiment option's wording: a keyword phrase, "non-" one, or its name. */
export function matchesSelector(sheet: Datasheet, selector: string): boolean {
  const s = norm(selector)
  const negated = /^NON-\s*/.exec(s)
  if (negated) return !matchesSelector(sheet, s.slice(negated[0].length))
  const tags = tagsOf(sheet)
  return tags.has(s) || segments(s.split(' '), tags)
}

const isHero = (sheet: Datasheet) => sheet.keywords.some((k) => norm(k) === 'HERO') || sheet.role === 'Hero'
const isManifestation = (sheet: Datasheet) => /manifestation|endless spell/i.test(sheet.role ?? '')
const isTerrain = (sheet: Datasheet) => /terrain/i.test(sheet.role ?? '')
export const isRenown = (sheet: Datasheet) => sheet.role === 'Regiment of Renown'

/** Which of a leader's options a unit may fill: a hero only by its joining role, its name, or by invitation. */
function optionsFor(leader: Datasheet, unit: Datasheet): RegimentOption[] {
  const options = leader.aos?.regiment ?? []
  if (unit.aos?.onlyInRegimentOf && !nameMatches(leader, unit.aos.onlyInRegimentOf)) return []
  if (!isHero(unit)) return options.filter((o) => matchesSelector(unit, o.selector))
  return options.filter(
    (o) =>
      nameMatches(unit, o.selector) ||
      (unit.aos?.joinsAs !== undefined && norm(o.selector) === norm(unit.aos.joinsAs)),
  )
}

/** A hero invited by name ("can join Trugg's regiment") takes a unit's place without an option. */
const invited = (leader: Datasheet, unit: Datasheet) =>
  isHero(unit) && (unit.aos?.joinsRegimentOf ?? []).some((name) => nameMatches(leader, name))

/**
 * Seats a regiment's units in the leader's options: an unlimited option first,
 * then a limited one with room. Returns the units that found no seat, and why.
 */
function seat(leader: Datasheet, units: readonly { unit: AosUnit; sheet: Datasheet }[]) {
  const used = new Map<RegimentOption, number>()
  const unseated: { unit: AosUnit; sheet: Datasheet; full: boolean }[] = []
  for (const entry of units) {
    if (invited(leader, entry.sheet)) continue
    const options = optionsFor(leader, entry.sheet)
    const open = options.find((o) => o.max === undefined) ?? options.find((o) => (used.get(o) ?? 0) < (o.max ?? 0))
    if (open) used.set(open, (used.get(open) ?? 0) + 1)
    else unseated.push({ ...entry, full: options.length > 0 })
  }
  return { used, unseated }
}

/** Whether a warscroll can go in a matched-play list at all now. */
function legalNow(sheet: Datasheet, now: Date): boolean {
  if (sheet.aos?.renownOnly || isRenown(sheet)) return false
  return !isLegends(sheet, now) && !sheet.aos?.armyOfRenownOnly && (!sheet.aos?.season || sheet.aos.season === currentSeason(now))
}

/** The season's alternative to a regular warscroll, when this season has one. */
export const seasonalVersionOf = (sheet: Datasheet, book: Pick<AosBook, 'sheets' | 'now'>): Datasheet | undefined =>
  book.sheets.find((s) => s.aos?.variantOf === sheet.id && legalNow(s, book.now))

/** The labels of this season's alternative warscrolls ("Scourge of Aqshy"), for the list's switch. */
export const seasonalLabels = (book: Pick<AosBook, 'sheets' | 'now'>): string[] =>
  [...new Set(book.sheets.filter((s) => s.aos?.variantOf && legalNow(s, book.now)).map((s) => s.aos!.variantLabel ?? ''))].filter(Boolean)

/**
 * Whether the pickers offer a warscroll: legal now, and from the set the list
 * chose — a seasonal list takes the season's version wherever there is one,
 * a regular list never does.
 */
function available(sheet: Datasheet, book: Pick<AosBook, 'sheets' | 'now' | 'seasonal' | 'showRetiring'>): boolean {
  if (!legalNow(sheet, book.now)) return false
  // Announced for Legends and still legal: left out unless the list asks for them.
  if (sheet.legendsFrom && !book.showRetiring) return false
  if (sheet.aos?.variantOf) return Boolean(book.seasonal)
  return !(book.seasonal && seasonalVersionOf(sheet, book))
}

// --- building ---------------------------------------------------------------

const sheetOf = (book: AosBook, id: string) => book.sheets.find((s) => s.id === id)

/** Heroes that can lead a regiment of their own. */
export function heroCandidates(book: AosBook): Datasheet[] {
  return book.sheets
    .filter((s) => isHero(s) && available(s, book) && !s.aos?.onlyInRegimentOf && (s.aos?.regiment?.length ?? 0) > 0)
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** A new regiment led by a hero, with the companions its options require. */
export function addRegiment(list: AosList, heroSheetId: string, book: AosBook): AosList {
  const hero = sheetOf(book, heroSheetId)
  const units: AosUnit[] = []
  for (const option of hero?.aos?.regiment ?? []) {
    if (!option.required) continue
    const companion = book.sheets.find((s) => nameMatches(s, option.selector) && available(s, { ...book, seasonal: list.seasonal ?? false }))
    if (companion) units.push({ id: newId(), sheetId: companion.id })
  }
  const regiment: AosRegiment = { id: newId(), hero: { id: newId(), sheetId: heroSheetId }, units }
  return { ...list, regiments: [...list.regiments, regiment] }
}

/**
 * Puts another hero at the head of a regiment and keeps its units: the units
 * that could only be in the old hero's regiment go, the new hero's required
 * companions come, the general stays the regiment's leader, and what was
 * given to the old hero (enhancements) is dropped. Units the new hero cannot
 * take stay, for the checks to point out.
 */
export function changeLeader(list: AosList, regimentId: string, heroSheetId: string, book: AosBook): AosList {
  const regiment = list.regiments.find((r) => r.id === regimentId)
  const oldHero = regiment && sheetOf(book, regiment.hero.sheetId)
  if (!regiment || !oldHero) return list
  const kept = regiment.units.filter((u) => {
    const s = sheetOf(book, u.sheetId)
    return !(s?.aos?.onlyInRegimentOf && nameMatches(oldHero, s.aos.onlyInRegimentOf))
  })
  const fresh = addRegiment({ ...list, regiments: [] }, heroSheetId, book).regiments[0]!
  const missing = fresh.units.filter((c) => !kept.some((u) => u.sheetId === c.sheetId))
  const next: AosList = {
    ...list,
    regiments: list.regiments.map((r) => (r.id === regimentId ? { ...r, hero: fresh.hero, units: [...missing, ...kept] } : r)),
    enhancements: list.enhancements.filter((e) => e.unitId !== regiment.hero.id),
  }
  if (list.generalId === regiment.hero.id) next.generalId = fresh.hero.id
  return next
}

export function addToRegiment(list: AosList, regimentId: string, sheetId: string): AosList {
  return {
    ...list,
    regiments: list.regiments.map((r) => (r.id === regimentId ? { ...r, units: [...r.units, { id: newId(), sheetId }] } : r)),
  }
}

/** The warscrolls that could join a regiment now: its options allow them and a place is free. */
export function regimentCandidates(list: AosList, regimentId: string, book: AosBook): Datasheet[] {
  const regiment = list.regiments.find((r) => r.id === regimentId)
  const leader = regiment && sheetOf(book, regiment.hero.sheetId)
  if (!regiment || !leader) return []
  const present = regiment.units.flatMap((unit) => {
    const sheet = sheetOf(book, unit.sheetId)
    return sheet ? [{ unit, sheet }] : []
  })
  const { used } = seat(leader, present)
  const chosen = { ...book, seasonal: list.seasonal ?? false, showRetiring: list.showRetiring ?? book.showRetiring ?? false }
  return book.sheets
    .filter((s) => available(s, chosen) && !isManifestation(s) && !isTerrain(s))
    .filter((s) => {
      if (invited(leader, s)) return true
      return optionsFor(leader, s).some((o) => o.max === undefined || (used.get(o) ?? 0) < o.max)
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Units that can stand outside a regiment (not heroes whose options require a companion). */
export function auxiliaryCandidates(book: AosBook): Datasheet[] {
  return book.sheets
    .filter((s) => available(s, book) && !isManifestation(s) && !isTerrain(s) && !s.aos?.onlyInRegimentOf)
    .filter((s) => !(s.aos?.regiment ?? []).some((o) => o.required))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export const terrainCandidates = (book: AosBook): Datasheet[] =>
  book.sheets.filter((s) => isTerrain(s) && available(s, book))

/** The Regiments of Renown the faction may take now. */
export const renownCandidates = (book: AosBook): Datasheet[] =>
  book.sheets.filter((s) => isRenown(s) && !isLegends(s, book.now)).sort((a, b) => a.name.localeCompare(b.name))

// --- faction rules ------------------------------------------------------------

const STANDARD = ['Battle Traits', 'Battle Formations', 'Spell Lore', 'Prayer Lore', 'Manifestation Lore']
const SECTION_NAMES = new Set([...STANDARD, 'Heroic Traits', 'Artefacts of Power', 'Regiment Abilities', 'Enhancements'].map(norm))

export type EnhancementTable = { table: string; description?: string; options: AosRuleGroup['abilities'] }

/**
 * The faction's rules as a list picks from them. A type whose groups are named
 * like rule sections ("Battle Traits", "Regiment Abilities") is an Army of
 * Renown or a Spearhead and is left out (the owner plays plain matched play);
 * any other type that is not a standard section is an enhancement table.
 */
export function factionOptions(groups: readonly AosRuleGroup[]) {
  const ofType = (type: string) => groups.filter((g) => g.type === type)
  const types = [...new Set(groups.map((g) => g.type))]
  const variant = (type: string) =>
    !STANDARD.includes(type) && !['Heroic Traits', 'Artefacts of Power'].includes(type) && ofType(type).some((g) => SECTION_NAMES.has(norm(g.name)))
  // Path to Glory's tables and a Spearhead's regiment abilities are not matched play's.
  const otherMode = (type: string) =>
    /path to glory/i.test(type) || ofType(type).some((g) => /^pick 1 of the following regiment abilities/i.test(g.description ?? ''))
  const enhancementTables: EnhancementTable[] = types
    .filter((t) => !STANDARD.includes(t) && !variant(t) && !otherMode(t))
    .map((table) => {
      const description = ofType(table).find((g) => g.description)?.description
      return { table, ...(description ? { description } : {}), options: ofType(table).flatMap((g) => g.abilities) }
    })
  return {
    traits: ofType('Battle Traits'),
    formations: ofType('Battle Formations'),
    spellLores: ofType('Spell Lore'),
    prayerLores: ofType('Prayer Lore'),
    manifestationLores: ofType('Manifestation Lore'),
    enhancementTables,
  }
}

/**
 * Who a table's enhancements may go on, from its line: "HERO only", "non-HERO
 * DAUGHTERS OF KHAINE units". No line means heroes, as heroic traits and
 * artefacts are.
 */
export function eligibleFor(table: EnhancementTable, sheet: Datasheet): boolean {
  if (sheet.aos?.unique) return false
  const line = (table.description ?? '').replace(/ /g, ' ')
  const phrases = [...line.matchAll(/(non-\s*)?([A-Z][A-Z’'-]*(?:\s+[A-Z][A-Z’'-]*)*)/g)]
    .map((m) => ({ negated: Boolean(m[1]), phrase: m[2]!.trim() }))
    .filter((p) => p.phrase.length > 1)
  if (phrases.length === 0) return isHero(sheet)
  // "…given to MONSTERS", "…OGOR HEROES": the line speaks in plurals, the keywords are singular.
  const answers = (phrase: string) =>
    matchesSelector(sheet, phrase) || [phrase.replace(/ES$/, ''), phrase.replace(/S$/, '')].some((p) => p !== phrase && matchesSelector(sheet, p))
  return phrases.every((p) => answers(p.phrase) !== p.negated)
}

// --- points ---------------------------------------------------------------------

/** The cumulative surcharge on `count` auxiliary units: +20 for the 2nd, +40 for the 3rd… */
export const auxiliarySurcharge = (count: number): number => (AUXILIARY_STEP * count * (count - 1)) / 2

export const unitCost = (sheet: Datasheet | undefined, reinforced = false): number => {
  const base = sheet?.pricing?.[0]?.costs[0]?.points ?? sheet?.basePoints ?? 0
  return reinforced ? base * 2 : base
}

/** Every unit's points (an auxiliary unit with its surcharge) and the total. */
/**
 * Every unit's points (an auxiliary unit with its surcharge), what the army's
 * choices cost on top (a battle formation, lores, enhancements — the faction
 * page's battle profiles), and the total.
 */
export function pointsOf(list: AosList, book: AosBook): { total: number; units: Record<string, number>; extras: { label: string; points: number }[] } {
  const units: Record<string, number> = {}
  const price = (u: AosUnit, extra = 0) => (units[u.id] = unitCost(sheetOf(book, u.sheetId), u.reinforced) + extra)
  for (const r of list.regiments) {
    price(r.hero)
    r.units.forEach((u) => price(u))
  }
  list.auxiliary.forEach((u, i) => price(u, AUXILIARY_STEP * i))
  if (list.terrain) price(list.terrain)
  if (list.regimentOfRenown) price(list.regimentOfRenown)
  const extras: { label: string; points: number }[] = []
  const chosen: [string | undefined, string][] = [
    [list.formation, 'Battle Formations'],
    [list.spellLore, 'Spell Lore'],
    [list.prayerLore, 'Prayer Lore'],
    [list.manifestationLore, 'Manifestation Lore'],
  ]
  for (const [name, type] of chosen) {
    const group = name ? book.groups.find((g) => g.type === type && g.name === name) : undefined
    if (group?.points) extras.push({ label: group.name, points: group.points })
  }
  const tables = factionOptions(book.groups).enhancementTables
  for (const e of list.enhancements) {
    const points = tables.find((t) => t.table === e.table)?.options.find((o) => o.name === e.name)?.points
    if (points) extras.push({ label: e.name, points })
  }
  const total = Object.values(units).reduce((a, b) => a + b, 0) + extras.reduce((a, b) => a + b.points, 0)
  return { total, units, extras }
}

/** Every unit in the list with where it stands. */
export function allUnits(list: AosList): { unit: AosUnit; place: 'leader' | 'regiment' | 'auxiliary' | 'terrain'; regiment?: AosRegiment }[] {
  return [
    ...list.regiments.flatMap((regiment) => [
      { unit: regiment.hero, place: 'leader' as const, regiment },
      ...regiment.units.map((unit) => ({ unit, place: 'regiment' as const, regiment })),
    ]),
    ...list.auxiliary.map((unit) => ({ unit, place: 'auxiliary' as const })),
    ...(list.terrain ? [{ unit: list.terrain, place: 'terrain' as const }] : []),
  ]
}

// --- checks ---------------------------------------------------------------------

export function validateAosList(list: AosList, book: AosBook): AosIssue[] {
  const issues: AosIssue[] = []
  const error = (message: string, unitId?: string) => issues.push({ severity: 'error', message, ...(unitId ? { unitId } : {}) })
  const units = allUnits(list)
  const sheet = (u: AosUnit) => sheetOf(book, u.sheetId)
  const nameOf = (u: AosUnit) => u.name ?? sheet(u)?.name ?? 'A unit'

  if (list.regiments.length === 0) error('Add at least one regiment.')
  if (list.regiments.length > MAX_REGIMENTS) error(`At most ${MAX_REGIMENTS} regiments.`)

  // The general.
  const generalRegiment = list.regiments.find((r) => r.hero.id === list.generalId)
  if (list.regiments.length > 0 && !generalRegiment) error('Pick a general.')
  for (const { unit } of units) {
    const s = sheet(unit)
    if (s?.aos?.warmaster && unit.id !== list.generalId) error(`${s.name} is a Warmaster and must be your general.`, unit.id)
  }

  // Regiments.
  for (const regiment of list.regiments) {
    const leader = sheet(regiment.hero)
    if (!leader) continue
    const cap = regiment === generalRegiment ? GENERAL_REGIMENT_UNITS : REGIMENT_UNITS
    if (regiment.units.length > cap)
      error(`${leader.name}’s regiment has ${regiment.units.length} units; it can have ${cap}.`, regiment.hero.id)
    const present = regiment.units.flatMap((unit) => {
      const s = sheet(unit)
      return s ? [{ unit, sheet: s }] : []
    })
    for (const { unit, sheet: s, full } of seat(leader, present).unseated)
      error(full ? `${leader.name}’s regiment has no room left for ${s.name}.` : `${s.name} cannot join ${leader.name}’s regiment.`, unit.id)
    for (const option of (leader.aos?.regiment ?? []).filter((o) => o.required))
      if (!present.some((p) => nameMatches(p.sheet, option.selector)))
        error(`${leader.name} must take ${option.selector} in their regiment.`, regiment.hero.id)
  }

  // Each unit on its own.
  for (const { unit, place, regiment } of units) {
    const s = sheet(unit)
    if (!s) {
      error('A unit is no longer in the installed data.', unit.id)
      continue
    }
    if (unit.reinforced && !s.aos?.reinforceable) error(`${s.name} cannot be reinforced.`, unit.id)
    if (isManifestation(s)) error(`${s.name} is a manifestation: it comes from a lore, not the roster.`, unit.id)
    if (isTerrain(s) && place !== 'terrain') error(`${s.name} is faction terrain: add it as the terrain feature.`, unit.id)
    if (isLegends(s, book.now)) error(`${s.name} has gone to Warhammer Legends.`, unit.id)
    if (s.aos?.armyOfRenownOnly) error(`${s.name} can only be taken in its Army of Renown.`, unit.id)
    if (s.aos?.season && s.aos.season !== currentSeason(book.now))
      error(`${s.name} is legal only in the ${s.aos.season} General’s Handbook (now ${currentSeason(book.now)}).`, unit.id)
    const leader = regiment && sheet(regiment.hero)
    if (s.aos?.onlyInRegimentOf && (place !== 'regiment' || !leader || !nameMatches(leader, s.aos.onlyInRegimentOf)))
      error(`${s.name} can only be taken in ${s.aos.onlyInRegimentOf}’s regiment.`, unit.id)
    if (place === 'auxiliary' && (s.aos?.regiment ?? []).some((o) => o.required))
      error(`${s.name} must lead its regiment: it cannot be an auxiliary unit.`, unit.id)
    if (place === 'leader' && isHero(s) && (s.aos?.regiment?.length ?? 0) === 0)
      error(`${s.name} cannot lead a regiment.`, unit.id)
    // The list's choice of the season's warscrolls, all or none.
    if (s.aos?.variantOf && !list.seasonal && legalNow(s, book.now))
      error(`${s.name} is a${/^[aeiou]/i.test(s.aos.variantLabel ?? '') ? 'n' : ''} ${s.aos.variantLabel} warscroll: switch the list to ${s.aos.variantLabel} warscrolls to take it.`, unit.id)
    const seasonal = list.seasonal ? seasonalVersionOf(s, book) : undefined
    if (seasonal && !s.aos?.variantOf)
      error(`This list uses ${seasonal.aos?.variantLabel} warscrolls: take ${seasonal.name} instead of ${s.name}.`, unit.id)
  }

  // One unit, one warscroll: never the regular one for some and the season's for others.
  const sheetIds = new Set(units.map(({ unit }) => unit.sheetId))
  for (const id of sheetIds) {
    const s = sheetOf(book, id)
    if (s?.aos?.variantOf && sheetIds.has(s.aos.variantOf))
      error(`${s.aos.baseName}: every unit of it must use the same warscroll, the regular one or ${s.name}.`)
  }

  // Across the army.
  const counts = new Map<string, number>()
  for (const { unit } of units) counts.set(unit.sheetId, (counts.get(unit.sheetId) ?? 0) + 1)
  for (const [sheetId, count] of counts) {
    const s = sheetOf(book, sheetId)
    if (!s) continue
    if (s.aos?.unique && count > 1) error(`${s.name} is unique: take it once.`)
    if (s.aos?.onePerUnitOf) {
      const allowed = units.filter(({ unit }) => { const u = sheet(unit); return u !== undefined && nameMatches(u, s.aos!.onePerUnitOf!) }).length
      if (count > allowed) error(`${s.name}: one for each ${s.aos.onePerUnitOf} in the army (you have ${allowed}).`)
    }
    for (const other of s.aos?.excludes ?? [])
      if (units.some(({ unit }) => { const u = sheet(unit); return u !== undefined && nameMatches(u, other) })) error(`${s.name} and ${other} cannot be in the same army.`)
  }

  // Enhancements.
  const tables = factionOptions(book.groups).enhancementTables
  const perTable = new Map<string, number>()
  const seen = new Set<string>()
  for (const e of list.enhancements) {
    perTable.set(e.table, (perTable.get(e.table) ?? 0) + 1)
    const table = tables.find((t) => t.table === e.table)
    const target = units.find(({ unit }) => unit.id === e.unitId)?.unit
    const s = target && sheet(target)
    if (!table || !table.options.some((o) => o.name === e.name)) error(`${e.name} is not an enhancement this faction has.`)
    else if (!s) error(`${e.name} is on a unit that is no longer in the list.`)
    else if (!eligibleFor(table, s)) error(`${e.name} (${e.table}) cannot go on ${nameOf(target)}.`, target.id)
    if (seen.has(e.name)) error(`${e.name} is taken twice.`)
    seen.add(e.name)
  }
  for (const [table, count] of perTable) if (count > 1) error(`Take one enhancement from ${table}.`)

  // A Regiment of Renown.
  if (list.regimentOfRenown) {
    const s = sheet(list.regimentOfRenown)
    if (!s || !isRenown(s)) error('The Regiment of Renown is no longer in the installed data.')
    else if (isLegends(s, book.now)) error(`${s.name} has gone to Warhammer Legends.`)
  }

  // Points.
  const points = pointsOf(list, book)
  if (points.total > list.pointsLimit) error(`The list is ${points.total - list.pointsLimit} points over the limit of ${list.pointsLimit}.`)
  for (const { unit } of units) {
    const cost = points.units[unit.id] ?? 0
    if (cost > list.pointsLimit / 2) error(`${nameOf(unit)} costs ${cost} points: more than half the limit of ${list.pointsLimit}.`, unit.id)
  }
  const left = list.pointsLimit - points.total
  if (left >= 50 && list.regiments.length > 0)
    issues.push({ severity: 'info', message: `${left} points left: 50 or more unspent gives 1 extra command point in the first battle round.` })
  if (list.auxiliary.length > 0)
    issues.push({ severity: 'info', message: `${list.auxiliary.length} auxiliary unit${list.auxiliary.length === 1 ? '' : 's'}: the player with fewer gains 1 extra command point each battle round.` })

  return issues
}
