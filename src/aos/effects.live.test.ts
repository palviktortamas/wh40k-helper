/**
 * The effect reader over every rule of every faction in Wahapedia's real export
 * (WH40K_AOS, outside the repo). WH40K_AOS_EFFECTS=<faction id> writes, rule by
 * rule, what was read — the review the owner asked for, one unit at a time.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AOS_FILES, cutBundle, isLegends, listAosFactions, parseAosFaction, type AosExport } from '@/data/aos/parse'
import { readEffects, type AosEffect } from './effects'

const dir = process.env['WH40K_AOS']
const available = Boolean(dir && existsSync(join(dir, AOS_FILES.warscrolls)))
const full = (): AosExport =>
  Object.fromEntries(Object.entries(AOS_FILES).map(([k, f]) => [k, readFileSync(join(dir!, f), 'utf8')])) as AosExport

const show = (effects: readonly AosEffect[]) =>
  effects
    .map((e) => (e.mod ? `${e.mod.target}:${e.mod.stat} ${e.mod.value}${e.mod.when ? ` [${e.mod.when}]` : ''}` : e.grant ? `grant ${e.grant.target}:${e.grant.keyword}` : `note ${e.note}`))
    .join(', ')

describe.skipIf(!available)('the effect reader on the real export', () => {
  it('reads something from most friendly-target rules, and never throws', () => {
    const all = full()
    const wanted = process.env['WH40K_AOS_EFFECTS']
    let friendly = 0
    let read = 0
    const report: string[] = []
    for (const faction of listAosFactions(all.factions)) {
      const parsed = parseAosFaction(cutBundle(all, faction.id))
      const rules = [
        ...parsed.datasheets
          .filter((d) => !isLegends(d) && !d.aos?.renownOnly)
          .flatMap((d) => d.abilities.map((a) => ({ where: d.name, a }))),
        ...parsed.aos!.ruleGroups.flatMap((g) => g.abilities.map((a) => ({ where: `${g.type} / ${g.name}`, a }))),
      ]
      if (faction.id === wanted) report.push(`# ${faction.name}`)
      for (const { where, a } of rules) {
        const e = readEffects(a)
        const any = e.base.length + e.thresholds.length + e.choices.length > 0
        if (e.target !== 'enemy') {
          friendly++
          if (any) read++
        }
        if (faction.id === wanted) {
          report.push(`\n## ${where} — ${a.name} [${a.timing ?? ''}] → ${e.target}, ${e.duration}${e.armyState ? ', ARMY STATE' : ''}`)
          if (e.base.length) report.push(`   ${show(e.base)}`)
          for (const t of e.thresholds) report.push(`   ${t.label}: ${show(t.effects)}`)
          for (const c of e.choices) report.push(`   • ${c.name}: ${show(c.effects) || '(nothing read)'}`)
          if (!any) report.push('   (nothing read)')
        }
      }
    }
    if (wanted && process.env['WH40K_AOS_REPORT']) writeFileSync(process.env['WH40K_AOS_REPORT'], report.join('\n'))
    expect(friendly).toBeGreaterThan(500)
    // Many friendly rules move, summon or heal — no number to change. Most that buff are read.
    expect(read / friendly).toBeGreaterThan(0.3)
  })
})
