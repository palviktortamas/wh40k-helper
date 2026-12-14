/**
 * The reminder under a weapons table: stratagems that would change those
 * weapons. Invented stratagems — no game data in the repo.
 */

import { describe, expect, it } from 'vitest'
import { weaponStratagems } from './weapons'
import type { Stratagem } from './types'

const strat = (name: string, target: string, effect: string): Stratagem => ({
  id: name,
  name,
  factionId: 'f1',
  detachment: 'Test Host',
  core: false,
  cp: 1,
  turn: 'Either player’s turn',
  phase: 'Fight phase',
  when: 'Fight phase, when that unit is selected to fight.',
  target: target,
  effect,
})

const list = [
  strat('FRENZY', 'That **BRUTES** unit.', 'Your unit’s melee attacks have +1 __A__.'),
  strat('VOLLEY', 'One **INFANTRY** unit from your army.', 'Your unit’s ranged attacks have [SUSTAINED HITS 1].'),
  strat('BRACE', 'One **INFANTRY** unit from your army.', 'Your unit has a 5+ invulnerable save.'),
  strat('BIG CHOPPAS', 'One **WALKER** unit from your army.', 'Your unit’s melee attacks have +1 __S__.'),
]

const names = (kind: 'ranged' | 'melee', keywords: string[]) =>
  weaponStratagems(list, keywords, kind).map((w) => w.stratagem.name)

describe('stratagems for a unit’s weapons', () => {
  it('lists one that changes the melee attacks of a unit it may target', () => {
    const [frenzy] = weaponStratagems(list, ['Brutes', 'Infantry'], 'melee')
    expect(frenzy?.stratagem.name).toBe('FRENZY')
    expect(frenzy?.mods.map((m) => [m.stat, m.value])).toEqual([['A', '+1']])
  })

  it('keeps it under the half of the datasheet it is for', () => {
    expect(names('ranged', ['Brutes', 'Infantry'])).toEqual(['VOLLEY'])
    expect(weaponStratagems(list, ['Infantry'], 'ranged')[0]?.abilities).toEqual(['SUSTAINED HITS 1'])
  })

  it('leaves out what is not about weapons, and units it cannot target', () => {
    expect(names('melee', ['Brutes', 'Infantry'])).toEqual(['FRENZY'])
    expect(names('melee', ['Infantry'])).toEqual([])
  })
})
