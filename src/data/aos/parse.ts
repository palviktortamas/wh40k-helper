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

import type { Ability, AosRuleGroup, Datasheet, ParsedCatalogue, WeaponProfile } from '../model'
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
  lastUpdate: 'Last_update.csv',
} as const

export type AosExport = Record<keyof typeof AOS_FILES, string>

/** One faction's slice of the export: what is installed, kept and shared between devices. */
export type AosBundle = {
  factionId: string
  factionName: string
  /** The export's date, "2026-11-22 21:15:57". */
  version: string
  files: Omit<AosExport, 'factions' | 'lastUpdate'>
  /**
   * Whole texts for the descriptions the export cut short (`fullText.ts`), by
   * `warscroll id|name key` for a warscroll's ability and `faction|name key`
   * for a faction rule.
   */
  fullTexts?: Record<string, string>
}

/** Bump when the parsed model changes: installed factions re-parse from their bundle. */
export const AOS_PARSER_VERSION = 1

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
  const warscrolls = cut(full.warscrolls, (w) => w['faction_id'] === factionId)
  const ids = new Set(parsePipeCsv(warscrolls).map((w) => w['id']))
  const ofOurs = (row: Record<string, string>) => ids.has(row['warscroll_id'])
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

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

/** "This unit will move to Warhammer Legends on 1 June 2027." → 2027-06-01. */
function legendsDate(notes: string): string | undefined {
  const m = /legends on (\d{1,2}) ([a-z]+) (\d{4})/i.exec(notes)
  if (!m) return undefined
  const month = MONTHS.indexOf(m[2]!.toLowerCase())
  if (month < 0) return undefined
  return `${m[3]}-${String(month + 1).padStart(2, '0')}-${m[1]!.padStart(2, '0')}`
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

  const datasheets: Datasheet[] = []
  for (const w of parsePipeCsv(bundle.files.warscrolls)) {
    // Placeholder rows ("virtual") stand in for variants on the site; a Regiment
    // of Renown is a bundle of other factions' units, which the list builder takes up.
    if (w['virtual'] === 'true' || /regiment of renown/i.test(w['role'] ?? '')) continue
    const id = w['id'] ?? ''
    const name = clean(w['name'] ?? '')
    const size = Number(w['UnitSize']) || 1
    const cost = Number(w['Cost'])
    const priced = w['Cost'] !== '' && !Number.isNaN(cost)
    const reinforced = w['no_reinforced'] !== 'true' && size > 1
    const kw = keywords.get(id) ?? []
    const keyword = (r: Record<string, string>) => (value(r['parameter']) ? `${r['keyword']} (${r['parameter']})` : r['keyword'] ?? '')
    const notes = clean(w['notes'] ?? '')
    const legendsFrom = legendsDate(notes)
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
        abilityOf(r, `${id}:a${r['line']}`, 'datasheet', clean(r['name'] ?? ''), bundle.fullTexts?.[`${id}|${fullTextKey(r['name'] ?? '')}`]),
      ),
      models: [{ id: `${id}:m`, name, min: size, max: reinforced ? size * 2 : size, optionGroupIds: [] }],
      ...(priced ? { basePoints: cost, pricing: [{ from: 1, costs: [{ models: size, points: cost }, ...(reinforced ? [{ models: size * 2, points: cost * 2 }] : [])] }] } : {}),
      associations: [],
      constraints: [],
      sources: ['wahapedia'],
      ...(legendsFrom ? { legendsFrom } : {}),
      ...(regimentOptions ? { regimentOptions } : {}),
      ...(notes ? { notes } : {}),
    })
  }

  const groups: AosRuleGroup[] = []
  for (const row of parsePipeCsv(bundle.files.factionAbilities)) {
    const type = clean(row['type_name'] ?? '')
    const name = clean(row['subtype_name'] ?? '') || type
    let group = groups.find((g) => g.type === type && g.name === name)
    if (!group) groups.push((group = { type, name, abilities: [] }))
    group.abilities.push(
      abilityOf(
        row,
        `${bundle.factionId}:${row['subtype_id'] || row['type_id']}:${row['line']}:${group.abilities.length}`,
        'faction',
        titleCase(clean(row['name'] ?? '')),
        bundle.fullTexts?.[`faction|${fullTextKey(row['name'] ?? '')}`],
      ),
    )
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
    aos: { version: bundle.version, ruleGroups: groups },
  }
}
