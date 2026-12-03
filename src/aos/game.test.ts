import { describe, expect, it } from 'vitest'
import type { AosRuleGroup, Datasheet } from '@/data/model'
import type { AosList } from './types'
import { addBuff, advance, back, banish, buffOptions, commandBuff, commandOptions, enhancementsOf, magicOptions, newAosGame, summon, unitView, phaseCues, useCommand } from './game'
import type { AosBook } from './army'

// Invented warscrolls and rules — no game data.
const ability = (id: string, name: string, text: string, timing: string, phase = 'Hero Phase') => ({ id, name, kind: 'datasheet' as const, text, timing, phase })

const dancers = {
  id: 'aos:1',
  name: 'Dancers',
  role: 'Infantry',
  keywords: ['INFANTRY'],
  factionKeywords: ['BLADE SISTERS'],
  type: 'unit',
  stats: [{ name: 'Dancers', m: '6"', sv: '6+', oc: '1', w: '1', invSv: '6+' }],
  weapons: [{ id: 'w', name: 'Knives', kind: 'melee', range: 'Melee', a: '3', skill: '3+', s: '4+', ap: '-', d: '1', keywords: [] }],
  abilities: [ability('a1', 'Wild Spin', '__Effect:__ Add 1 to the Rend characteristic of this unit’s melee weapons if it charged in the same turn.', 'Passive', 'Combat Phase')],
  models: [],
  associations: [],
  constraints: [],
  sources: [],
  pricing: [{ from: 1, costs: [{ models: 10, points: 120 }] }],
  aos: { reinforceable: true },
} as unknown as Datasheet

const queen = {
  ...dancers,
  id: 'aos:2',
  name: 'Blade Queen',
  role: 'Hero',
  keywords: ['HERO', 'INFANTRY', 'PRIEST'],
  stats: [{ name: 'Blade Queen', m: '6"', sv: '5+', oc: '2', w: '5', invSv: '6+' }],
  abilities: [
    ability('a2', 'Sharpen', '__Declare:__ Pick a visible friendly **BLADE SISTERS** unit wholly within 12" of this unit to be the target.\n\n__Effect:__ Add 1 to the Rend characteristic of the target’s melee weapons for the rest of the turn.', 'Once Per Turn (Army), Your Hero Phase'),
    ability('a3', 'Spite', '__Declare:__ Pick an enemy unit in combat with this unit to be the target.\n\n__Effect:__ Subtract 1 from hit rolls for the target’s combat attacks for the rest of the turn.', 'Any Combat Phase', 'Combat Phase'),
  ],
  pricing: [{ from: 1, costs: [{ models: 1, points: 130 }] }],
  aos: { reinforceable: false, regiment: [{ selector: 'BLADE SISTERS' }] },
} as unknown as Datasheet

const groups: AosRuleGroup[] = [
  {
    type: 'Battle Traits',
    name: 'Battle Traits',
    abilities: [
      {
        id: 'g1',
        name: 'Blessings of Fury',
        kind: 'faction',
        timing: 'Once Per Turn (Army), End of Any Turn',
        phase: 'End of Turn',
        text: '__Effect:__ Pick 1 of the following blessings that is not __active__. That blessing is __active__.\n\n• __Blessing of Haste:__ Add 3" to those units’ Move characteristic.\n• __Blessing of Hatred:__ Add 1 to wound rolls for those units’ combat attacks.',
      },
    ],
  },
  {
    type: 'Prayer Lore',
    name: 'Hymns',
    abilities: [
      {
        id: 'g2',
        name: 'Hymn of Murder',
        kind: 'faction',
        timing: 'Your Hero Phase',
        phase: 'Hero Phase',
        text: '__Declare:__ Pick a friendly **BLADE SISTERS** unit wholly within 12" of them to be the target, then make a chanting roll of D6.\n\n__Effect:__ The target’s melee weapons have Crit (Auto-wound) until the start of your next turn. In addition, if the chanting roll was 7+, the target’s combat attacks score critical hits on unmodified hit rolls of 5+ until the start of your next turn.',
      },
    ],
  },
]

