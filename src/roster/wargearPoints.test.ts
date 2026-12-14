import { describe, expect, it } from 'vitest'
import { buildGraph } from './resolve'
import { evaluateRoster } from './evaluate'
import { withMfmPoints } from './pricing'
import type { Catalogue, GameSystem } from '@/data/bsdata/schema'
import { COST_TYPE } from '@/data/bsdata/schema'
import type { Datasheet } from '@/data/model'
import type { Roster, Selection } from './types'

// Everything here is invented — the repo must contain no real game data.
//
// A wargear option can cost points on top of the unit ("per Big Claw: 5").
// The price list restates the unit's price for its models; that must not
// drop what the wargear costs.

const gameSystem: GameSystem = {
  id: 'gs',
  name: 'Test System',
  revision: 1,
  battleScribeVersion: '2.03',
  costTypes: [{ id: COST_TYPE.points, name: 'pts' }],
}

const catalogue: Catalogue = {
  id: 'cat',
  name: 'Test Catalogue',
  revision: 1,
  battleScribeVersion: '2.03',
  gameSystemId: 'gs',
  sharedSelectionEntries: [
    {
      id: 'e-mob',
      name: 'Mob',
      type: 'unit',
      costs: [{ name: 'pts', typeId: COST_TYPE.points, value: 100 }],
      selectionEntries: [
        { id: 'e-grunt', name: 'Grunt', type: 'model' },
        {
          id: 'e-boss',
          name: 'Boss with claw',
          type: 'model',
          selectionEntries: [
            { id: 'e-claw', name: 'Big Claw', type: 'upgrade', costs: [{ name: 'pts', typeId: COST_TYPE.points, value: 5 }] },
            { id: 'e-blade', name: 'Blade', type: 'upgrade' },
          ],
        },
      ],
    },
  ],
}

const mob = (bosses: number): Selection => ({
  id: 'mob',
  entryId: 'e-mob',
  name: 'Mob',
  type: 'unit',
  count: 1,
  selections: [
    { id: 'g', entryId: 'e-grunt', name: 'Grunt', type: 'model', count: 5 - bosses, selections: [] },
    {
      id: 'b',
      entryId: 'e-boss',
      name: 'Boss with claw',
      type: 'model',
      count: bosses,
      selections: [
        { id: 'c', entryId: 'e-claw', name: 'Big Claw', type: 'upgrade', count: 1, selections: [] },
        { id: 'k', entryId: 'e-blade', name: 'Blade', type: 'upgrade', count: 1, selections: [] },
      ],
    },
  ],
})

const roster = (selections: Selection[]): Roster =>
  ({ id: 'r', name: 'r', catalogueId: 'cat', pointsLimit: 2000, configuration: [], selections }) as unknown as Roster

const listed = (extra: Partial<Datasheet> = {}) =>
  ({ id: 'e-mob', name: 'Mob', pricing: [{ from: 1, costs: [{ models: 5, points: 150 }] }], ...extra }) as unknown as Datasheet

describe('wargear that costs points', () => {
  it('is counted per model that carries it, apart from the unit', () => {
    const result = evaluateRoster(roster([mob(2)]), buildGraph(gameSystem, catalogue))
    expect(result.unitPoints['mob']).toBe(110)
    expect(result.unitWargearPoints['mob']).toBe(10)
  })

  it('stays on top of the price list for the models', () => {
    const r = roster([mob(2)])
    const out = withMfmPoints(r, evaluateRoster(r, buildGraph(gameSystem, catalogue)), [listed()])
    expect(out.unitPoints['mob']).toBe(160)
    expect(out.points).toBe(160)
  })

  it('takes the price list’s own wargear price where it names one', () => {
    const r = roster([mob(2)])
    const sheet = listed({ wargearPoints: [{ name: 'Big Claw', points: 7 }] })
    const out = withMfmPoints(r, evaluateRoster(r, buildGraph(gameSystem, catalogue)), [sheet])
    expect(out.unitPoints['mob']).toBe(150 + 2 * 7)
  })

  it('costs nothing when no model carries it', () => {
    const r = roster([mob(0)])
    const out = withMfmPoints(r, evaluateRoster(r, buildGraph(gameSystem, catalogue)), [listed()])
    expect(out.unitPoints['mob']).toBe(150)
  })
})
