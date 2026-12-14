/**
 * Wargear that is not a weapon but changes one ("attacks made with this
 * model's Big Claw can re-roll …") belongs on that weapon's row, not in a
 * separate list nobody reads mid-fight. Invented names — no game data.
 */

import { describe, expect, it } from 'vitest'
import { wargearOnWeapons } from './weapons'
import type { WeaponRow } from './weapons'
import type { WeaponProfile } from '@/data/model'

const profile = (id: string, name: string, kind: 'ranged' | 'melee'): WeaponProfile =>
  ({ id, name, kind, range: kind === 'melee' ? 'Melee' : '12"', a: '2', skill: '3+', s: '5', ap: '-1', d: '1', keywords: [] }) as WeaponProfile

const rows: WeaponRow[] = [
  { profile: profile('w1', 'Big Claw', 'melee'), count: 5 },
  { profile: profile('w2', 'Shouty Gun', 'ranged'), count: 4 },
]

const ability = (name: string, text: string) => ({ id: name, name, kind: 'wargear', text }) as never

describe('wargear that changes a weapon', () => {
  it('goes on the row of the weapon its rule names', () => {
    const { notes, rest } = wargearOnWeapons(
      [['Twin Claws', 1]],
      [ability('Twin Claws', "Attacks made with this model's Big Claw weapon can re-roll hit rolls.")],
      rows,
    )
    expect(notes.get('w1')).toEqual([
      { name: 'Twin Claws', count: 1, text: "Attacks made with this model's Big Claw weapon can re-roll hit rolls." },
    ])
    expect(notes.get('w2')).toBeUndefined()
    expect(rest).toEqual([])
  })

  it('leaves wargear whose rule names no weapon where it was', () => {
    const { notes, rest } = wargearOnWeapons(
      [['Lucky Charm', 1], ['Spare Bits', 2]],
      [ability('Lucky Charm', 'The bearer has a 5+ invulnerable save.')],
      rows,
    )
    expect(notes.size).toBe(0)
    expect(rest).toEqual([['Lucky Charm', 1], ['Spare Bits', 2]])
  })

  it('does not match part of a word', () => {
    const { notes } = wargearOnWeapons(
      [['Polish', 1]],
      [ability('Polish', 'Attacks made with this model’s Big Clawed Fist hit harder.')],
      rows,
    )
    expect(notes.size).toBe(0)
  })
})
