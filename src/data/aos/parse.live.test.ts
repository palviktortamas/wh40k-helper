/**
 * The AoS parser against Wahapedia's real export. Needs WH40K_AOS: a directory
 * holding the export's CSV files (outside the repo). Every faction is parsed;
 * no names in the assertions.
 */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AOS_FILES, cutBundle, isLegends, listAosFactions, parseAosFaction, type AosExport } from './parse'

const dir = process.env['WH40K_AOS']
const available = Boolean(dir && existsSync(join(dir, AOS_FILES.warscrolls)))
const full = (): AosExport =>
  Object.fromEntries(Object.entries(AOS_FILES).map(([k, f]) => [k, readFileSync(join(dir!, f), 'utf8')])) as AosExport

describe.skipIf(!available)('AoS factions from the real export', () => {
  it('parses every faction into priced warscrolls with weapons and rules', () => {
    const all = full()
    const factions = listAosFactions(all.factions)
    expect(factions.length).toBeGreaterThan(20)
    let empty = 0
    let priced = 0
    let total = 0
    let noSave = 0
    let sheets = 0
    for (const faction of factions) {
      const parsed = parseAosFaction(cutBundle(all, faction.id))
      // Other factions' units ride along for Regiments of Renown; the regiments have no stat line.
      const current = parsed.datasheets.filter((d) => !isLegends(d) && !d.aos?.renownOnly && d.role !== 'Regiment of Renown')
      if (current.length === 0) {
        empty++
        continue
      }
      sheets += current.length
      for (const d of current) {
        if (d.stats[0]?.sv === undefined) noSave++
        // A text the export cut short may end inside a tag; the install completes those from the site.
        for (const a of d.abilities) expect(a.text, `${faction.name}: ${d.name} / ${a.name}`).not.toMatch(/<[a-z]|%\d/)
        for (const w of d.weapons) expect(w.keywords.join(), `${faction.name}: ${d.name}`).not.toMatch(/<|%/)
      }
      // Units, not manifestations or terrain, carry points.
      const units = current.filter((d) => !/manifestation|endless spell|terrain/i.test(d.role ?? ''))
      const unpriced = units.filter((d) => !d.pricing)
      if (unpriced.length > 0) console.log(`${faction.name}: ${units.length - unpriced.length}/${units.length} priced; not:`, unpriced.map((d) => `${d.name} [${d.role}]`).join(', '))
      priced += units.length - unpriced.length
      total += units.length
      expect(parsed.aos!.ruleGroups.length, faction.name).toBeGreaterThan(0)
    }
    // Some export "factions" are grand alliances or legends-only lists.
    expect(empty).toBeLessThan(factions.length / 2)
    expect(priced / total).toBeGreaterThan(0.9)
    expect(noSave / sheets).toBeLessThan(0.02)
  })
})
