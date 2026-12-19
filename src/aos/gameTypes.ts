/**
 * An Age of Sigmar game at the table. Kept in the synced `games` table beside
 * the 40k games, told apart by `game: 'aos'`.
 */

import type { AosDuration } from './effects'

export const AOS_PHASES = ['start', 'hero', 'movement', 'shooting', 'charge', 'combat', 'end'] as const
export type AosPhase = (typeof AOS_PHASES)[number]

export const AOS_PHASE_LABELS: Record<AosPhase, string> = {
  start: 'Start of turn',
  hero: 'Hero phase',
  movement: 'Movement phase',
  shooting: 'Shooting phase',
  charge: 'Charge phase',
  combat: 'Combat phase',
  end: 'End of turn',
}

/** How the export names a phase on an ability (`Ability.phase`). */
export const AOS_PHASE_OF_ABILITY: Record<string, AosPhase> = {
  'Start of Turn': 'start',
  'Hero Phase': 'hero',
  'Movement Phase': 'movement',
  'Shooting Phase': 'shooting',
  'Charge Phase': 'charge',
  'Combat Phase': 'combat',
  'End of Turn': 'end',
}

export type Whose = 'mine' | 'theirs'

/** Where a buff's rule is written, so its effects can be read again. */
export type AosRuleRef =
  | { kind: 'warscroll'; sheetId: string; abilityId: string }
  | { kind: 'faction'; abilityId: string }
  | { kind: 'command'; abilityId: string }

/** A rule put into effect on a unit. */
export type AosBuff = {
  id: string
  ref: AosRuleRef
  /** The rule's name, and who or what it came from, for the chip. */
  rule: string
  source: string
  /** One option of a "pick 1 of the following" rule. */
  choice?: string
  /** The roll thresholds the player says were reached ("Chanting roll 7+"). */
  thresholds?: string[]
  duration: AosDuration
  round: number
  turn: Whose
}

export type AosGameUnit = {
  /** The list unit's id. */
  id: string
  sheetId: string
  name: string
  reinforced?: boolean
  /** Models still standing, out of `modelsMax`. */
  models: number
  modelsMax: number
  /** Damage points on a single-model unit (its Health is the stat line's). */
  damage: number
  charged: boolean
  /** Conditions the player says hold now ("within 12\" of a friendly Cauldron"), by rule name. */
  situations: string[]
  buffs: AosBuff[]
  /** Removed from play. */
  destroyed?: boolean
  /** Summoned during the game (a manifestation), not from the list; banishing removes it. */
  manifestation?: boolean
}

export type AosGame = {
  id: string
  game: 'aos'
  listId: string
  listName: string
  catalogueId: string
  factionName: string
  opponentName: string
  round: number
  /** Whose turn it is, and whether it is the round's first or second. */
  turn: Whose
  turnInRound: 1 | 2
  phase: AosPhase
  commandPoints: number
  units: AosGameUnit[]
  /** Options of army-wide rules that are active ("rule::option"). */
  active: string[]
  /** How many times an ability has been used this battle, by name. */
  counters: Record<string, number>
  status: 'active' | 'finished'
  createdAt: number
  updatedAt: number
  /** Short lines of what happened, newest last. */
  log: string[]
  /** Commands used in this phase, by name (each once per phase per army). */
  commandsUsed?: string[]
  /** The game as it was before each phase change, newest last, for going back. */
  history?: AosGameSnapshot[]
  /** The battleplan played (`AosBattleplan.id`). */
  battleplanId?: string
  /** The battle tactics cards the list took (`AosTacticsCard.id`), copied when the game started. */
  tacticsCards?: string[]
  /** Battle tactics completed, in order. */
  tacticsDone?: AosTacticDone[]
  victoryPoints?: { mine: number; theirs: number }
  /** The battle round in which this player seized the initiative (no battle tactics in that turn). */
  seizedRound?: number
}

/** A battle tactic completed: which card, which tier (0 Affray, 1 Strike, 2 Domination), when, for how much. */
export type AosTacticDone = { card: string; tier: number; round: number; points: number }

/** A game without its own history, as kept for going back a phase. */
export type AosGameSnapshot = Omit<AosGame, 'history'>

/** How many phase changes can be gone back over. */
export const AOS_HISTORY_DEPTH = 20

export const AOS_LAST_ROUND = 5
export const AOS_COMMAND_POINTS = 4
