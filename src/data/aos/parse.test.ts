import { describe, expect, it } from 'vitest'
import { cutBundle, isLegends, parseAosFaction, type AosExport } from './parse'

// Invented rows in the export's shape (pipes, BOM, trailing pipe, HTML) — no game data.
const csv = (header: string, rows: string[]) => `﻿${header}|\n${rows.map((r) => `${r}|`).join('\n')}\n`

const full: AosExport = {
  factions: csv('id|name|link', ['AA|Blade Sisters|x', 'BB|Other Lot|y']),
  warscrolls: csv(
    'id|name|faction_id|source_id|legend|regiment_options|notes|description|role|virtual|no_reinforced|link|Move|Save|Control|Health|Ward|UnitSize|Cost',
    [
      '1|Dancers|AA||flavour||||Infantry|false|false|x|6"|6+|1|1|6+|10|120',
      '2|High Dancer|AA||flavour|0-1 %000011552Matron%, Any %000011508<b>DANCER</b>%|This HERO can lead.||Infantry Hero|false|false|x|6"|5+|2|5|6+|1|130',
      '3|Old Dancers|AA||flavour||This unit will move to Warhammer Legends on 1 June 2025.||Cavalry|false|false|x|14"|5+|1|3|6+|5|150',
      '4|Spirit|AA||flavour||||Manifestation|false|false|x|6"|3+|7|7|6+|1|',
      '5|Elite Few|AA||flavour||This unit cannot be reinforced.||Infantry|false|true|x|6"|5+|1|2|6+|4|80',
      '6|Ghost Copy|AA||||||Infantry|true|false|x|6"|6+|1|1|6+|5|',
      '7|Famous Band|AA||||||Regiment of Renown|false|false|x||||||||',
      '8|Someone Else|BB||flavour||||Infantry|false|false|x|5"|4+|1|1||10|100',
      '9|Queen Of Blades|AA||flavour|%000021953<b>Pet Serpent</b>% (required), 0-2 %000011552Matron%, Any %000004296BLADE SISTERS%|||Infantry Hero|false|false|x|6"|5+|2|6|4+|1|400',
      '10|Pet Serpent|AA||flavour|None|This unit can only be taken in <b>Queen Of Blades</b>’s regiment.||Monster Hero|false|false|x|12"|4+|10|15|6+|1|0',
      '11|Old Guard|AA||flavour||Legends WarscrollThis unit can only be included in a Grim Host Army of Renown.||Infantry|false|false|x|6"|5+|1|1|6+|10|100',
      '12|Seasonal Dancer|AA||flavour|Any DANCER|This HERO can join an eligible regiment as a Matron.This unit is legal for Matched Play for battles fought using the General’s Handbook 2025-26 battlepack.||Infantry Hero|false|false|x|6"|5+|2|5|6+|1|120',
      '13|Escort Riders|AA||flavour|Duardin, Cavalry|You can include 1 unit of this type for each High Dancer in your army. You cannot include this unit and Queen Of Blades or Old Guard in the same army.||Cavalry|false|false|x|12"|4+|1|3|6+|3|90',
      '14|Twin Matron|AA||flavour||This HERO can join Queen Of Blades’s or High Dancer’s regiment.||Infantry Hero|false|false|x|6"|5+|2|5|6+|1|90',
      '20|Sea Raiders|BB||flavour||||Regiment of Renown|true|false|x|||||||270',
      '21|Old Raiders|BB||flavour||This Regiment of Renown will move to Warhammer Legends on 1 June 2025.||Regiment of Renown|true|false|x|||||||200',
      '22|Not For Us|BB||flavour||||Regiment of Renown|true|false|x|||||||100',
      '23|Raid Captain|BB||flavour|Any BB|||Infantry Hero|false|false|x|6"|4+|2|5||1|100',
      '24|Stranger|BB||flavour||||Infantry|false|false|x|6"|4+|1|1||10|100',
      '26|Old Arena Band|AA|S1|flavour||This unit cannot be reinforced.||Infantry|false|true|x|6"|5+|1|2|6+|5|70',
      '27|Book Dancers|AA|S2|flavour||||Infantry|false|false|x|6"|5+|1|1|6+|10|100',
      '25|Ashen Season Dancers|AA||flavour||This unit is legal for Matched Play for battles fought using the General’s Handbook 2026-27 battlepack.||Infantry|false|false|x|6"|5+|1|1|6+|10|110',
    ],
  ),
  organisation: csv('warscroll_id|line|unit|size', [
    '20|1|<b>Raid Captain</b>|1',
    '20|2|Someone Else unit with 10 models.|1',
    '21|1|Raid Captain|1',
    '22|1|Raid Captain|1',
  ]),
  rorFactions: csv('warscroll_id|faction_id', ['20|AA', '21|AA', '22|BB']),
  abilities: csv('warscroll_id|line|name|description|legend|ability_type|is_reaction|condition|keywords|ability_phase|points_type|points', [
    '20|1|LAUNCH THE RAID|<b>Effect:</b> Go.|x|Movement|false|Deployment Phase||Start of Turn||',
    '1|1|Wild Spin|<b>Effect:</b> Add 1 to the Rend characteristic of this unit’s melee weapons if it <a href="">charged</a> in the same turn.|x|Offensive|false|Passive||Combat Phase||',
    '2|1|Rouse|<b>Declare:</b> Pick a unit.<br><br><b>Effect:</b> Roll a dice.|x|Special|false|Once Per Turn (Army), Your Hero Phase|Exalted|Hero Phase||',
    '24|1|Not Ours|<b>Effect:</b> nothing.|x|Special|false|Passive||Combat Phase||',
  ]),
  weapons: csv('warscroll_id|line|name|Rng|Atk|Hit|Wnd|Rnd|Dmg|type|abilities|has_battle_damage', [
    '1|1|Knives||3|3+|4+|-|1|MELEE||false',
    '2|1|Whip|12"|2|3+|3+|1|D3|RANGED|Anti-<span class="kwb">HERO</span> (+1 Rend), Crit (Mortal)|false',
    '2|2|Blade||5|3+|4+|1|2|MELEE|Crit (Auto-wound)|false',
  ]),
  keywords: csv('warscroll_id|keyword|is_faction_keyword|parameter', [
    '1|ORDER|true|',
    '1|BLADE SISTERS|true|',
    '1|INFANTRY|false|',
    '1|CHAMPION|false|',
    '1|MUSICIAN|false|1/5',
    '2|BLADE SISTERS|true|',
    '2|HERO|false|',
    '2|PRIEST|false|1',
    '9|UNIQUE|false|',
    '9|WARMASTER|false|',
    '9|HERO|false|',
  ]),
  factionAbilities: csv(
    'faction_id|type_id|type_name|subtype_id|subtype_name|line|name|description|legend|ability_type|is_reaction|condition|keywords|ability_phase|points_type|points',
    [
      'AA|t1|Battle Traits|s1|Battle Traits|1|GREAT FERVOUR|<b>Effect:</b> Things happen.|x|Special|false|Passive||Start of Turn||',
      'AA|t2|Prayer Lore|s2|Hymns of Blood|1|HYMN OF SPEED|<b>Effect:</b> Add 3" to the target’s Move characteristic.|x|Movement|false|Your Hero Phase|Prayer|Hero Phase|Prayer|4',
      'AA|t3|Battle Formations|s3|Swift Coven|1|QUICK FEET|<b>Effect:</b> Run.|x|Movement|false|Passive||Movement Phase||',
      'AA|t4|Artefacts of Power|s4|Gifts|1|SHINY BLADE|<b>Effect:</b> Sharp.|x|Offensive|false|Passive||Combat Phase||',
      'BB|t9|Battle Traits|s9|Battle Traits|1|NOT OURS|x|x|Special|false|Passive||Start of Turn||',
    ],
  ),
  subtypes: csv('faction_id|id|name|type_id|description|legend', [
    'AA|s2|Hymns of Blood|t2||',
    'AA|s4|Gifts|t4|<span class="kwb">HERO</span> only|',
    'BB|s9|Battle Traits|t9||',
  ]),
  sources: csv('id|name|type|edition|version|errata_date|errata_link', ['S1|Legends Warscrolls|Warscroll|4|||', 'S2|Battletome: Blade Sisters|Battletome|4|||']),
  lastUpdate: csv('last_update', ['2026-11-22 21:15:57']),
}

