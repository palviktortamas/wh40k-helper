import { describe, expect, it } from 'vitest'
import type { AosRuleGroup, Datasheet } from '@/data/model'
import {
  addRegiment,
  addToRegiment,
  changeLeader,
  eligibleFor,
  auxiliaryCandidates,
  heroCandidates,
  namesUnit,
  renownCandidates,
  auxiliarySurcharge,
  currentSeason,
  factionOptions,
  matchesSelector,
  pointsOf,
  regimentCandidates,
  validateAosList,
  type AosBook,
} from './army'
import type { AosList } from './types'

// Invented warscrolls — no game data.
let n = 0
const sheet = (name: string, o: { hero?: boolean; cost?: number; size?: number; keywords?: string[]; role?: string; aos?: Datasheet['aos'] } = {}): Datasheet =>
  ({
    id: `aos:${++n}`,
    name,
    role: o.role ?? (o.hero ? 'Hero' : 'Infantry'),
    keywords: o.keywords ?? (o.hero ? ['HERO', 'INFANTRY'] : ['INFANTRY']),
    factionKeywords: ['ORDER', 'BLADE SISTERS', 'AELF'],
    type: 'unit',
    stats: [],
    weapons: [],
    abilities: [],
    models: [],
    associations: [],
    constraints: [],
    sources: ['wahapedia'],
    ...(o.cost !== undefined ? { pricing: [{ from: 1, costs: [{ models: o.size ?? 1, points: o.cost }, ...((o.size ?? 1) > 1 ? [{ models: (o.size ?? 1) * 2, points: o.cost * 2 }] : [])] }] } : {}),
    aos: { reinforceable: (o.size ?? 1) > 1, ...(o.hero ? { regiment: [] } : {}), ...o.aos },
  }) as Datasheet

const queen = sheet('Blade Queen', { hero: true, cost: 130, aos: { regiment: [{ selector: 'Matron', max: 1 }, { selector: 'AELF' }] } })
const matron = sheet('Hag Matron', { hero: true, cost: 120, aos: { joinsAs: 'Matron', regiment: [{ selector: 'AELF' }] } })
const dancers = sheet('Dancers', { cost: 120, size: 10 })
const ogres = sheet('Hired Ogres', { cost: 150, size: 3, keywords: ['INFANTRY'], aos: { reinforceable: true } })
ogres.factionKeywords = ['ORDER', 'BLADE SISTERS']
const brute = sheet('Brute Hero', { hero: true, cost: 160, aos: { regiment: [{ selector: 'non-AELF' }] } })
brute.factionKeywords = ['ORDER', 'BLADE SISTERS']
const goddess = sheet('Goddess', { hero: true, cost: 700, keywords: ['HERO', 'UNIQUE', 'WARMASTER'], aos: { unique: true, warmaster: true, reinforceable: false, regiment: [{ selector: 'Great Serpent', required: true, max: 1 }, { selector: 'BLADE SISTERS' }] } })
const serpent = sheet('Great Serpent', { hero: true, cost: 0, role: 'Hero', aos: { onlyInRegimentOf: 'Goddess', regiment: [] } })
const shrine = sheet('Blood Shrine', { cost: 20, role: 'Faction Terrain' })
const spirit = sheet('Spirit', { role: 'Manifestation' })
const old = sheet('Old Season Hero', { hero: true, cost: 100, aos: { season: '2025-26', regiment: [{ selector: 'AELF' }] } })
const renown = sheet('Hired Band', { cost: 250, role: 'Regiment of Renown', aos: { renown: { members: [] } } })
const hiredMember = sheet('Hired Captain', { hero: true, cost: 100, aos: { renownOnly: true, regiment: [{ selector: 'AELF' }] } })

