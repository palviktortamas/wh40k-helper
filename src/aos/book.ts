import type { CatalogueRecord } from '@/data/db'
import type { AosBook } from './army'

/** What the army rules read from an installed Age of Sigmar faction, as of now — for a list, with its choice of the season's warscrolls. */
export const bookOf = (catalogue: CatalogueRecord, list?: { seasonal?: boolean; showRetiring?: boolean }, now: Date = new Date()): AosBook => ({
  sheets: catalogue.parsed.datasheets,
  groups: catalogue.parsed.aos?.ruleGroups ?? [],
  commands: catalogue.parsed.aos?.commands ?? [],
  now,
  ...(list?.seasonal ? { seasonal: true } : {}),
  ...(list?.showRetiring ? { showRetiring: true } : {}),
})

/** The Collection keeps a season's alternative warscroll under the regular one: the same models. */
export const collectedUnder = (sheet: { id: string; aos?: { variantOf?: string } }): string => sheet.aos?.variantOf ?? sheet.id
