/**
 * The Wahapedia points table against the real catalogues. Needs the fixtures
 * (WH40K_FIXTURES) and a directory holding the export's CSV files
 * (WH40K_WAHAPEDIA); both live outside the repo. No names in the assertions.
 */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseCatalogue } from '../bsdata/parse'
import { mergeMfm } from '../link/merge'
import { parseMfm } from '../mfm/parse'
import { buildPointsTable, POINTS_FILES, type WahapediaPointsFiles } from './points'
import {
  configuredFactions,
  fixturesAvailable,
  loadCatalogueOf,
  loadGameSystem,
  loadLibrariesOf,
  loadMfmTextOf,
} from '../../../test/fixtures'

const dir = process.env['WH40K_WAHAPEDIA']
const available = fixturesAvailable() && Boolean(dir && existsSync(join(dir, POINTS_FILES.costs)))
const files = (): WahapediaPointsFiles =>
  Object.fromEntries(
    Object.entries(POINTS_FILES).map(([k, f]) => [k, readFileSync(join(dir!, f), 'utf8')]),
  ) as WahapediaPointsFiles

describe.skipIf(!available)('Wahapedia points on the real data', () => {
  for (const faction of available ? configuredFactions() : []) {
    it(`${faction.name}: prices the faction's own datasheets and detachments`, () => {
      const parsed = parseCatalogue(loadGameSystem(), loadCatalogueOf(faction), loadLibrariesOf(faction))
      const own = parsed.datasheets.filter((d) => !d.library)
      const ownDetachments = parsed.detachments.filter((d) => !d.library)
      const table = buildPointsTable(files(), {
        datasheets: parsed.datasheets.map((d) => d.name),
        detachments: parsed.detachments.map((d) => d.name),
      })
      const report = mergeMfm(parsed, table, 'wahapedia')
      const missing = report.unmatched.filter((u) => u.presentIn.includes('bsdata'))
      console.log(`${faction.name}: ${report.matchedDatasheets}/${own.length} datasheets, ${report.matchedDetachments}/${ownDetachments.length} detachments; not priced:`, missing.map((m) => m.name))
      expect(report.matchedDatasheets / own.length).toBeGreaterThan(0.9)
      expect(report.matchedDetachments).toBe(ownDetachments.length)
      expect(parsed.detachments.filter((d) => !d.library).every((d) => d.enhancements.every((e) => e.points !== undefined))).toBe(true)

      // Against the manual the mirror froze: say what changed, do not demand sameness.
      const mfmText = loadMfmTextOf(faction)
      if (mfmText) {
        const mfm = new Map(parseMfm(mfmText).units.map((u) => [u.name, JSON.stringify(u.pricing.map((b) => [b.from, b.to, b.costs]))]))
        const changed = table.units.filter((u) => mfm.has(u.name) && mfm.get(u.name) !== JSON.stringify(u.pricing.map((b) => [b.from, b.to, b.costs])))
        console.log(`${faction.name}: ${changed.length} datasheets priced differently from MFM`, changed.slice(0, 8).map((u) => u.name))
      }
    })
  }
})
