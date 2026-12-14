import { describe, expect, it } from 'vitest'
import { buildPointsTable, parseBandHeader, type WahapediaPointsFiles } from './points'

// Invented rows in the export's shape (pipes, BOM, trailing pipe) — no game data.
const csv = (header: string, rows: string[]) => `﻿${header}|\n${rows.map((r) => `${r}|`).join('\n')}\n`

const files: WahapediaPointsFiles = {
  datasheets: csv('id|name|faction_id|source_id|legend|role', [
    '001|Grunts|AAA|1||Battleline',
    '002|Big Boss|AAA|1||Characters',
    '003|Grunts|BBB|1||Battleline',
    '004|Raiders|AAA|1||Other',
    '005|Not In The Book|AAA|1||Other',
  ]),
  costs: csv('datasheet_id|line|description|cost', [
    '001|1|YOUR 1ST TO 3RD UNITS COST|',
    '001|2|10 models|85',
    '001|3|20 models|170',
    '001|4|YOUR 4TH+ UNIT COSTS|',
    '001|5|10 models|95',
    '001|6|20 models|180',
    '002|1|YOUR UNIT COSTS|',
    '002|2|1 model|100',
    '003|1|YOUR UNIT COSTS|',
    '003|2|10 models|999',
    '004|1|YOUR UNIT COSTS|',
    '004|2|<div class="dsHeaderComp">1 Leader, 4 Raiders</div>|',
    '004|3|5 models|70',
    '004|4|<div class="dsHeaderComp">1 Leader, 5-9 Raiders</div>|',
    '004|5|6-10 models|140',
    '004|6|WARGEAR OPTIONS|',
    '004|7|per Big Gun|5',
    '005|1|YOUR UNIT COSTS|',
    '005|2|1 model|50',
  ]),
  detachments: csv('id|faction_id|name|legend|type|dp|force_disposition', [
    '901|AAA|Speed Mob||Detachment|1|Take and Hold',
    '902|AAA|Old Ways||Detachment|2|Purge the Foe',
  ]),
  enhancements: csv('faction_id|name|id|cost|detachment|detachment_id|upgrade|legend|description', [
    'AAA|Shiny Gubbinz|e1|15|Speed Mob|901|false|x|y',
    'AAA|Kustom Job|e2|10|Speed Mob|901|true|x|y',
  ]),
  lastUpdate: csv('last_update', ['2026-11-23 01:43:36']),
}

const book = { datasheets: ['Grunts', 'Big Boss', 'Raiders', 'Somebody Else'], detachments: ['Speed Mob', 'Missing Detachment'] }

describe('the price-band headers', () => {
  it('reads the copies each band covers', () => {
    expect(parseBandHeader('YOUR UNIT COSTS')).toEqual({ from: 1 })
    expect(parseBandHeader('YOUR 1ST TO 3RD UNITS COST')).toEqual({ from: 1, to: 3 })
    expect(parseBandHeader('YOUR 4TH+ UNIT COSTS')).toEqual({ from: 4 })
    expect(parseBandHeader('YOUR 1ST UNIT COSTS')).toEqual({ from: 1, to: 1 })
    expect(parseBandHeader('WARGEAR OPTIONS')).toBeUndefined()
    expect(parseBandHeader('10 models')).toBeUndefined()
  })
})

describe('a faction points table from the export', () => {
  const table = buildPointsTable(files, book)

  it('dates the table by the export', () => {
    expect(table.version).toBe('2026-11-23 01:43:36')
  })

  it('prices each datasheet in the book, band by band', () => {
    const grunts = table.units.find((u) => u.name === 'Grunts')
    expect(grunts?.pricing).toEqual([
      { label: 'Your 1st to 3rd units cost', from: 1, to: 3, costs: [{ models: 10, points: 85 }, { models: 20, points: 170 }] },
      { label: 'Your 4th+ unit costs', from: 4, costs: [{ models: 10, points: 95 }, { models: 20, points: 180 }] },
    ])
    expect(table.units.find((u) => u.name === 'Big Boss')?.pricing[0]?.costs).toEqual([{ models: 1, points: 100 }])
  })

  it('prefers the faction that holds most of the book when a name repeats', () => {
    expect(table.units.filter((u) => u.name === 'Grunts')).toHaveLength(1)
    expect(table.units.find((u) => u.name === 'Grunts')?.pricing[0]?.costs[0]?.points).toBe(85)
  })

  it('takes a size range at its top, skips headings and wargear', () => {
    expect(table.units.find((u) => u.name === 'Raiders')?.pricing).toEqual([
      { label: 'Your unit costs', from: 1, costs: [{ models: 5, points: 70 }, { models: 10, points: 140 }] },
    ])
  })

  it('reads what a wargear option costs ("per Big Gun")', () => {
    expect(table.units.find((u) => u.name === 'Raiders')?.wargearPoints).toEqual([{ name: 'Big Gun', points: 5 }])
    expect(table.units.find((u) => u.name === 'Grunts')?.wargearPoints).toBeUndefined()
  })

  it('leaves out datasheets the book does not have', () => {
    expect(table.units.map((u) => u.name).sort()).toEqual(['Big Boss', 'Grunts', 'Raiders'])
  })

  it('carries detachment points, dispositions and enhancement costs', () => {
    expect(table.detachments).toEqual([
      {
        name: 'Speed Mob',
        dp: 1,
        forceDispositions: ['Take and Hold'],
        enhancements: [
          { name: 'Shiny Gubbinz', points: 15 },
          { name: 'Kustom Job', points: 10 },
        ],
        sources: ['wahapedia'],
      },
    ])
  })
})
