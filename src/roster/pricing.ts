/**
 * Points from the price list where it and the catalogue disagree.
 *
 * Spec §4.1 puts the Munitorum Field Manual mirror ahead of BSData for points
 * (`POINTS_PRECEDENCE`). The constraint evaluator only knows BSData's costs, so
 * a unit BSData prices flat across sizes the manual prices in bands comes out
 * wrong. Where the datasheet carries the manual's bands, the unit's points are
 * the band for its ordinal copy and the price for its model count.
 */

import type { Datasheet, Detachment } from '@/data/model'
import { normaliseName } from '@/data/link/merge'
import type { EvaluationResult } from './evaluate'
import { modelsOnTable } from './size'
import type { Roster, Selection } from './types'

/** The list's enhancement costs by normalised name, across a catalogue's detachments. */
export function enhancementPrices(detachments: readonly Detachment[] = []): Map<string, number> {
  const prices = new Map<string, number>()
  for (const d of detachments)
    for (const e of d.enhancements) if (e.points !== undefined) prices.set(normaliseName(e.name), e.points)
  return prices
}

/** What the list charges for the enhancements inside a unit, or undefined when it names none of them. */
function listedEnhancements(unit: Selection, prices: Map<string, number>): number | undefined {
  let total: number | undefined
  const walk = (s: Selection) => {
    const price = prices.get(normaliseName(s.name))
    if (price !== undefined) total = (total ?? 0) + price * s.count
    s.selections.forEach(walk)
  }
  unit.selections.forEach(walk)
  return total
}

/**
 * What the price list charges for the wargear inside a unit: each option it
 * names, times how many are taken (counts multiply down the tree, a count
 * being per copy of its parent). Undefined when the list prices no wargear
 * for this datasheet, so the catalogue's own costs stand.
 */
function listedWargear(unit: Selection, sheet: Datasheet | undefined): number | undefined {
  if (!sheet?.wargearPoints?.length) return undefined
  const prices = new Map(sheet.wargearPoints.map((w) => [normaliseName(w.name), w.points]))
  let total = 0
  const walk = (s: Selection, copies: number) => {
    const n = copies * s.count
    total += (prices.get(normaliseName(s.name)) ?? 0) * n
    for (const child of s.selections) walk(child, n)
  }
  for (const child of unit.selections) walk(child, unit.count)
  return total
}

/**
 * The manual's price for `models` models of the `ordinal`-th copy (1-based) of
 * a datasheet. A count the list does not price pays the next size up — the
 * same way the catalogue's own size groups behave — and a count beyond the
 * list, or a copy no band covers, has no manual price.
 */
export function mfmPriceOf(sheet: Datasheet | undefined, models: number, ordinal: number): number | undefined {
  const band = sheet?.pricing?.find((b) => ordinal >= b.from && (b.to === undefined || ordinal <= b.to))
  if (!band || band.costs.length === 0) return undefined
  const sizes = [...band.costs].sort((a, b) => a.models - b.models)
  return (sizes.find((c) => c.models >= models) ?? undefined)?.points
}

export type PricedRoster = {
  points: number
  unitPoints: Record<string, number>
  /** Whether any unit's price came from the manual rather than the catalogue. */
  adjusted: boolean
}

/**
 * Restates each root unit's points from the manual's bands. A unit's cost from
 * the catalogue also carries the enhancements and the costed wargear inside it,
 * which the bands do not include, so those are kept on top; only the models'
 * part is replaced, and only when the two disagree.
 */
export function withMfmPoints(
  roster: Roster,
  evaluation: Pick<EvaluationResult, 'points' | 'unitPoints'> &
    Partial<Pick<EvaluationResult, 'unitEnhancementPoints' | 'unitWargearPoints'>>,
  sheets: readonly Datasheet[],
  /** The list's enhancement costs (`enhancementPrices`); without them the catalogue's stand. */
  enhancements: Map<string, number> = new Map(),
): PricedRoster {
  const sheetOf = new Map(sheets.map((s) => [s.id, s]))
  const seen = new Map<string, number>()
  const unitPoints = { ...evaluation.unitPoints }
  let points = evaluation.points
  let adjusted = false
  for (const unit of roster.selections) {
    const ordinal = (seen.get(unit.entryId) ?? 0) + 1
    seen.set(unit.entryId, ordinal)
    const before = unitPoints[unit.id]
    if (before === undefined) continue
    const models = modelsOnTable(unit)
    const listed = models === 0 ? undefined : mfmPriceOf(sheetOf.get(unit.entryId), models, ordinal)
    // The list prices the models; an enhancement on the unit is paid on top, at
    // the list's price when it names it. Only where the catalogue marks an
    // enhancement is one looked for, so a same-named option is never charged.
    const catalogueEnhancements = evaluation.unitEnhancementPoints?.[unit.id] ?? 0
    const enhancement =
      catalogueEnhancements > 0 ? (listedEnhancements(unit, enhancements) ?? catalogueEnhancements) : 0
    // Wargear options that cost points ("per Big Gun") are paid on top too: at
    // the list's price where it names them, else at the catalogue's.
    const catalogueWargear = evaluation.unitWargearPoints?.[unit.id] ?? 0
    const wargear = listedWargear(unit, sheetOf.get(unit.entryId)) ?? catalogueWargear
    const price =
      listed === undefined
        ? before - catalogueEnhancements - catalogueWargear + enhancement + wargear
        : listed + enhancement + wargear
    if (price === before) continue
    unitPoints[unit.id] = price
    points += price - before
    adjusted = true
  }
  return { points, unitPoints, adjusted }
}
