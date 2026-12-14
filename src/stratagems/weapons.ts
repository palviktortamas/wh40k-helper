/**
 * Stratagems that would change a unit's weapons, for the reminder under its
 * weapons table. A stratagem only changes the numbers once it is used on the
 * unit (`GameUnit.inEffect`); before that, the table does not say it is there,
 * and a +1 Attacks one is easy to forget in the middle of a fight.
 */

import { weaponGrants, type GrantingRule } from '@/play/grants'
import { statMods, type StatMod } from '@/play/mods'
import { forUnit } from './select'
import type { Stratagem } from './types'

export type WeaponStratagem = {
  stratagem: Stratagem
  /** What it does to these weapons, ready to label: stat changes and granted abilities. */
  mods: StatMod[]
  abilities: string[]
}

const forKind = (target: string, kind: 'ranged' | 'melee') => target === kind || target === 'any'

/**
 * The stratagems among `list` (already cut to the army's detachments) that may
 * target a unit with these keywords and change its `kind` weapons.
 */
export function weaponStratagems(
  list: readonly Stratagem[],
  keywords: readonly string[],
  kind: 'ranged' | 'melee',
): WeaponStratagem[] {
  const out: WeaponStratagem[] = []
  for (const stratagem of forUnit(list, keywords)) {
    const rule: GrantingRule = { name: stratagem.name, text: stratagem.effect, source: 'Stratagem' }
    // Only what lands on the weapons: a save or a move is not a weapon's business.
    const mods = statMods([rule]).filter(
      (m) => forKind(m.target, kind) && m.target !== 'unit' && !(m.stat === 'R' && kind === 'melee'),
    )
    const abilities = weaponGrants([rule])
      .filter((g) => forKind(g.kind, kind))
      .map((g) => g.keyword)
    if (mods.length > 0 || abilities.length > 0) out.push({ stratagem, mods, abilities: [...new Set(abilities)] })
  }
  return out
}
