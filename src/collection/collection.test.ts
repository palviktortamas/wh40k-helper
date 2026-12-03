import { describe, expect, it } from 'vitest'
import type { Datasheet } from '@/data/model'
import { collectionStats, foldVariantRows, hasStage, pointsForModels, rowMatches, startingModels, withCount } from './collection'
import type { CollectionEntry } from './types'

// Invented datasheets in the parsed model's shape — no game data.
const sheet = (id: string, extra: Partial<Datasheet>): Datasheet =>
  ({ id, name: id, keywords: [], factionKeywords: [], stats: [], weapons: [], abilities: [], models: [], associations: [], constraints: [], sources: [], type: 'unit', ...extra }) as Datasheet

const mob = sheet('mob', {
  role: 'Battleline',
  pricing: [{ from: 1, costs: [{ models: 10, points: 80 }, { models: 20, points: 150 }] }],
})
const hero = sheet('hero', { role: 'Character', pricing: [{ from: 1, costs: [{ models: 1, points: 60 }] }] })
const old = sheet('old', { role: 'Vehicle', basePoints: 100 })

const entry = (entryId: string, bought: number, assembled = 0, painted = 0, planned = 0): CollectionEntry => ({
  id: `cat:${entryId}`,
  catalogueId: 'cat',
  entryId,
  name: entryId,
  bought,
  assembled,
  painted,
  planned,
  updatedAt: 0,
})

describe('a collection entry', () => {
  // What is painted has been assembled, and what is assembled was bought.
  it('keeps painted within assembled within bought', () => {
    expect(withCount(entry('mob', 10, 5, 2), 'painted', 8)).toMatchObject({ bought: 10, assembled: 8, painted: 8 })
    expect(withCount(entry('mob', 10, 8, 8), 'bought', 4)).toMatchObject({ bought: 4, assembled: 4, painted: 4 })
    expect(withCount(entry('mob', 10, 8, 3), 'assembled', 15)).toMatchObject({ bought: 15, assembled: 15, painted: 3 })
    expect(withCount(entry('mob', 10), 'bought', -3)).toMatchObject({ bought: 0, assembled: 0, painted: 0 })
  })

  // Planned models are ones not bought yet, so they stand apart from the chain.
  it('counts what is planned on its own, leaving the owned models alone', () => {
    expect(withCount(entry('mob', 10, 5, 2), 'planned', 20)).toMatchObject({ planned: 20, bought: 10, assembled: 5, painted: 2 })
    expect(withCount(entry('mob', 10, 5, 2, 20), 'bought', 0)).toMatchObject({ planned: 20, bought: 0, assembled: 0, painted: 0 })
    expect(withCount(entry('mob', 0, 0, 0, 5), 'planned', -1)).toMatchObject({ planned: 0 })
  })

  it('reads a row saved before plans existed as planning nothing', () => {
    const { planned: _gone, ...old } = entry('mob', 10)
    void _gone
    expect(withCount(old as CollectionEntry, 'bought', 12).planned ?? 0).toBe(0)
    expect(collectionStats([old as CollectionEntry], new Map([[mob.id, mob]])).planned).toEqual({ models: 0, points: 0 })
  })

  it('starts at the smallest size the unit is priced at', () => {
    expect(startingModels(mob)).toBe(10)
    expect(startingModels(hero)).toBe(1)
    expect(startingModels(undefined)).toBe(1)
  })
})

describe('points of the models owned', () => {
  it('prices whole units from the list, the biggest first', () => {
    expect(pointsForModels(mob, 20)).toBe(150)
    expect(pointsForModels(mob, 30)).toBe(230)
    expect(pointsForModels(hero, 2)).toBe(120)
  })

  it('prices models short of a unit by the smallest unit’s rate', () => {
    expect(pointsForModels(mob, 5)).toBe(40)
    expect(pointsForModels(mob, 25)).toBe(190)
  })

  it('falls back to the catalogue cost per model when the list has no price', () => {
    expect(pointsForModels(old, 2)).toBe(200)
    expect(pointsForModels(undefined, 3)).toBe(0)
    expect(pointsForModels(mob, 0)).toBe(0)
  })
})