const groups: AosRuleGroup[] = [
  { type: 'Battle Traits', name: 'Battle Traits', abilities: [] },
  { type: 'Battle Formations', name: 'Swift Coven', points: 20, abilities: [] },
  { type: 'Battle Formations', name: 'Slow Coven', abilities: [] },
  { type: 'Heroic Traits', name: 'Paragons', description: 'HERO only', abilities: [{ id: 'h1', name: 'Bold', kind: 'faction', text: '' }, { id: 'h2', name: 'Brave', kind: 'faction', text: '' }] },
  { type: 'Artefacts of Power', name: 'Gifts', description: 'HERO only', abilities: [{ id: 'a1', name: 'Blade', kind: 'faction', text: '' }] },
  { type: 'Monstrous Traits', name: 'Monstrous Traits', description: 'Monstrous Traits are enhancements that can only be given to MONSTERS.', abilities: [{ id: 'm1', name: 'Scales', kind: 'faction', text: '' }] },
  { type: 'PATH TO GLORY', name: 'Mounts', abilities: [{ id: 'p1', name: 'Steed', kind: 'faction', text: '' }] },
  { type: 'Spear Band', name: 'Regiment Rules', description: 'Pick 1 of the following regiment abilities.', abilities: [{ id: 's1', name: 'Charge!', kind: 'faction', text: '' }] },
  { type: 'Boons', name: 'Boons', description: 'Can only be given to non- HERO BLADE SISTERS units.', abilities: [{ id: 'b1', name: 'Boon', kind: 'faction', text: '', points: 10 }] },
  { type: 'Spell Lore', name: 'Lore of Knives', abilities: [] },
  { type: 'Prayer Lore', name: 'Hymns', points: 15, abilities: [] },
  { type: 'Manifestation Lore', name: 'Spirits', abilities: [] },
  { type: 'Grim Host', name: 'Battle Traits', abilities: [] },
  { type: 'Grim Host', name: 'Heroic Traits', abilities: [] },
]

const ashenDancers = sheet('Ashen Dancers', { cost: 110, size: 10, aos: { reinforceable: true, season: '2026-27', variantOf: dancers.id, baseName: 'Dancers', variantLabel: 'Ashen' } })
const book: AosBook = {
  sheets: [queen, matron, dancers, ogres, brute, goddess, serpent, shrine, spirit, old, renown, hiredMember, ashenDancers],
  groups,
  now: new Date('2026-12-03'),
}

const empty = (): AosList => ({
  id: 'l',
  name: 'Test',
  game: 'aos',
  catalogueId: 'aos:AA',
  pointsLimit: 2000,
  regiments: [],
  auxiliary: [],
  enhancements: [],
  createdAt: 0,
  updatedAt: 0,
  builtWith: { version: 'v' },
})

const errors = (list: AosList) => validateAosList(list, book).filter((i) => i.severity === 'error').map((i) => i.message)

describe('regiment options', () => {
  it('match keywords, several in a row, negated ones and names', () => {
    expect(matchesSelector(dancers, 'AELF')).toBe(true)
    expect(matchesSelector(dancers, 'aelf infantry')).toBe(true)
    expect(matchesSelector(dancers, 'BLADE SISTERS AELF')).toBe(true)
    expect(matchesSelector(dancers, 'non-AELF')).toBe(false)
    expect(matchesSelector(ogres, 'non-AELF')).toBe(true)
    expect(matchesSelector(dancers, 'Dancers')).toBe(true)
    expect(matchesSelector(dancers, 'CAVALRY')).toBe(false)
  })

  it('offer a hero the units its options allow, and joining heroes by role', () => {
    let list = addRegiment(empty(), queen.id, book)
    const id = list.regiments[0]!.id
    expect(regimentCandidates(list, id, book).map((s) => s.name)).toEqual(['Dancers', 'Hag Matron'])
    list = addToRegiment(list, id, matron.id)
    // The one Matron place is taken.
    expect(regimentCandidates(list, id, book).map((s) => s.name)).toEqual(['Dancers'])
    const bruteList = addRegiment(empty(), brute.id, book)
    expect(regimentCandidates(bruteList, bruteList.regiments[0]!.id, book).map((s) => s.name)).toEqual(['Hired Ogres'])
  })

  it('know a titled name by its short form', () => {
    expect(namesUnit('Lorai, Child of the Abyss', 'Lorai')).toBe(true)
    expect(namesUnit('Lorai', 'Lorai, Child of the Abyss')).toBe(true)
    expect(namesUnit('Loraine', 'Lorai')).toBe(false)
  })

  it('bring a required companion along, and keep it there', () => {
    const list = addRegiment(empty(), goddess.id, book)
    expect(list.regiments[0]!.units.map((u) => u.sheetId)).toEqual([serpent.id])
    expect(errors({ ...list, generalId: list.regiments[0]!.hero.id })).toEqual([])
    const moved = { ...list, regiments: [{ ...list.regiments[0]!, units: [] }], auxiliary: [{ id: 'x', sheetId: serpent.id }] }
    expect(errors({ ...moved, generalId: list.regiments[0]!.hero.id })).toEqual(
      expect.arrayContaining(['Goddess must take Great Serpent in their regiment.', 'Great Serpent can only be taken in Goddess’s regiment.']),
    )
  })
})