const book: AosBook = { sheets: [dancers, queen], groups, now: new Date('2026-12-03') }
const list: AosList = {
  id: 'l',
  name: 'Coven',
  game: 'aos',
  catalogueId: 'aos:AA',
  pointsLimit: 2000,
  regiments: [{ id: 'r', hero: { id: 'q', sheetId: queen.id }, units: [{ id: 'd', sheetId: dancers.id, reinforced: true }] }],
  auxiliary: [],
  enhancements: [],
  generalId: 'q',
  prayerLore: 'Hymns',
  createdAt: 0,
  updatedAt: 0,
  builtWith: { version: '' },
}

const start = () => newAosGame(list, book, { opponentName: 'Rival', factionName: 'Blade Sisters', first: 'mine' })
const toPhase = (game: ReturnType<typeof start>, phase: string) => {
  let g = game
  while (g.phase !== phase) g = advance(g)
  return g
}

describe('an Age of Sigmar game', () => {
  it('starts with every unit of the list at full strength, round 1, my turn, 4 command points', () => {
    const g = start()
    expect(g.units.map((u) => [u.name, u.models, u.modelsMax])).toEqual([
      ['Blade Queen', 1, 1],
      ['Dancers', 20, 20],
    ])
    expect([g.round, g.turn, g.phase, g.commandPoints]).toEqual([1, 'mine', 'start', 4])
  })

  it('goes phase by phase, then to the other player, then to the next round', () => {
    let g = toPhase(start(), 'end')
    g = advance(g)
    expect([g.round, g.turn, g.turnInRound, g.phase]).toEqual([1, 'theirs', 2, 'start'])
    g = advance(toPhase(g, 'end'))
    expect([g.round, g.turn, g.turnInRound, g.phase, g.commandPoints]).toEqual([2, 'mine', 1, 'start', 4])
  })

  it('offers the buffs a unit can be given, never one aimed at the enemy', () => {
    const options = buffOptions(start(), list, book, 'd').map((o) => o.label)
    expect(options).toEqual(['Sharpen', 'Hymn of Murder', 'Blessing of Haste', 'Blessing of Hatred'])
  })

  it('changes the numbers while a buff lasts, and ends it when its words say', () => {
    let g = toPhase(start(), 'hero')
    const sharpen = buffOptions(g, list, book, 'd').find((o) => o.label === 'Sharpen')!
    g = addBuff(g, 'd', sharpen)
    const rend = (game: typeof g) => unitView(game, game.units.find((u) => u.id === 'd')!, book).mods.filter((m) => m.stat === 'RND' && (!m.when || m.met)).map((m) => m.value)
    expect(rend(g)).toEqual(['+1'])
    g = toPhase(g, 'end')
    expect(rend(g)).toEqual(['+1'])
    g = advance(g) // their turn: "for the rest of the turn" is over
    expect(rend(g)).toEqual([])
  })

  it('keeps "until the start of your next turn" through theirs, with the threshold picked', () => {
    let g = toPhase(start(), 'hero')
    const hymn = buffOptions(g, list, book, 'd').find((o) => o.label === 'Hymn of Murder')!
    expect(hymn.thresholds).toEqual(['Chanting roll 7+'])
    g = addBuff(g, 'd', hymn, { thresholds: ['Chanting roll 7+'] })
    const view = (game: typeof g) => unitView(game, game.units.find((u) => u.id === 'd')!, book)
    expect(view(g).grants.map((x) => x.keyword)).toEqual(['Crit (Auto-wound)'])
    expect(view(g).notes).toEqual(['Crits on 5+ (combat attacks)'])
    g = advance(toPhase(g, 'end')) // their turn
    expect(view(g).grants).toHaveLength(1)
    g = advance(toPhase(g, 'end')) // my next turn starts
    expect(view(g).grants).toHaveLength(0)
  })

  it('applies a unit\'s own "if it charged" rule once it charged, until the turn ends', () => {
    let g = toPhase(start(), 'charge')
    g = { ...g, units: g.units.map((u) => (u.id === 'd' ? { ...u, charged: true } : u)) }
    const rend = unitView(g, g.units.find((u) => u.id === 'd')!, book).mods.find((m) => m.stat === 'RND')!
    expect(rend).toMatchObject({ value: '+1', met: true })
    g = advance(toPhase(g, 'end'))
    expect(g.units.find((u) => u.id === 'd')!.charged).toBe(false)
  })

  it('applies an active blessing to every unit, for the rest of the battle', () => {
    let g = start()
    g = { ...g, active: ['Blessings of Fury::Blessing of Haste'] }
    for (const unit of g.units) expect(unitView(g, unit, book).mods.find((m) => m.stat === 'M')?.value).toBe('+3"')
    g = advance(toPhase(advance(toPhase(g, 'end')), 'end'))
    expect(unitView(g, g.units[0]!, book).mods.find((m) => m.stat === 'M')?.value).toBe('+3"')
  })

  it('names the rules worth a look in each phase of my turn', () => {
    const g = toPhase(start(), 'hero')
    // The prayer is on the Magic tab, not here.
    expect(phaseCues(g, list, book).map((c) => `${c.who}: ${c.ability.name}`)).toEqual(['Blade Queen: Sharpen'])
    const combat = toPhase(g, 'combat')
    expect(phaseCues(combat, list, book).map((c) => c.ability.name)).toEqual(['Spite'])
  })

  it('turns a granted "Charge (+1 Damage)" into Damage once the unit charged', () => {
    const edge = { id: 'g9', name: 'Edge', kind: 'faction' as const, timing: 'Your Hero Phase', phase: 'Hero Phase', text: '__Declare:__ Pick a friendly unit to be the target.\n\n__Effect:__ The target’s melee weapons have Charge (+1 Damage) until the start of your next turn.' }
    const edgeBook = { ...book, groups: [...book.groups, { type: 'Spell Lore', name: 'Edges', abilities: [edge] }] }
    const edgeList = { ...list, spellLore: 'Edges' }
    let g = toPhase(newAosGame(edgeList, edgeBook, { opponentName: 'Rival', factionName: 'x', first: 'mine' }), 'hero')
    g = addBuff(g, 'd', buffOptions(g, edgeList, edgeBook, 'd').find((o) => o.label === 'Edge')!)
    const damage = (game: typeof g) => unitView(game, game.units.find((u) => u.id === 'd')!, edgeBook).mods.find((m) => m.stat === 'D')
    expect(damage(g)).toMatchObject({ value: '+1', when: 'charged this turn' })
    expect(damage(g)?.met).toBeUndefined()
    g = { ...g, units: g.units.map((u) => (u.id === 'd' ? { ...u, charged: true } : u)) }
    expect(damage(g)?.met).toBe(true)
  })

  it('gives a hero the always-on effect of the artefact it carries', () => {
    const artefact = { id: 'g8', name: 'Swift Draught', kind: 'faction' as const, timing: 'Passive', phase: 'Charge Phase', text: '__Effect:__ You can re-roll charge rolls for this unit.' }
    const artBook = { ...book, groups: [...book.groups, { type: 'Artefacts of Power', name: 'Gifts', description: 'HERO only', abilities: [artefact] }] }
    const artList = { ...list, enhancements: [{ table: 'Artefacts of Power', name: 'Swift Draught', unitId: 'q' }] }
    const g = newAosGame(artList, artBook, { opponentName: 'Rival', factionName: 'x', first: 'mine' })
    expect(unitView(g, g.units.find((u) => u.id === 'q')!, artBook, artList).notes).toEqual(['Re-roll charge rolls'])
    expect(unitView(g, g.units.find((u) => u.id === 'd')!, artBook, artList).notes).toEqual([])
  })
})

