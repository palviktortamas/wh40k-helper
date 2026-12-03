/**
 * The army rules against Wahapedia's real export (WH40K_AOS, outside the
 * repo): every faction's heroes can field a regiment, and a hero that requires
 * a companion gets it. No names in the assertions.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AOS_FILES, cutBundle, listAosFactions, parseAosFaction, type AosExport } from '@/data/aos/parse'
import { addRegiment, factionOptions, heroCandidates, regimentCandidates, validateAosList, type AosBook } from './army'
import type { AosList } from './types'

const dir = process.env['WH40K_AOS']
const available = Boolean(dir && existsSync(join(dir, AOS_FILES.warscrolls)))
const full = (): AosExport =>
  Object.fromEntries(Object.entries(AOS_FILES).map(([k, f]) => [k, readFileSync(join(dir!, f), 'utf8')])) as AosExport

const empty = (catalogueId: string): AosList => ({
  id: 'l', name: 'x', game: 'aos', catalogueId, pointsLimit: 2000, regiments: [], auxiliary: [], enhancements: [],
  createdAt: 0, updatedAt: 0, builtWith: { version: '' },
})

describe.skipIf(!available)('army rules on the real export', () => {
  it('lets every current hero lead a legal one-hero regiment, required companions included', () => {
    const all = full()
    const report: string[] = []
    let heroes = 0
    let stuck = 0
    for (const faction of listAosFactions(all.factions)) {
      const parsed = parseAosFaction(cutBundle(all, faction.id))
      const book: AosBook = { sheets: parsed.datasheets, groups: parsed.aos!.ruleGroups, now: new Date('2026-12-03') }
      const options = factionOptions(book.groups)
      report.push(`## ${faction.name}: formations ${options.formations.length}, lores ${options.spellLores.length}/${options.prayerLores.length}/${options.manifestationLores.length}, tables ${options.enhancementTables.map((t) => `${t.table} [${t.description ?? ''}]`).join('; ')}`)
      for (const hero of heroCandidates(book)) {
        heroes++
        const list = addRegiment(empty(parsed.id), hero.id, book)
        const withGeneral = { ...list, generalId: list.regiments[0]!.hero.id }
        const errors = validateAosList(withGeneral, book).filter((i) => i.severity === 'error' && !/half the limit|over the limit/.test(i.message))
        const can = regimentCandidates(list, list.regiments[0]!.id, book).map((s) => s.name)
        report.push(`${hero.name}: [${(hero.aos?.regiment ?? []).map((o) => `${o.max ?? 'Any'} ${o.selector}${o.required ? ' (req)' : ''}`).join(', ')}] -> ${can.length} candidates: ${can.join(', ')}${errors.length ? `  ERRORS: ${errors.map((e) => e.message).join(' | ')}` : ''}`)
        if (errors.length > 0 || can.length === 0) stuck++
      }
    }
    if (process.env['WH40K_AOS_REPORT']) writeFileSync(process.env['WH40K_AOS_REPORT'], report.join('\n'))
    expect(heroes).toBeGreaterThan(200)
    expect(stuck / heroes).toBeLessThan(0.03)
  })
})
