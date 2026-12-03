import type { Datasheet } from '@/data/model'
import { COUNTS, STAGES, type CollectionEntry, type Count } from './types'

/**
 * Sets one stage's count and moves the others so the stages still nest: what
 * is painted has been assembled, and what is assembled was bought. Raising
 * painted raises the stages below it; lowering bought lowers the ones above.
 * What is planned is not owned yet, so it moves on its own.
 */
export function withCount(entry: CollectionEntry, stage: Count, count: number): CollectionEntry {
  const n = Math.max(0, Math.floor(count))
  const next = { ...entry, [stage]: n }
  if (stage === 'planned') return next
  const at = STAGES.indexOf(stage)
  for (let i = at - 1; i >= 0; i--) next[STAGES[i]!] = Math.max(next[STAGES[i]!], n)
  for (let i = at + 1; i < STAGES.length; i++) next[STAGES[i]!] = Math.min(next[STAGES[i]!], n)
  return next
}

/** The price list's sizes for a first copy, smallest first. */
const sizesOf = (sheet: Datasheet | undefined) =>
  [...(sheet?.pricing?.find((b) => b.from <= 1)?.costs ?? sheet?.pricing?.[0]?.costs ?? [])].sort(
    (a, b) => a.models - b.models,
  )

/** A new row starts at one unit of the smallest size it is sold at. */
export const startingModels = (sheet: Datasheet | undefined): number => sizesOf(sheet)[0]?.models ?? 1

/**
 * What `models` models are worth in points: as many whole units as fit,
 * biggest size first (a 20-model mob costs less than two of 10), and any models
 * short of a unit at the smallest unit's rate per model. Without a price list
 * the catalogue's cost is taken per model, which is right for the single-model
 * datasheets that lack one.
 */
export function pointsForModels(sheet: Datasheet | undefined, models: number): number {
  if (!sheet || models <= 0) return 0
  const sizes = sizesOf(sheet)
  if (sizes.length === 0) return (sheet.basePoints ?? 0) * models
  let left = models
  let points = 0
  for (const size of [...sizes].reverse()) {
    while (left >= size.models) {
      points += size.points
      left -= size.models
    }
  }
  const smallest = sizes[0]!
  return points + Math.round((left * smallest.points) / smallest.models)
}

export type StageTotals = { models: number; points: number }

/** Models and points at each stage, across a faction's collection. */
export function collectionStats(
  entries: readonly CollectionEntry[],
  sheets: Map<string, Datasheet>,
): Record<Count, StageTotals> {
  const totals = Object.fromEntries(COUNTS.map((s) => [s, { models: 0, points: 0 }])) as Record<Count, StageTotals>
  for (const entry of entries) {
    const sheet = sheets.get(entry.entryId)
    for (const stage of COUNTS) {
      const n = countOf(entry, stage)
      totals[stage].models += n
      totals[stage].points += pointsForModels(sheet, n)
    }
  }
  return totals
}

/** A row's count at a stage; a row saved before plans existed plans nothing. */
export const countOf = (entry: CollectionEntry, stage: Count): number => entry[stage] ?? 0

/** The add-unit picker's filter: any datasheet, or only those with models at a stage (or planned). */
export type StageFilter = 'any' | Count

/**
 * Whether a datasheet passes the add-unit filter. With a stage chosen, the
 * models the roster already fields count against that stage, so a datasheet
 * drops out once what is left cannot make another unit of its smallest size
 * (owner: "if all assembled units are already in the list, don't show it").
 */
export const hasStage = (
  entry: CollectionEntry | undefined,
  filter: StageFilter,
  modelsInList = 0,
  sheet?: Datasheet,
): boolean => filter === 'any' || (entry ? countOf(entry, filter) : 0) - modelsInList >= Math.max(1, startingModels(sheet))

/**
 * The Collection screen's filter: rows with models at a stage (or planned), and
 * the hobby backlog — bought but not all assembled, assembled but not all painted.
 */
export type RowFilter = 'all' | Count | 'toAssemble' | 'toPaint'

export const ROW_FILTERS: readonly { id: RowFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'planned', label: 'Planned' },
  { id: 'bought', label: 'Bought' },
  { id: 'assembled', label: 'Assembled' },
  { id: 'painted', label: 'Painted' },
  { id: 'toAssemble', label: 'To assemble' },
  { id: 'toPaint', label: 'To paint' },
]

export function rowMatches(entry: CollectionEntry, filter: RowFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'toAssemble') return entry.bought > entry.assembled
  if (filter === 'toPaint') return entry.assembled > entry.painted
  return countOf(entry, filter) > 0
}

/**
 * Rows kept under a season's alternative warscroll, folded into the regular
 * warscroll's row: they are the same models (owner, 2026-12-03). `variantOf`
 * maps a variant's datasheet id to the regular one's. Returns the rows to
 * save and the ids to remove.
 */
export function foldVariantRows(
  entries: readonly CollectionEntry[],
  variantOf: ReadonlyMap<string, { id: string; name: string }>,
  rowId: (entryId: string) => string,
): { save: CollectionEntry[]; remove: string[] } {
  const save = new Map<string, CollectionEntry>()
  const remove: string[] = []
  for (const entry of entries) {
    const base = variantOf.get(entry.entryId)
    if (!base) continue
    const into = save.get(base.id) ?? entries.find((e) => e.entryId === base.id) ?? { ...entry, id: rowId(base.id), entryId: base.id, name: base.name, bought: 0, assembled: 0, painted: 0, planned: 0 }
    save.set(base.id, {
      ...into,
      bought: into.bought + entry.bought,
      assembled: into.assembled + entry.assembled,
      painted: into.painted + entry.painted,
      planned: (into.planned ?? 0) + (entry.planned ?? 0),
    })
    remove.push(entry.id)
  }
  return { save: [...save.values()], remove }
}