describe('cutting one faction out of the export', () => {
  const bundle = cutBundle(full, 'AA')
  it('keeps the faction, its warscrolls and what hangs off them', () => {
    expect(bundle.factionName).toBe('Blade Sisters')
    expect(bundle.version).toBe('2026-11-22 21:15:57')
    expect(bundle.files.warscrolls).not.toContain('Stranger')
    expect(bundle.files.abilities).not.toContain('Not Ours')
    expect(bundle.files.factionAbilities).not.toContain('NOT OURS')
    expect(bundle.files.warscrolls).toContain('Dancers')
  })
})

describe('an Age of Sigmar faction from the export', () => {
  const parsed = parseAosFaction(cutBundle(full, 'AA'))
  const sheet = (name: string) => parsed.datasheets.find((d) => d.name === name)

  it('is marked as Age of Sigmar', () => {
    expect(parsed.game).toBe('aos')
    expect(parsed.name).toBe('Blade Sisters')
    expect(parsed.aos?.version).toBe('2026-11-22 21:15:57')
  })

  it('reads the warscroll characteristics into the stat line', () => {
    expect(sheet('Dancers')?.stats).toEqual([{ name: 'Dancers', m: '6"', sv: '6+', oc: '1', w: '1', invSv: '6+' }])
  })

  it('leaves out placeholder rows and Regiments of Renown', () => {
    expect(sheet('Ghost Copy')).toBeUndefined()
    expect(sheet('Famous Band')).toBeUndefined()
  })

  it('prices a unit and its reinforced size, unless it cannot be reinforced', () => {
    expect(sheet('Dancers')?.pricing).toEqual([{ from: 1, costs: [{ models: 10, points: 120 }, { models: 20, points: 240 }] }])
    expect(sheet('High Dancer')?.pricing).toEqual([{ from: 1, costs: [{ models: 1, points: 130 }] }])
    expect(sheet('Elite Few')?.pricing).toEqual([{ from: 1, costs: [{ models: 4, points: 80 }] }])
    expect(sheet('Spirit')?.pricing).toBeUndefined()
  })

  it('maps the weapon profile onto the weapon columns, abilities as keywords', () => {
    expect(sheet('High Dancer')?.weapons).toEqual([
      { id: '2:w1', name: 'Whip', kind: 'ranged', range: '12"', a: '2', skill: '3+', s: '3+', ap: '1', d: 'D3', keywords: ['Anti-HERO (+1 Rend)', 'Crit (Mortal)'] },
      { id: '2:w2', name: 'Blade', kind: 'melee', range: 'Melee', a: '5', skill: '3+', s: '4+', ap: '1', d: '2', keywords: ['Crit (Auto-wound)'] },
    ])
  })

  it('keeps when an ability is used, and its text without markup', () => {
    const rouse = sheet('High Dancer')?.abilities[0]
    expect(rouse).toMatchObject({ name: 'Rouse', kind: 'datasheet', timing: 'Once Per Turn (Army), Your Hero Phase', phase: 'Hero Phase', effectType: 'Special', keywords: ['Exalted'] })
    expect(rouse?.text).toBe('__Declare:__ Pick a unit.\n\n__Effect:__ Roll a dice.')
  })

  it('keeps keywords, faction keywords, the role and the regiment options', () => {
    expect(sheet('Dancers')?.keywords).toEqual(['INFANTRY', 'CHAMPION', 'MUSICIAN (1/5)'])
    expect(sheet('Dancers')?.factionKeywords).toEqual(['ORDER', 'BLADE SISTERS'])
    expect(sheet('High Dancer')?.role).toBe('Hero')
    expect(sheet('Dancers')?.role).toBe('Infantry')
    expect(sheet('High Dancer')?.regimentOptions).toBe('0-1 Matron, Any DANCER')
  })

  it('knows when a unit has gone to Legends', () => {
    const old = sheet('Old Dancers')!
    expect(old.legendsFrom).toBe('2025-06-01')
    expect(isLegends(old, new Date('2026-12-03'))).toBe(true)
    expect(isLegends(old, new Date('2025-05-01'))).toBe(false)
    expect(isLegends(sheet('Dancers')!, new Date('2026-12-03'))).toBe(false)
  })

  it('files the faction rules by type and group, with spell and prayer values', () => {
    expect(parsed.aos?.ruleGroups.map((g) => [g.type, g.name, g.abilities.map((a) => a.name)])).toEqual([
      ['Battle Traits', 'Battle Traits', ['Great Fervour']],
      ['Prayer Lore', 'Hymns of Blood', ['Hymn of Speed']],
      ['Battle Formations', 'Swift Coven', ['Quick Feet']],
      ['Artefacts of Power', 'Gifts', ['Shiny Blade']],
    ])
    expect(parsed.aos?.ruleGroups[3]?.description).toBe('HERO only')
    expect(parsed.aos?.ruleGroups[1]?.abilities[0]).toMatchObject({ value: 4, valueType: 'Prayer', timing: 'Your Hero Phase' })
  })

  it('takes the whole text where the export cut one short', () => {
    const long = `<b>Effect:</b> ${'x'.repeat(1100)}`
    const cutShort = { ...full, abilities: full.abilities.replace('<b>Effect:</b> Add 1 to the Rend', long.slice(0, 1024) + ' Add 1 to the Rend') }
    const bundle = { ...cutBundle(cutShort, 'AA'), fullTexts: { '1|wild spin': '<b>Effect:</b> The whole thing.' } }
    expect(parseAosFaction(bundle).datasheets.find((d) => d.name === 'Dancers')?.abilities[0]?.text).toBe('__Effect:__ The whole thing.')
  })

  it('writes a keyword spread over several spans as one', () => {
    const spans = { ...full, abilities: full.abilities.replace('Pick a unit.', 'Pick a <span class="kwb">BLADE</span> <span class="kwb2">OF</span> <span class="kwb kwbu">FURY</span> unit.') }
    expect(parseAosFaction(cutBundle(spans, 'AA')).datasheets.find((d) => d.name === 'High Dancer')?.abilities[0]?.text).toContain('Pick a **BLADE OF FURY** unit.')
  })

  describe('the battle profile, for the list builder', () => {
    const profile = (name: string) => sheet(name)?.aos

    it('reads a hero\'s regiment options, counts and required companions', () => {
      expect(profile('High Dancer')?.regiment).toEqual([{ selector: 'Matron', max: 1 }, { selector: 'DANCER' }])
      expect(profile('Queen Of Blades')?.regiment).toEqual([
        { selector: 'Pet Serpent', required: true, max: 1 },
        { selector: 'Matron', max: 2 },
        { selector: 'BLADE SISTERS' },
      ])
      expect(profile('Pet Serpent')?.regiment).toEqual([])
    })

    it('reads who a hero joins, and where a unit must go', () => {
      expect(profile('Seasonal Dancer')?.joinsAs).toBe('Matron')
      expect(profile('Twin Matron')?.joinsRegimentOf).toEqual(['Queen Of Blades', 'High Dancer'])
      expect(profile('Pet Serpent')?.onlyInRegimentOf).toBe('Queen Of Blades')
    })

    it('reads legends, armies of renown, seasons and army limits from the notes', () => {
      expect(isLegends(sheet('Old Guard')!, new Date('2026-12-03'))).toBe(true)
      expect(profile('Old Guard')?.armyOfRenownOnly).toBe(true)
      expect(profile('Seasonal Dancer')?.season).toBe('2025-26')
      expect(profile('Escort Riders')?.onePerUnitOf).toBe('High Dancer')
      expect(profile('Escort Riders')?.excludes).toEqual(['Queen Of Blades', 'Old Guard'])
      expect(profile('Escort Riders')?.profileKeywords).toEqual(['Duardin', 'Cavalry'])
    })

    it('knows unique units, warmasters, and which units can be reinforced', () => {
      expect(profile('Queen Of Blades')).toMatchObject({ unique: true, warmaster: true, reinforceable: false })
      expect(profile('Dancers')?.reinforceable).toBe(true)
      expect(profile('Elite Few')?.reinforceable).toBe(false)
      expect(profile('High Dancer')?.reinforceable).toBe(false)
      expect(sheet('Queen Of Blades')?.pricing?.[0]?.costs).toEqual([{ models: 1, points: 400 }])
    })
  })

  describe('Regiments of Renown', () => {
    it('brings the ones this faction may take, with their members from other factions', () => {
      const bundle = cutBundle(full, 'AA')
      expect(bundle.files.warscrolls).toContain('Sea Raiders')
      expect(bundle.files.warscrolls).not.toContain('Not For Us')
      expect(bundle.files.warscrolls).toContain('Raid Captain')
      expect(bundle.files.warscrolls).toContain('Someone Else')
    })

    it('makes a regiment with its cost, abilities and members', () => {
      const raiders = sheet('Sea Raiders')!
      expect(raiders.role).toBe('Regiment of Renown')
      expect(raiders.pricing?.[0]?.costs).toEqual([{ models: 1, points: 270 }])
      expect(raiders.abilities.map((a) => a.name)).toEqual(['Launch the Raid'])
      expect(raiders.aos?.renown?.members).toEqual([
        { label: 'Raid Captain', count: '1', sheetId: sheet('Raid Captain')!.id },
        { label: 'Someone Else unit with 10 models', count: '1', sheetId: sheet('Someone Else')!.id },
      ])
      expect(isLegends(sheet('Old Raiders')!, new Date('2026-12-03'))).toBe(true)
    })

    it('marks other factions\' units as there only for a Regiment of Renown', () => {
      expect(sheet('Raid Captain')?.aos?.renownOnly).toBe(true)
      expect(sheet('Someone Else')?.aos?.renownOnly).toBe(true)
      expect(sheet('Dancers')?.aos?.renownOnly).toBeUndefined()
    })
  })

  it('ties a season\'s alternative warscroll to the regular one it replaces', () => {
    expect(sheet('Ashen Season Dancers')?.aos).toMatchObject({ variantOf: sheet('Dancers')!.id, variantLabel: 'Ashen Season', baseName: 'Dancers', season: '2026-27' })
    expect(sheet('Dancers')?.aos?.variantOf).toBeUndefined()
  })

  it('puts the faction page\'s points on formations, lores and enhancements', () => {
    const bundle = { ...cutBundle(full, 'AA'), profilePoints: { 'swift coven': 20, 'hymns of blood': 15, 'shiny blade': 10 } }
    const groups = parseAosFaction(bundle).aos!.ruleGroups
    expect(groups.find((g) => g.name === 'Swift Coven')?.points).toBe(20)
    expect(groups.find((g) => g.name === 'Hymns of Blood')?.points).toBe(15)
    expect(groups.find((g) => g.name === 'Gifts')?.abilities[0]?.points).toBe(10)
    expect(parseAosFaction(bundle).aos!.missing).toEqual(['the commands'])
    expect(parseAosFaction(cutBundle(full, 'AA')).aos!.missing).toEqual(['the points of formations, lores and enhancements', 'the commands'])
  })

  it('carries the core rules\' commands with their cost and phase', () => {
    const bundle = { ...cutBundle(full, 'AA'), coreCommands: [{ name: 'RALLY UP', timing: 'Any Hero Phase', cost: 1, html: '<b>Effect:</b> Heal.' }] }
    expect(parseAosFaction(bundle).aos!.commands).toEqual([
      { id: 'core:rally up', name: 'Rally Up', kind: 'core', text: '__Effect:__ Heal.', timing: 'Any Hero Phase', phase: 'Hero Phase', value: 1, valueType: 'Command' },
    ])
  })

  it('reads a Legends date spaced with non-breaking spaces', () => {
    const spaced = { ...full, warscrolls: full.warscrolls.replace('This unit will move to Warhammer Legends on 1 June 2025.', 'This unit will move to Warhammer Legends on 1\u00a0June\u00a02025.') }
    expect(parseAosFaction(cutBundle(spaced, 'AA')).datasheets.find((d) => d.name === 'Old Dancers')?.legendsFrom).toBe('2025-06-01')
  })

  it('knows a warscroll filed under the Legends publication is Legends, even when its notes are silent', () => {
    expect(isLegends(sheet('Old Arena Band')!, new Date('2026-12-03'))).toBe(true)
    expect(isLegends(sheet('Book Dancers')!, new Date('2026-12-03'))).toBe(false)
    expect(cutBundle(full, 'AA').files.sources).toContain('Legends Warscrolls')
    expect(cutBundle(full, 'AA').files.sources).toContain('Battletome: Blade Sisters')
  })
})

describe('points read from the warscroll pages', () => {
  const bundle = { ...cutBundle(full, 'AA'), pagePoints: { '1': 110 } }
  const parsed = parseAosFaction(bundle)
  const sheet = (name: string) => parsed.datasheets.find((d) => d.name === name)
  it('win over the export\'s cost, and the export still prices the rest', () => {
    expect(sheet('Dancers')?.pricing?.[0]?.costs).toEqual([{ models: 10, points: 110 }, { models: 20, points: 220 }])
    expect(sheet('Queen Of Blades')?.pricing?.[0]?.costs).toEqual([{ models: 1, points: 400 }])
  })
})