describe('points', () => {
  it('doubles a reinforced unit and surcharges auxiliary units after the first', () => {
    expect(auxiliarySurcharge(1)).toBe(0)
    expect(auxiliarySurcharge(3)).toBe(20 + 40)
    let list = addRegiment(empty(), queen.id, book)
    list = addToRegiment(list, list.regiments[0]!.id, dancers.id)
    list.regiments[0]!.units[0]!.reinforced = true
    list = { ...list, auxiliary: [{ id: 'a', sheetId: dancers.id }, { id: 'b', sheetId: dancers.id }], terrain: { id: 't', sheetId: shrine.id } }
    const points = pointsOf(list, book)
    expect(points.units[list.regiments[0]!.units[0]!.id]).toBe(240)
    expect(points.units['b']).toBe(120 + 20)
    expect(points.total).toBe(130 + 240 + 120 + 140 + 20)
    expect(pointsOf({ ...list, regimentOfRenown: { id: 'ror', sheetId: renown.id } }, book).total).toBe(130 + 240 + 120 + 140 + 20 + 250)
  })

  it('never offers a Regiment of Renown\'s members as the faction\'s own units', () => {
    expect(heroCandidates(book).map((s) => s.name)).not.toContain('Hired Captain')
    expect(auxiliaryCandidates(book).map((s) => s.name)).not.toContain('Hired Captain')
    expect(auxiliaryCandidates(book).map((s) => s.name)).not.toContain('Hired Band')
    expect(renownCandidates(book).map((s) => s.name)).toEqual(['Hired Band'])
  })
})

