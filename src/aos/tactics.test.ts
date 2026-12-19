import { describe, expect, it } from 'vitest'
import type { AosTacticsCard } from '@/data/aos/battlepack'
import type { AosGame } from './gameTypes'
import { advance } from './game'
import { addPoints, cardsOf, completeTactic, gameCardIds, seizes, tacticState, tiersDone, undoTactic } from './tactics'

// Invented cards — no game data.
const card: AosTacticsCard = {
  id: 'Card-A',
  name: 'Card A',
  label: 'Battle tactics card 1',
  abilities: [],
  tactics: [
    { tier: 'Affray', name: 'FIRST', text: 'x', points: 5 },
    { tier: 'Strike', name: 'SECOND', text: 'x', points: 5 },
    { tier: 'Domination', name: 'THIRD', text: 'x', points: 6 },
  ],
}

const game = (o: Partial<AosGame> = {}): AosGame => ({
  id: 'g',
  game: 'aos',
  listId: 'l',
  listName: 'List',
  catalogueId: 'aos:AA',
  factionName: 'F',
  opponentName: 'Op',
  round: 1,
  turn: 'mine',
  turnInRound: 1,
  phase: 'end',
  commandPoints: 4,
  units: [],
  active: [],
  counters: {},
  status: 'active',
  createdAt: 0,
  updatedAt: 0,
  log: [],
  tacticsCards: ['Card-A'],
  ...o,
})

describe('battle tactics at the table', () => {
  it('completes a card in order, one per turn, scoring its points', () => {
    const one = completeTactic(game(), card)
    expect(tiersDone(one, 'Card-A')).toBe(1)
    expect(one.victoryPoints).toEqual({ mine: 5, theirs: 0 })
    expect(tacticState(one, card)).toEqual({ can: false, why: 'One tactic per card each turn.' })
    expect(completeTactic(one, card)).toBe(one)
    const nextRound = completeTactic({ ...one, round: 2 }, card)
    expect(nextRound.tacticsDone?.map((d) => d.tier)).toEqual([0, 1])
    const third = completeTactic({ ...nextRound, round: 3 }, card)
    expect(third.victoryPoints?.mine).toBe(16)
    expect(tacticState({ ...third, round: 4 }, card)).toEqual({ can: false, why: 'Every tactic on this card is completed.' })
  })

  it('completes none in the opponent\'s turn, in a seized turn, or after the game', () => {
    expect(tacticState(game({ turn: 'theirs' }), card).can).toBe(false)
    expect(tacticState(game({ round: 2, seizedRound: 2 }), card)).toEqual({ can: false, why: 'You seized the initiative this turn.' })
    expect(tacticState(game({ round: 3, seizedRound: 2 }), card).can).toBe(true)
    expect(tacticState(game({ status: 'finished' }), card).can).toBe(false)
  })

  it('takes back the last completion and its points', () => {
    const g = completeTactic(game(), card)
    const undone = undoTactic(g, 'Card-A')
    expect(tiersDone(undone, 'Card-A')).toBe(0)
    expect(undone.victoryPoints?.mine).toBe(0)
    expect(undoTactic(undone, 'Card-A')).toBe(undone)
  })

  it('keeps both sides\' victory points, never below zero', () => {
    expect(addPoints(addPoints(game(), 'theirs', 4), 'theirs', -9).victoryPoints).toEqual({ mine: 0, theirs: 0 })
    expect(addPoints(game(), 'mine', 3).victoryPoints).toEqual({ mine: 3, theirs: 0 })
  })

  it('knows seizing the initiative: going first after going second, unless far behind', () => {
    const endOfRound = game({ turn: 'mine', turnInRound: 2 })
    expect(seizes(endOfRound, 'mine')).toBe(true)
    expect(seizes(endOfRound, 'theirs')).toBe(false)
    expect(seizes(game({ turn: 'theirs', turnInRound: 2 }), 'mine')).toBe(false)
    expect(seizes({ ...endOfRound, victoryPoints: { mine: 0, theirs: 11 } }, 'mine')).toBe(false)
    expect(seizes({ ...endOfRound, victoryPoints: { mine: 0, theirs: 10 } }, 'mine')).toBe(true)
  })

  it('marks the seized round when the round ends with this player going first', () => {
    const seized = advance(game({ turn: 'mine', turnInRound: 2, phase: 'end' }), 'mine')
    expect(seized).toMatchObject({ round: 2, turn: 'mine', seizedRound: 2 })
    expect(tacticState(seized, card).can).toBe(false)
    const notSeized = advance(game({ turn: 'theirs', turnInRound: 2, phase: 'end' }), 'mine')
    expect(notSeized.seizedRound).toBeUndefined()
  })

  it('plays the cards copied at the start, else the list\'s, and skips any the pack lost', () => {
    expect(gameCardIds(game(), { tacticsCards: ['X'] } as never)).toEqual(['Card-A'])
    const { tacticsCards: _none, ...older } = game()
    expect(gameCardIds(older, { tacticsCards: ['X'] } as never)).toEqual(['X'])
    const pack = { title: '', page: '', readAt: 0, cards: [card], battleplans: [] }
    expect(cardsOf(['Card-A', 'Gone'], pack).map((c) => c.name)).toEqual(['Card A'])
    expect(cardsOf(['Card-A'], null)).toEqual([])
  })
})
