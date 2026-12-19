/**
 * The battlepack reader against the site's real General's Handbook page. Needs
 * WH40K_AOS: a directory (outside the repo) holding `general-s-handbook.html`
 * and `core-rules.html`, saved from the site. No names in the assertions.
 */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { latestHandbookPage, parseBattlepack } from './battlepack'

const dir = process.env['WH40K_AOS']
const page = dir ? join(dir, 'general-s-handbook.html') : ''
const available = Boolean(dir && existsSync(page))

describe.skipIf(!available)('the battlepack from the real page', () => {
  // Read inside the tests: a skipped describe still runs its body.
  let cached: ReturnType<typeof parseBattlepack> | undefined
  const read = () => (cached ??= parseBattlepack(readFileSync(page, 'utf8'), 'x'))

  it('reads every battle tactics card with its three tiers in order', () => {
    const pack = read()
    expect(pack.title).not.toBe('')
    expect(pack.cards.length).toBeGreaterThanOrEqual(6)
    for (const card of pack.cards) {
      expect(card.name).not.toBe('')
      expect(card.tactics).toHaveLength(3)
      expect(new Set(card.tactics.map((t) => t.tier)).size).toBe(3)
      for (const t of card.tactics) {
        expect(t.points).toBeGreaterThan(0)
        expect(t.text.length).toBeGreaterThan(30)
        expect(t.text).not.toMatch(/<|VICTORY/)
      }
    }
    expect(new Set(pack.cards.map((c) => c.id)).size).toBe(pack.cards.length)
  })

  it('keeps a card\'s set-up and its abilities apart from the tactics', () => {
    const pack = read()
    expect(pack.cards.some((c) => c.setup)).toBe(true)
    expect(pack.cards.some((c) => c.abilities.length > 0)).toBe(true)
    for (const c of pack.cards) for (const a of c.abilities) expect(a.name && a.timing && a.text).toBeTruthy()
  })

  it('reads every battleplan with its scoring, abilities and map', () => {
    const pack = read()
    expect(pack.battleplans.length).toBeGreaterThanOrEqual(6)
    for (const plan of pack.battleplans) {
      expect(plan.text).toMatch(/victory points/i)
      expect(plan.text).not.toMatch(/</)
      expect(plan.map).toMatch(/^https:\/\/.+\.png$/)
      for (const a of plan.abilities) expect(a.name && a.timing && a.text).toBeTruthy()
    }
    expect(pack.battleplans.filter((p) => p.abilities.length > 0).length).toBeGreaterThan(pack.battleplans.length / 2)
  })

  it('finds the newest handbook from the core rules page', () => {
    const core = join(dir!, 'core-rules.html')
    if (!existsSync(core)) return
    expect(latestHandbookPage(readFileSync(core, 'utf8'))).toMatch(/general-s-handbook-\d{4}-\d{2}\/$/)
  })
})