describe('at the table, beyond the buffs', () => {
  const spirit = { ...dancers, id: 'aos:9', name: 'Blade Spirit', role: 'Manifestation', abilities: [], pricing: undefined, stats: [{ name: 'Blade Spirit', m: '8"', sv: '4+', oc: '0', w: '7', invSv: '6+' }] } as unknown as Datasheet
  const summonLore = {
    type: 'Manifestation Lore',
    name: 'Spirits',
    abilities: [{ id: 'g7', name: 'Summon Blade Spirit', kind: 'faction' as const, timing: 'Your Hero Phase', phase: 'Hero Phase', valueType: 'Spell', value: 6, keywords: ['Spell', 'Summon'], text: '__Declare:__ Pick a friendly **WIZARD** to cast this spell.\n\n__Effect:__ Set up a Blade Spirit wholly within 12" of the caster.' }],
  }
  const rally = { id: 'core:rally', name: 'Rally', kind: 'core' as const, timing: 'Any Hero Phase', phase: 'Hero Phase', value: 1, valueType: 'Command', text: '__Effect:__ Heal.' }
  const allOut = { id: 'core:all', name: 'All-out Attack', kind: 'core' as const, timing: 'Reaction: You declared an ATTACK ability', value: 1, valueType: 'Command', text: '__Effect:__ Add 1 to hit rolls for attacks made as part of that **ATTACK** ability.' }
  const wizard = { ...queen, id: 'aos:3', name: 'Shadow Seer', keywords: ['HERO', 'INFANTRY', 'WIZARD (1)'] } as unknown as Datasheet
  const artefact = { id: 'g6', name: 'Bitter Brew', kind: 'faction' as const, timing: 'Your Hero Phase', phase: 'Hero Phase', text: '__Declare:__ Pick a visible friendly unit wholly within 12" of this unit to be the target.\n\n__Effect:__ Roll a dice. On a 3+, ignore negative modifiers to save rolls for the target until the start of your next turn.' }
  const fullBook: AosBook = { ...book, sheets: [dancers, queen, wizard, spirit], groups: [...book.groups, summonLore, { type: 'Artefacts of Power', name: 'Gifts', description: 'HERO only', abilities: [artefact] }], commands: [rally, allOut] }
  const fullList: AosList = {
    ...list,
    manifestationLore: 'Spirits',
    regiments: [{ ...list.regiments[0]!, units: [...list.regiments[0]!.units, { id: 'w', sheetId: wizard.id }] }],
    enhancements: [{ table: 'Artefacts of Power', name: 'Bitter Brew', unitId: 'q' }],
  }
  const begin = () => newAosGame(fullList, fullBook, { opponentName: 'Rival', factionName: 'x', first: 'mine' })

  it('goes back a phase to how the game was', () => {
    let g = advance(begin()) // hero phase
    g = { ...g, commandPoints: 2 }
    g = advance(g) // movement
    expect(g.phase).toBe('movement')
    g = back(g)
    expect([g.phase, g.commandPoints]).toEqual(['hero', 2])
    g = back(g)
    expect(g.phase).toBe('start')
    expect(back(g)).toBe(g) // nothing further back
  })

  it('spends command points on a command, once per phase', () => {
    let g = advance(begin())
    const options = commandOptions(g, fullList, fullBook)
    expect(options.map((o) => [o.ability.name, o.cost, o.now])).toEqual([
      ['Rally', 1, true],
      ['All-out Attack', 1, true],
    ])
    g = useCommand(g, options[0]!.ability)
    expect(g.commandPoints).toBe(3)
    expect(commandOptions(g, fullList, fullBook)[0]!.used).toBe(true)
    g = advance(g)
    expect(commandOptions(g, fullList, fullBook)[0]!.used).toBe(false)
  })

  it('puts a command\'s change on a unit', () => {
    const g = advance(begin())
    const option = commandBuff(commandOptions(g, fullList, fullBook)[1]!.ability)
    const after = addBuff(g, 'd', option)
    expect(unitView(after, after.units.find((u) => u.id === 'd')!, fullBook).mods.filter((m) => !m.when || m.met).map((m) => `${m.stat} ${m.value}`)).toEqual(['HIT +1'])
  })

  it('lists spells and prayers with who can cast them, and what a spell summons', () => {
    const magic = magicOptions(begin(), fullList, fullBook)
    expect(magic.map((m) => [m.ability.name, m.kind, m.casters, m.summons.map((s) => s.name)])).toEqual([
      ['Hymn of Murder', 'prayer', ['Blade Queen'], []],
      ['Summon Blade Spirit', 'spell', ['Shadow Seer'], ['Blade Spirit']],
    ])
    expect(magic[0]!.buff?.label).toBe('Hymn of Murder')
  })

  it('summons a manifestation as a unit, and banishes it', () => {
    let g = summon(begin(), spirit.id, fullBook)
    const m = g.units.find((u) => u.sheetId === spirit.id)!
    expect(m).toMatchObject({ name: 'Blade Spirit', manifestation: true, models: 1 })
    g = banish(g, m.id)
    expect(g.units.some((u) => u.sheetId === spirit.id)).toBe(false)
  })

  it('names an enhancement by the unit that carries it, and offers it as a buff', () => {
    const g = begin()
    expect(enhancementsOf(fullList, fullBook, 'q').map((a) => a.name)).toEqual(['Bitter Brew'])
    const option = buffOptions(g, fullList, fullBook, 'd').find((o) => o.label === 'Bitter Brew')
    expect(option?.source).toBe('Bitter Brew — Blade Queen')
  })
})