describe('the army composition checks', () => {
  const legal = (): AosList => {
    let list = addRegiment(empty(), queen.id, book)
    list = addToRegiment(list, list.regiments[0]!.id, dancers.id)
    return { ...list, generalId: list.regiments[0]!.hero.id }
  }
  const noGeneral = (list: AosList): AosList => {
    const { generalId: _, ...rest } = list
    return rest
  }

  it('accepts a plain legal list', () => {
    expect(errors(legal())).toEqual([])
  })

  it('needs a regiment, at most five, and a general leading one', () => {
    expect(errors(empty())).toContain('Add at least one regiment.')
    let six = empty()
    for (let i = 0; i < 6; i++) six = addRegiment(six, matron.id, book)
    expect(errors({ ...six, generalId: six.regiments[0]!.hero.id })).toContain('At most 5 regiments.')
    expect(errors(noGeneral(legal()))).toContain('Pick a general.')
  })

  it('holds a regiment to 3 units, 4 for the general', () => {
    let list = legal()
    const r = list.regiments[0]!.id
    for (let i = 0; i < 3; i++) list = addToRegiment(list, r, dancers.id)
    expect(errors(list)).toEqual([])
    list = addToRegiment(list, r, dancers.id)
    expect(errors(list)).toContain('Blade Queen’s regiment has 5 units; it can have 4.')
    expect(errors(noGeneral(list)).join()).toContain('it can have 3')
  })

  it('rejects a unit the hero cannot take', () => {
    const list = legal()
    list.regiments[0]!.units.push({ id: 'o', sheetId: ogres.id })
    expect(errors(list)).toContain('Hired Ogres cannot join Blade Queen’s regiment.')
  })

  it('makes a warmaster the general', () => {
    const list = addRegiment(legal(), goddess.id, book)
    expect(errors(list)).toContain('Goddess is a Warmaster and must be your general.')
  })

  it('keeps unique units single and unreinforced, and checks reinforcement', () => {
    let list = addRegiment(legal(), goddess.id, book)
    list = addRegiment(list, goddess.id, book)
    list = { ...list, generalId: list.regiments[1]!.hero.id }
    expect(errors(list)).toContain('Goddess is unique: take it once.')
    const solo = legal()
    solo.regiments[0]!.hero.reinforced = true
    expect(errors(solo)).toContain('Blade Queen cannot be reinforced.')
  })

  it('keeps to the points limit and to half of it for one unit', () => {
    const withGoddess = (limit: number) => {
      const list = { ...addRegiment(legal(), goddess.id, book), pointsLimit: limit }
      return { ...list, generalId: list.regiments[1]!.hero.id }
    }
    // 130 + 120 + 700 + 0 = 950 points.
    expect(errors(withGoddess(1000))).toEqual(['Goddess costs 700 points: more than half the limit of 1000.'])
    expect(errors(withGoddess(900))).toContain('The list is 50 points over the limit of 900.')
    expect(validateAosList(withGoddess(2000), book).filter((i) => i.severity === 'info').map((i) => i.message)).toContain(
      '1050 points left: 50 or more unspent gives 1 extra command point in the first battle round.',
    )
  })

  it('refuses manifestations as units, two terrain features and out-of-season warscrolls', () => {
    const list = legal()
    list.auxiliary.push({ id: 's', sheetId: spirit.id })
    expect(errors(list)).toContain('Spirit is a manifestation: it comes from a lore, not the roster.')
    const seasonal = addRegiment(legal(), old.id, book)
    expect(errors(seasonal)).toContain(`Old Season Hero is legal only in the 2025-26 General’s Handbook (now ${currentSeason(book.now)}).`)
  })

  it('takes one enhancement per table, each on an eligible unit', () => {
    const list = legal()
    const hero = list.regiments[0]!.hero.id
    const unit = list.regiments[0]!.units[0]!.id
    expect(errors({ ...list, enhancements: [{ table: 'Heroic Traits', name: 'Bold', unitId: hero }] })).toEqual([])
    expect(errors({ ...list, enhancements: [{ table: 'Heroic Traits', name: 'Bold', unitId: unit }] })).toContain('Bold (Heroic Traits) cannot go on Dancers.')
    expect(errors({ ...list, enhancements: [{ table: 'Boons', name: 'Boon', unitId: unit }] })).toEqual([])
    expect(
      errors({ ...list, enhancements: [{ table: 'Heroic Traits', name: 'Bold', unitId: hero }, { table: 'Heroic Traits', name: 'Brave', unitId: hero }] }),
    ).toContain('Take one enhancement from Heroic Traits.')
  })
})

describe('the faction rules a list picks from', () => {
  it('sorts the groups into formations, lores and enhancement tables, leaving armies of renown out', () => {
    const options = factionOptions(groups)
    expect(options.formations.map((g) => g.name)).toEqual(['Swift Coven', 'Slow Coven'])
    expect(options.spellLores.map((g) => g.name)).toEqual(['Lore of Knives'])
    expect(options.prayerLores.map((g) => g.name)).toEqual(['Hymns'])
    expect(options.manifestationLores.map((g) => g.name)).toEqual(['Spirits'])
    expect(options.enhancementTables.map((t) => t.table)).toEqual(['Heroic Traits', 'Artefacts of Power', 'Monstrous Traits', 'Boons'])
  })

  it('knows the handbook season by the date', () => {
    expect(currentSeason(new Date('2026-12-03'))).toBe('2026-27')
    expect(currentSeason(new Date('2026-05-31'))).toBe('2025-26')
    expect(currentSeason(new Date('2026-06-01'))).toBe('2026-27')
  })
})