describe('collection statistics', () => {
  it('adds up models and points per stage', () => {
    const sheets = new Map([mob, hero].map((s) => [s.id, s]))
    const stats = collectionStats([entry('mob', 20, 10, 10, 10), entry('hero', 2, 2, 1)], sheets)
    expect(stats.planned).toEqual({ models: 10, points: 80 })
    expect(stats.bought).toEqual({ models: 22, points: 270 })
    expect(stats.assembled).toEqual({ models: 12, points: 200 })
    expect(stats.painted).toEqual({ models: 11, points: 140 })
  })
})

describe('the add-unit filter', () => {
  it('asks whether any of a datasheet has reached a stage', () => {
    const owned = entry('mob', 10, 4, 0)
    expect(hasStage(owned, 'any')).toBe(true)
    expect(hasStage(undefined, 'any')).toBe(true)
    expect(hasStage(owned, 'bought')).toBe(true)
    expect(hasStage(owned, 'assembled')).toBe(true)
    expect(hasStage(owned, 'painted')).toBe(false)
    expect(hasStage(undefined, 'bought')).toBe(false)
    expect(hasStage(owned, 'planned')).toBe(false)
    expect(hasStage(entry('mob', 0, 0, 0, 10), 'planned')).toBe(true)
  })

  it('drops a datasheet once the roster fields everything at that stage', () => {
    const hero2 = entry('hero', 2, 2, 1)
    expect(hasStage(hero2, 'assembled', 1, hero)).toBe(true)
    expect(hasStage(hero2, 'assembled', 2, hero)).toBe(false)
    expect(hasStage(hero2, 'painted', 1, hero)).toBe(false)
    expect(hasStage(hero2, 'any', 5, hero)).toBe(true)
  })

  it('drops it when what is left cannot make the smallest unit', () => {
    const mobs = entry('mob', 25, 25, 0)
    expect(hasStage(mobs, 'assembled', 10, mob)).toBe(true)
    expect(hasStage(mobs, 'assembled', 20, mob)).toBe(false)
  })
})

describe('the collection screen filter', () => {
  const backlog = entry('mob', 20, 12, 5, 10)
  it('shows rows with models at a stage, or planned', () => {
    expect(rowMatches(backlog, 'all')).toBe(true)
    expect(rowMatches(backlog, 'planned')).toBe(true)
    expect(rowMatches(entry('mob', 10), 'planned')).toBe(false)
    expect(rowMatches(entry('mob', 10, 0, 0), 'painted')).toBe(false)
  })

  // The hobby backlog: what is still to build, and what is built but bare.
  it('shows what is left to assemble and to paint', () => {
    expect(rowMatches(backlog, 'toAssemble')).toBe(true)
    expect(rowMatches(backlog, 'toPaint')).toBe(true)
    expect(rowMatches(entry('mob', 10, 10, 4), 'toAssemble')).toBe(false)
    expect(rowMatches(entry('mob', 10, 10, 10), 'toPaint')).toBe(false)
    expect(rowMatches(entry('mob', 0, 0, 0, 10), 'toAssemble')).toBe(false)
  })
})

describe("a season's alternative warscroll in the collection", () => {
  it('is folded into the regular warscroll\'s row', () => {
    const regular = entry('mob', 10, 5, 2)
    const variant = { ...entry('ashen-mob', 10, 10, 0, 5), id: 'c:ashen-mob' }
    const lonely = { ...entry('ashen-hero', 1, 1, 1), id: 'c:ashen-hero' }
    const out = foldVariantRows(
      [regular, variant, lonely],
      new Map([
        ['ashen-mob', { id: 'mob', name: 'Mob' }],
        ['ashen-hero', { id: 'hero', name: 'Hero' }],
      ]),
      (id) => `c:${id}`,
    )
    expect(out.remove).toEqual(['c:ashen-mob', 'c:ashen-hero'])
    expect(out.save.map((e) => [e.entryId, e.name, e.bought, e.assembled, e.painted, e.planned])).toEqual([
      ['mob', 'mob', 20, 15, 2, 5],
      ['hero', 'Hero', 1, 1, 1, 0],
    ])
    expect(out.save[1]!.id).toBe('c:hero')
  })
})
