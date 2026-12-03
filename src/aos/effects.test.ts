import { describe, expect, it } from 'vitest'
import type { Ability } from '@/data/model'
import { readEffects } from './effects'

// Invented rules in the export's wording (as the parser leaves it) — no game data.
const rule = (text: string, timing = 'Your Hero Phase', name = 'Rule'): Ability => ({ id: name, name, kind: 'datasheet', text, timing })

const summary = (text: string, timing?: string) => {
  const e = readEffects(rule(text, timing))
  return {
    target: e.target,
    duration: e.duration,
    mods: e.base.flatMap((x) => (x.mod ? [`${x.mod.target}:${x.mod.stat} ${x.mod.value}${x.mod.when ? ` [${x.mod.when}]` : ''}`] : [])),
    grants: e.base.flatMap((x) => (x.grant ? [`${x.grant.target}:${x.grant.keyword}`] : [])),
    notes: e.base.flatMap((x) => (x.note ? [x.note] : [])),
  }
}

describe('reading what an Age of Sigmar rule does', () => {
  it('reads hit and wound modifiers for the target\'s own attacks', () => {
    const s = summary('__Declare:__ Pick a visible friendly **BLADE SISTERS** unit wholly within 12" of this unit to be the target.\n\n__Effect:__ Until the start of your next turn, add 1 to wound rolls for the target’s combat attacks.')
    expect(s).toMatchObject({ target: 'friendly', duration: 'nextTurn', mods: ['melee:WOUND +1'] })
  })

  it('reads Attacks, Rend and Damage on melee weapons, alone or together', () => {
    expect(summary('__Effect:__ Add 1 to the Attacks characteristic of the target’s melee weapons for the rest of the turn.').mods).toEqual(['melee:A +1'])
    expect(summary('__Effect:__ For the rest of the turn, add 1 to the Attacks, Rend and Damage characteristics of this unit’s melee weapons.').mods).toEqual([
      'melee:A +1',
      'melee:RND +1',
      'melee:D +1',
    ])
  })

  it('reads Move, save rolls, control score and ward', () => {
    expect(summary('__Effect:__ Add 3" to those units’ Move characteristic.').mods).toEqual(['unit:M +3"'])
    expect(summary('__Effect:__ Add 1 to save rolls for this unit until the start of your next turn.').mods).toEqual(['unit:SV -1'])
    expect(summary('__Effect:__ Add 10 to the target’s control score until the start of your next turn.').mods).toEqual(['unit:OC +10'])
    expect(summary('__Effect:__ Roll a dice. On a 3+, the target has **WARD** (5+) for the rest of the turn.').mods).toEqual(['unit:INVSV 5+'])
    expect(summary('__Effect:__ Add 1 to ward rolls for the target for the rest of the turn.').mods).toEqual(['unit:INVSV -1'])
  })

  it('grants weapon abilities and notes what cannot be a number', () => {
    const s = summary('__Effect:__ The target’s melee weapons have Crit (Auto-wound) until the start of your next turn.')
    expect(s.grants).toEqual(['melee:Crit (Auto-wound)'])
    expect(summary('__Effect:__ The target’s melee weapons have Charge (+1 Damage) until the start of your next turn.').grants).toEqual(['melee:Charge (+1 Damage)'])
    expect(summary('__Effect:__ The target has **STRIKE-FIRST** for the rest of the turn.').notes).toEqual(['Strike-first'])
    expect(summary('__Effect:__ Until the start of your next turn, subtract 1 from wound rolls for combat attacks that target that friendly unit.').notes).toEqual([
      '−1 to wound it (combat attacks)',
    ])
    expect(summary('__Effect:__ Roll a dice. On a 3+, ignore negative modifiers to save rolls for the target until the start of your next turn.').notes).toEqual([
      'Ignores negative save modifiers',
    ])
  })

  it('keeps a stronger result for a high chanting roll apart', () => {
    const e = readEffects(
      rule('__Effect:__ The target’s melee weapons have Crit (Auto-wound) until the start of your next turn. In addition, if the chanting roll was 7+, the target’s combat attacks score critical hits on unmodified hit rolls of 5+ until the start of your next turn.'),
    )
    expect(e.base.map((x) => x.grant?.keyword ?? x.note)).toEqual(['Crit (Auto-wound)'])
    expect(e.thresholds).toEqual([{ label: 'Chanting roll 7+', effects: [{ note: 'Crits on 5+ (combat attacks)' }] }])
  })

  it('makes a passive "if it charged" change wait for the charge', () => {
    const s = summary('__Effect:__ Add 1 to the Rend characteristic of this unit’s melee weapons if it charged in the same turn.', 'Passive')
    expect(s).toMatchObject({ target: 'self', duration: 'passive', mods: ['melee:RND +1 [charged this turn]'] })
  })

  it('knows a rule aimed at the enemy is not a buff', () => {
    expect(summary('__Declare:__ Pick an enemy unit in combat with this unit to be the target.\n\n__Effect:__ Subtract 1 from hit rolls for the target’s combat attacks for the rest of the turn.').target).toBe('enemy')
  })

  it('reads a list of named options, each with its own changes', () => {
    const e = readEffects(
      rule(
        '__Effect:__ Pick 1 of the following blessings that is not __active__. That blessing is __active__.\n\n• __Blessing of Fury:__ Add 1 to hit rolls for those units’ combat attacks.\n• __Blessing of Haste:__ Add 3" to those units’ Move characteristic.\n• __Blessing of Zeal:__ If those units charged in the same turn, they have **WARD** (5+) for the rest of the turn.',
        'Once Per Turn (Army), End of Any Turn',
      ),
    )
    expect(e.choices.map((c) => c.name)).toEqual(['Blessing of Fury', 'Blessing of Haste', 'Blessing of Zeal'])
    expect(e.choices[0]!.effects[0]!.mod).toMatchObject({ stat: 'HIT', value: '+1', target: 'melee' })
    expect(e.choices[2]!.effects[0]!.mod).toMatchObject({ stat: 'INVSV', value: '5+', when: 'charged this turn' })
    expect(e.armyState).toBe(true)
  })

  it('reads an aura for the units near the bearer', () => {
    const s = summary('__Effect:__ Add 1 to save rolls for visible friendly **BLADE SISTERS** **INFANTRY** units while they are wholly within 12" of this unit.', 'Passive')
    expect(s).toMatchObject({ target: 'aura', duration: 'manual', mods: ['unit:SV -1'] })
  })

  it('reads a ward written with spaces, cast and chant bonuses, and acting after a retreat', () => {
    expect(summary('__Effect:__ If those units charged in the same turn, they have **WARD** ( 5+ ) for the rest of the turn.').mods).toEqual(['unit:INVSV 5+ [charged this turn]'])
    expect(summary('__Effect:__ Add 1 to casting rolls and chanting rolls for the target until the start of your next turn.').notes).toEqual(['+1 to cast and chant'])
    expect(summary('__Effect:__ Those units can use **CHARGE** abilities even if they have used a **RETREAT** ability in the same turn.').notes).toEqual(['Can charge and shoot after retreating'])
  })

  it('says one change once, even when the rule says it for two cases', () => {
    expect(
      summary('__Effect:__ If this unit is in combat, add 1 to the Rend characteristic of the target’s melee weapons for the rest of the turn. If this unit is not in combat, roll a dice. On a 3+, add 1 to the Rend characteristic of the target’s melee weapons for the rest of the turn.').mods,
    ).toEqual(['melee:RND +1'])
  })

  it('makes a change that needs the unit near something wait for it', () => {
    const s = summary('__Effect:__ While this unit is wholly within 12" of a friendly Blood Cauldron, this unit’s melee weapons have Anti-charge (+1 Rend).', 'Passive')
    expect(readEffects(rule('__Effect:__ While this unit is wholly within 12" of a friendly Blood Cauldron, this unit’s melee weapons have Anti-charge (+1 Rend).', 'Passive')).base[0]!.grant).toEqual({
      keyword: 'Anti-charge (+1 Rend)',
      target: 'melee',
      when: 'within 12" of a friendly Blood Cauldron',
    })
    expect(s.target).toBe('self')
  })

  it('takes "friendly … units have" as the whole army', () => {
    expect(summary('__Effect:__ For the rest of the phase, friendly **BLADE SISTERS** **INFANTRY** units have **WARD** (5+).', 'Any Combat Phase').target).toBe('army')
  })

  it('ties an "X" to the count of another ability\'s uses', () => {
    const e = readEffects(rule("__Effect:__ Add X to the Attacks characteristic of this unit’s melee weapons, where X is the number of times you have used the ‘Blessings of Fury’ ability this battle, to a maximum of 3.", 'Passive'))
    expect(e.base[0]).toMatchObject({ mod: { stat: 'A', value: '+X', target: 'melee' }, counter: { name: 'Blessings of Fury', max: 3 } })
  })

  it('keeps a later fight\'s Strike-last and a target\'s condition apart from the unit', () => {
    const doom = readEffects(
      rule('__Effect:__ Add 1 to the Attacks characteristic of the target’s melee weapons for the rest of the turn. In addition, if the chanting roll was 10+, the target can use 2 **FIGHT** abilities this turn. After the first is used, however, the target has **STRIKE-LAST** for the rest of the turn.'),
    )
    expect(doom.base.map((e) => e.mod?.stat ?? e.note)).toEqual(['A'])
    expect(doom.thresholds[0]!.effects.map((e) => e.note)).toEqual(['Can fight twice (Strike-last after the first)'])
    expect(summary('__Effect:__ This unit’s combat attacks score critical hits on unmodified hit rolls of 4+ if the target of those attacks has **STRIKE-LAST**.', 'Passive').notes).toEqual([
      'Crits on 4+ (combat attacks) if the target has strike-last',
    ])
  })

  it('reads a protection that spreads to the units around the target', () => {
    expect(summary('__Effect:__ Subtract 1 from wound rolls for combat attacks that target friendly **BLADE SISTERS** units while they are wholly within 12" of the target of this ability instead.').notes).toEqual([
      '−1 to wound friendly units within 12" of it (combat attacks)',
    ])
  })

  it('finds a friendly target picked inside the effect', () => {
    expect(summary('__Effect:__ Pick a friendly non-**HERO** **BLADE SISTERS** unit within that anointed unit’s combat range to be the target. The target’s melee weapons have Crit (Auto-wound) for the rest of the turn.').target).toBe('friendly')
  })
})