describe("a season's alternative warscrolls", () => {
  const regimentWith = (seasonal: boolean, sheetIds: string[]) => {
    let list: AosList = { ...addRegiment({ id: 'l', name: 'T', game: 'aos', catalogueId: 'c', pointsLimit: 2000, regiments: [], auxiliary: [], enhancements: [], createdAt: 0, updatedAt: 0, builtWith: { version: '' }, ...(seasonal ? { seasonal: true } : {}) }, queen.id, book) }
    for (const id of sheetIds) list = addToRegiment(list, list.regiments[0]!.id, id)
    return { ...list, generalId: list.regiments[0]!.hero.id }
  }

  it('offers only the regular warscrolls in a regular list, and the season\'s in a seasonal one', () => {
    const plain = regimentWith(false, [])
    expect(regimentCandidates(plain, plain.regiments[0]!.id, book).map((s) => s.name)).toContain('Dancers')
    expect(regimentCandidates(plain, plain.regiments[0]!.id, book).map((s) => s.name)).not.toContain('Ashen Dancers')
    const seasonal = regimentWith(true, [])
    const names = regimentCandidates(seasonal, seasonal.regiments[0]!.id, { ...book, seasonal: true }).map((s) => s.name)
    expect(names).toContain('Ashen Dancers')
    expect(names).not.toContain('Dancers')
    expect(auxiliaryCandidates({ ...book, seasonal: true }).map((s) => s.name)).not.toContain('Dancers')
  })

  it('lets a regiment option that names the regular unit take the season\'s', () => {
    expect(matchesSelector(ashenDancers, 'Dancers')).toBe(true)
  })

  it('holds a list to the choice made, and never mixes one unit\'s two warscrolls', () => {
    expect(errors(regimentWith(false, [ashenDancers.id]))).toContain('Ashen Dancers is an Ashen warscroll: switch the list to Ashen warscrolls to take it.')
    expect(errors(regimentWith(true, [dancers.id]))).toContain('This list uses Ashen warscrolls: take Ashen Dancers instead of Dancers.')
    expect(errors(regimentWith(true, [ashenDancers.id]))).toEqual([])
    expect(errors(regimentWith(true, [ashenDancers.id, dancers.id]))).toContain('Dancers: every unit of it must use the same warscroll, the regular one or Ashen Dancers.')
  })
})

describe('what the army\'s choices cost', () => {
  it('adds the formation, the lores and each enhancement to the total', () => {
    let list: AosList = { id: 'l', name: 'T', game: 'aos', catalogueId: 'c', pointsLimit: 2000, regiments: [], auxiliary: [], enhancements: [], createdAt: 0, updatedAt: 0, builtWith: { version: '' } }
    list = addRegiment(list, queen.id, book)
    list = addToRegiment(list, list.regiments[0]!.id, dancers.id)
    const unitId = list.regiments[0]!.units[0]!.id
    list = { ...list, formation: 'Swift Coven', prayerLore: 'Hymns', spellLore: 'Lore of Knives', enhancements: [{ table: 'Boons', name: 'Boon', unitId }] }
    const points = pointsOf(list, book)
    expect(points.extras).toEqual([
      { label: 'Swift Coven', points: 20 },
      { label: 'Hymns', points: 15 },
      { label: 'Boon', points: 10 },
    ])
    expect(points.total).toBe(130 + 120 + 20 + 15 + 10)
  })
})

describe('who an enhancement table is for', () => {
  const table = (description: string) => ({ table: 't', description, options: [] })
  it('reads a plural keyword as the unit\'s singular one', () => {
    const beast = { ...dancers, keywords: ['MONSTER'] } as Datasheet
    expect(eligibleFor(table('Can only be given to MONSTERS.'), beast)).toBe(true)
    expect(eligibleFor(table('Can only be given to MONSTERS.'), dancers)).toBe(false)
    expect(eligibleFor(table('Given to BLADE SISTERS HEROES.'), queen)).toBe(true)
  })
  it('gives a non-hero table to units and never to heroes', () => {
    const boons = table('Boons are unique enhancements that can only be given to non- HERO BLADE SISTERS units. A unit can only have 1 Boon.')
    expect(eligibleFor(boons, dancers)).toBe(true)
    expect(eligibleFor(boons, queen)).toBe(false)
  })
})

