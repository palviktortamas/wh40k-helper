/**
 * Battle tactics at the table (General's Handbook battle tactics rules): an
 * army has up to 2 battle tactics cards; each card's tactics are completed in
 * order (Affray, then Strike, then Domination), at most one per card at the end
 * of each of your turns, and none in a turn in which you seized the initiative.
 * Completing one scores its victory points.
 */

import type { AosBattlepack, AosTacticsCard } from '@/data/aos/battlepack'
import type { AosGame } from './gameTypes'
import type { AosList } from './types'

/** How many battle tactics cards a list may take. */
export const MAX_TACTICS_CARDS = 2

/** A lead this large stops the trailing player's going first from counting as seizing the initiative. */
export const SEIZE_LEAD = 11

/** The cards a game plays: those copied at its start, else the list's (a game started before cards existed). */
export const gameCardIds = (game: AosGame, list?: AosList | null): string[] => game.tacticsCards ?? list?.tacticsCards ?? []

export const cardsOf = (ids: readonly string[], pack: AosBattlepack | null): AosTacticsCard[] =>
  ids.flatMap((id) => pack?.cards.find((c) => c.id === id) ?? [])

const done = (game: AosGame) => game.tacticsDone ?? []
const points = (game: AosGame) => game.victoryPoints ?? { mine: 0, theirs: 0 }

/** How many of a card's tactics are completed: the index of the next one. */
export const tiersDone = (game: AosGame, cardId: string): number => done(game).filter((d) => d.card === cardId).length

/** Whether this turn already completed one of the card's tactics. */
const completedThisTurn = (game: AosGame, cardId: string) => {
  const last = done(game).filter((d) => d.card === cardId).at(-1)
  return last !== undefined && last.round === game.round && game.turn === 'mine'
}

export type TacticState = { can: true } | { can: false; why: string }

/** Whether the card's next tactic can be completed now, and if not, why. */
export function tacticState(game: AosGame, card: AosTacticsCard): TacticState {
  if (game.status !== 'active') return { can: false, why: 'The game is over.' }
  if (tiersDone(game, card.id) >= card.tactics.length) return { can: false, why: 'Every tactic on this card is completed.' }
  if (game.turn !== 'mine') return { can: false, why: 'Battle tactics are completed at the end of your turn.' }
  if (game.seizedRound === game.round) return { can: false, why: 'You seized the initiative this turn.' }
  if (completedThisTurn(game, card.id)) return { can: false, why: 'One tactic per card each turn.' }
  return { can: true }
}

/** Completes the card's next tactic and scores it. */
export function completeTactic(game: AosGame, card: AosTacticsCard): AosGame {
  if (!tacticState(game, card).can) return game
  const tier = tiersDone(game, card.id)
  const tactic = card.tactics[tier]!
  const vp = points(game)
  return {
    ...game,
    tacticsDone: [...done(game), { card: card.id, tier, round: game.round, points: tactic.points }],
    victoryPoints: { ...vp, mine: vp.mine + tactic.points },
    log: [...game.log, `Round ${game.round}: completed ${tactic.name} (${card.name}), +${tactic.points} VP`],
  }
}

/** Takes back the card's last completed tactic and its points. */
export function undoTactic(game: AosGame, cardId: string): AosGame {
  const list = done(game)
  const at = list.map((d) => d.card).lastIndexOf(cardId)
  if (at === -1) return game
  const vp = points(game)
  return {
    ...game,
    tacticsDone: [...list.slice(0, at), ...list.slice(at + 1)],
    victoryPoints: { ...vp, mine: Math.max(0, vp.mine - list[at]!.points) },
  }
}

/** Adds (or with a negative number, takes) victory points for one side. */
export function addPoints(game: AosGame, side: 'mine' | 'theirs', amount: number): AosGame {
  const vp = points(game)
  return { ...game, victoryPoints: { ...vp, [side]: Math.max(0, vp[side] + amount) } }
}

/**
 * Whether choosing to go first in the next round seizes the initiative: the
 * player went second this round (it is their turn as the round ends) and the
 * opponent does not lead by `SEIZE_LEAD` or more.
 */
export function seizes(game: AosGame, first: 'mine' | 'theirs'): boolean {
  if (game.turnInRound !== 2 || game.turn !== first) return false
  const vp = points(game)
  const lead = first === 'mine' ? vp.theirs - vp.mine : vp.mine - vp.theirs
  return lead < SEIZE_LEAD
}

/** Picks the battleplan, or none. */
export const setBattleplan = (game: AosGame, id: string): AosGame => {
  const next = { ...game }
  if (id) next.battleplanId = id
  else delete next.battleplanId
  return next
}
