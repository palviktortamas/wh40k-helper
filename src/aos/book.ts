import type { CatalogueRecord } from '@/data/db'
import type { AosBook } from './army'

/** What the army rules read from an installed Age of Sigmar faction, as of now. */
export const bookOf = (catalogue: CatalogueRecord, now: Date = new Date()): AosBook => ({
  sheets: catalogue.parsed.datasheets,
  groups: catalogue.parsed.aos?.ruleGroups ?? [],
  now,
})
