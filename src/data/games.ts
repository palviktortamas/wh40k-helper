/**
 * The games the app plays, and the words each uses for the same fields. An Age
 * of Sigmar warscroll is stored in a datasheet's fields (`data/aos/parse.ts`):
 * Move in `m`, Save `sv`, Control `oc`, Health `w`, Ward `invSv`; a weapon's
 * Hit / Wound / Rend in `skill` / `s` / `ap`. The screens label them here.
 */

import type { GameId, ParsedCatalogue, UnitStats } from './model'

export const gameOf = (parsed: Pick<ParsedCatalogue, 'game'> | undefined): GameId => parsed?.game ?? '40k'

export const GAME_NAMES: Record<GameId, string> = {
  '40k': 'Warhammer 40,000',
  aos: 'Age of Sigmar',
}

/** The stat line: field, short label, and the name rules use for it (`play/mods`). */
export type StatColumn = readonly [keyof Omit<UnitStats, 'name' | 'invSv'>, string, string]

export const STAT_COLUMNS: Record<GameId, readonly StatColumn[]> = {
  '40k': [
    ['m', 'M', 'M'],
    ['t', 'T', 'T'],
    ['sv', 'Sv', 'SV'],
    ['w', 'W', 'W'],
    ['ld', 'Ld', 'LD'],
    ['oc', 'OC', 'OC'],
  ],
  aos: [
    ['m', 'Move', 'M'],
    ['w', 'Health', 'W'],
    ['sv', 'Save', 'SV'],
    ['oc', 'Control', 'OC'],
  ],
}

/** The save that ignores AP: 40k's invulnerable save, AoS's ward. */
export const SPECIAL_SAVE_LABEL: Record<GameId, string> = { '40k': 'Inv', aos: 'Ward' }

/** A weapon's columns after its name. */
export const WEAPON_LABELS: Record<GameId, { range: string; a: string; skill: (kind: 'ranged' | 'melee') => string; s: string; ap: string; d: string }> = {
  '40k': { range: 'Range', a: 'A', skill: (kind) => (kind === 'ranged' ? 'BS' : 'WS'), s: 'S', ap: 'AP', d: 'D' },
  aos: { range: 'Rng', a: 'Atk', skill: () => 'Hit', s: 'Wnd', ap: 'Rnd', d: 'Dmg' },
}