describe('units announced for Warhammer Legends', () => {
  const retiring = sheet('Fading Dancers', { cost: 100, size: 10, aos: { reinforceable: true } })
  retiring.legendsFrom = '2027-06-01'
  const withRetiring: AosBook = { ...book, sheets: [...book.sheets, retiring] }
  const regiment = (showRetiring: boolean) => {
    const list = addRegiment({ id: 'l', name: 'T', game: 'aos', catalogueId: 'c', pointsLimit: 2000, regiments: [], auxiliary: [], enhancements: [], createdAt: 0, updatedAt: 0, builtWith: { version: '' }, ...(showRetiring ? { showRetiring: true } : {}) }, queen.id, withRetiring)
    return regimentCandidates(list, list.regiments[0]!.id, withRetiring).map((s) => s.name)
  }

  it('are left out of the pickers unless the list asks for them', () => {
    expect(regiment(false)).not.toContain('Fading Dancers')
    expect(regiment(true)).toContain('Fading Dancers')
    expect(auxiliaryCandidates(withRetiring).map((s) => s.name)).not.toContain('Fading Dancers')
    expect(auxiliaryCandidates({ ...withRetiring, showRetiring: true }).map((s) => s.name)).toContain('Fading Dancers')
  })

  it('are still legal in a list', () => {
    let list: AosList = { id: 'l', name: 'T', game: 'aos', catalogueId: 'c', pointsLimit: 2000, regiments: [], auxiliary: [], enhancements: [], createdAt: 0, updatedAt: 0, builtWith: { version: '' } }
    list = addRegiment(list, queen.id, withRetiring)
    list = addToRegiment(list, list.regiments[0]!.id, retiring.id)
    expect(validateAosList({ ...list, generalId: list.regiments[0]!.hero.id }, withRetiring).filter((i) => i.severity === 'error')).toEqual([])
  })
})

describe('changing a regiment\'s leader', () => {
  const start = () => {
    let list: AosList = { id: 'l', name: 'T', game: 'aos', catalogueId: 'c', pointsLimit: 2000, regiments: [], auxiliary: [], enhancements: [], createdAt: 0, updatedAt: 0, builtWith: { version: '' } }
    list = addRegiment(list, goddess.id, book)
    list = addToRegiment(list, list.regiments[0]!.id, dancers.id)
    const hero = list.regiments[0]!.hero.id
    return { ...list, generalId: hero, enhancements: [{ table: 'Heroic Traits', name: 'Bold', unitId: hero }] }
  }

  it('keeps the units, drops the old hero\'s own companion, and keeps the general', () => {
    const before = start()
    expect(before.regiments[0]!.units.map((u) => u.sheetId)).toEqual([serpent.id, dancers.id])
    const after = changeLeader(before, before.regiments[0]!.id, queen.id, book)
    const regiment = after.regiments[0]!
    expect(regiment.id).toBe(before.regiments[0]!.id)
    expect(regiment.hero.sheetId).toBe(queen.id)
    expect(regiment.units.map((u) => u.sheetId)).toEqual([dancers.id])
    expect(after.generalId).toBe(regiment.hero.id)
    expect(after.enhancements).toEqual([])
    expect(errors(after)).toEqual([])
  })

  it('brings the new hero\'s required companion along', () => {
    let list: AosList = { id: 'l', name: 'T', game: 'aos', catalogueId: 'c', pointsLimit: 2000, regiments: [], auxiliary: [], enhancements: [], createdAt: 0, updatedAt: 0, builtWith: { version: '' } }
    list = addRegiment(list, queen.id, book)
    list = addToRegiment(list, list.regiments[0]!.id, dancers.id)
    const after = changeLeader(list, list.regiments[0]!.id, goddess.id, book)
    expect(after.regiments[0]!.units.map((u) => u.sheetId)).toEqual([serpent.id, dancers.id])
  })

  it('leaves a unit the new hero cannot take in place, for the checks to say so', () => {
    let list: AosList = { id: 'l', name: 'T', game: 'aos', catalogueId: 'c', pointsLimit: 2000, regiments: [], auxiliary: [], enhancements: [], createdAt: 0, updatedAt: 0, builtWith: { version: '' } }
    list = addRegiment(list, queen.id, book)
    list = addToRegiment(list, list.regiments[0]!.id, dancers.id)
    const after = changeLeader({ ...list, generalId: list.regiments[0]!.hero.id }, list.regiments[0]!.id, brute.id, book)
    expect(errors(after)).toContain('Dancers cannot join Brute Hero’s regiment.')
  })
})
