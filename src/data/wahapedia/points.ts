/**
 * Points from Wahapedia's export, in place of the Munitorum Field Manual mirror
 * that went away with BSData's 40k repos (2026-11-24). The export carries the
 * same things the mirror did: price bands per datasheet ("your 1st to 3rd
 * units cost"), Detachment Points, Force Dispositions and enhancement costs,
 * and it is kept current with each balance update.
 *
 * The result has the mirror's shape (`MfmCatalogue`), so it merges onto a
 * catalogue the same way. This file knows the export's *format*; the content
 * only ever exists on the device and on the owner's server.
 */

import type { Detachment, PricingBand, WargearPoints } from '../model'
import type { MfmCatalogue, MfmUnit } from '../mfm/parse'
import { normaliseName } from '../link/merge'
import { parsePipeCsv } from '@/stratagems/parseCsv'
import { titleCase } from '@/missions/types'

/** Where each file of the export lives; fetched through the owner's server (no CORS). */
export const WAHAPEDIA_EXPORT = 'https://wahapedia.ru/wh40k11ed'
export const POINTS_FILES = {
  datasheets: 'Datasheets.csv',
  costs: 'Datasheets_models_cost.csv',
  detachments: 'Detachments.csv',
  enhancements: 'Enhancements.csv',
  lastUpdate: 'Last_update.csv',
} as const

export type WahapediaPointsFiles = Record<keyof typeof POINTS_FILES, string>

/** What a catalogue holds, by name: the points table is cut down to that. */
export type PointsBook = { datasheets: readonly string[]; detachments: readonly string[] }

const ORDINAL = '(\\d+)(?:st|nd|rd|th)'
const ALL = /^your unit costs?$/i
const RANGE = new RegExp(`^your ${ORDINAL} to ${ORDINAL} units? costs?$`, 'i')
const ONWARDS = new RegExp(`^your ${ORDINAL}\\s*\\+ units? costs?$`, 'i')
const SINGLE = new RegExp(`^your ${ORDINAL} units? costs?$`, 'i')

/** "YOUR 1ST TO 3RD UNITS COST" → copies 1–3; anything else is not a band heading. */
export function parseBandHeader(text: string): { from: number; to?: number } | undefined {
  const t = text.trim()
  if (ALL.test(t)) return { from: 1 }
  let m = RANGE.exec(t)
  if (m) return { from: Number(m[1]), to: Number(m[2]) }
  m = ONWARDS.exec(t)
  if (m) return { from: Number(m[1]) }
  m = SINGLE.exec(t)
  if (m) return { from: Number(m[1]), to: Number(m[1]) }
  return undefined
}

/** "10 models", "1 model", "6-10 models" (a range is priced at its top). */
const SIZE = /^(?:\d+\s*[-–]\s*)?(\d+) models?$/i

const sentence = (text: string) => {
  const lower = text.trim().toLowerCase()
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

/** "per Big Gun" — a wargear option's price, each. */
const PER = /^per\s+(.+)$/i

function pricingOf(lines: Record<string, string>[]): { pricing: PricingBand[]; wargearPoints: WargearPoints[] } {
  const bands: PricingBand[] = []
  const wargearPoints: WargearPoints[] = []
  let current: PricingBand | undefined
  for (const line of [...lines].sort((a, b) => Number(a['line']) - Number(b['line']))) {
    const description = (line['description'] ?? '').trim()
    const header = parseBandHeader(description)
    if (header) {
      current = { label: sentence(description), ...header, costs: [] }
      bands.push(current)
      continue
    }
    // Wargear options ("per Big Gun") and composition headings close no band
    // but are not model counts either; only "N models" lines price a size.
    const size = SIZE.exec(description)
    const points = Number(line['cost'])
    const per = PER.exec(description)
    if (per && line['cost'] !== '' && !Number.isNaN(points)) {
      wargearPoints.push({ name: per[1]!.trim(), points })
      continue
    }
    if (!size || !current || line['cost'] === '' || Number.isNaN(points)) {
      if (/^wargear options$/i.test(description)) current = undefined
      continue
    }
    current.costs.push({ models: Number(size[1]), points })
  }
  return { pricing: bands.filter((b) => b.costs.length > 0), wargearPoints }
}

/**
 * The points table for one catalogue. Datasheets and detachments are matched by
 * name; a name the export has in several factions (a shared datasheet, a
 * chapter's copy) is taken from the faction that holds most of the catalogue.
 */
export function buildPointsTable(files: WahapediaPointsFiles, book: PointsBook): MfmCatalogue {
  const wanted = new Set(book.datasheets.map(normaliseName))
  const wantedDetachments = new Set(book.detachments.map(normaliseName))

  const costLines = new Map<string, Record<string, string>[]>()
  for (const row of parsePipeCsv(files.costs)) {
    const id = row['datasheet_id'] ?? ''
    costLines.set(id, [...(costLines.get(id) ?? []), row])
  }
  const sheets = parsePipeCsv(files.datasheets).filter(
    (d) => wanted.has(normaliseName(d['name'] ?? '')) && costLines.has(d['id'] ?? ''),
  )

  const hits = new Map<string, number>()
  for (const d of sheets) hits.set(d['faction_id'] ?? '', (hits.get(d['faction_id'] ?? '') ?? 0) + 1)
  const rank = (faction: string | undefined) => hits.get(faction ?? '') ?? 0

  const units = new Map<string, MfmUnit & { faction: string }>()
  for (const d of sheets) {
    const key = normaliseName(d['name'] ?? '')
    const { pricing, wargearPoints } = pricingOf(costLines.get(d['id'] ?? '') ?? [])
    if (pricing.length === 0) continue
    const held = units.get(key)
    if (held && rank(held.faction) >= rank(d['faction_id'])) continue
    units.set(key, {
      name: d['name'] ?? '',
      pricing,
      ...(wargearPoints.length > 0 ? { wargearPoints } : {}),
      leaderTo: [],
      supportTo: [],
      faction: d['faction_id'] ?? '',
    })
  }

  const enhancementsBy = new Map<string, { name: string; points?: number }[]>()
  for (const e of parsePipeCsv(files.enhancements)) {
    const id = e['detachment_id'] ?? ''
    const points = Number(e['cost'])
    enhancementsBy.set(id, [
      ...(enhancementsBy.get(id) ?? []),
      { name: e['name'] ?? '', ...(e['cost'] !== '' && !Number.isNaN(points) ? { points } : {}) },
    ])
  }

  const detachments = new Map<string, Detachment & { faction: string }>()
  for (const d of parsePipeCsv(files.detachments)) {
    const key = normaliseName(d['name'] ?? '')
    if (!wantedDetachments.has(key)) continue
    const held = detachments.get(key)
    if (held && rank(held.faction) >= rank(d['faction_id'])) continue
    const dp = Number(d['dp'])
    const disposition = (d['force_disposition'] ?? '').trim()
    detachments.set(key, {
      name: d['name'] ?? '',
      ...(d['dp'] !== '' && !Number.isNaN(dp) ? { dp } : {}),
      forceDispositions: disposition ? disposition.split(/\s*[,;/]\s*/).map(titleCase) : [],
      enhancements: enhancementsBy.get(d['id'] ?? '') ?? [],
      sources: ['wahapedia'],
      faction: d['faction_id'] ?? '',
    })
  }

  const version = parsePipeCsv(files.lastUpdate)[0]?.['last_update']?.trim() ?? ''
  return {
    name: 'Wahapedia',
    slug: '',
    version,
    units: [...units.values()].map(({ faction: _f, ...u }) => u),
    detachments: [...detachments.values()].map(({ faction: _f, ...d }) => d),
  }
}
