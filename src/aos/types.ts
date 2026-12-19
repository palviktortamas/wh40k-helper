/**
 * An Age of Sigmar army list (matched play, Army Composition 2026-27). Kept in
 * the same synced `rosters` table as the 40k lists, told apart by `game`.
 */

export type AosUnit = {
  /** Instance id, unique in the list. */
  id: string
  /** The warscroll's datasheet id (`aos:<id>`). */
  sheetId: string
  /** Twice the models at twice the points. */
  reinforced?: boolean
  /** The owner's own name for it, when they gave one. */
  name?: string
}

export type AosRegiment = {
  id: string
  hero: AosUnit
  /** Up to 3 (4 in the general's regiment): non-heroes, and heroes that may join. */
  units: AosUnit[]
}

/** An enhancement given to a unit: which table, which one. */
export type AosEnhancement = {
  /** The table: the rule group type it comes from ("Heroic Traits", "Artefacts of Power"). */
  table: string
  /** The ability's name. */
  name: string
  unitId: string
}

export type AosList = {
  id: string
  name: string
  game: 'aos'
  /** The installed faction's catalogue id (`aos:<faction id>`). */
  catalogueId: string
  pointsLimit: number
  notes?: string
  regiments: AosRegiment[]
  /** Units outside any regiment; each after the first costs a cumulative 20 points more. */
  auxiliary: AosUnit[]
  /**
   * The list uses the season's alternative warscrolls (the owner decides when
   * building: all of them or none) wherever a unit has one.
   */
  seasonal?: boolean
  /** Offer units announced for Warhammer Legends but still legal (off by default). */
  showRetiring?: boolean
  /** At most one faction terrain feature. */
  terrain?: AosUnit
  /** At most one Regiment of Renown: a fixed bundle at a fixed price (`sheetId` is the regiment's). */
  regimentOfRenown?: AosUnit
  /** The unit id of the hero leading a regiment who is the general. */
  generalId?: string
  /** Rule group names (`AosRuleGroup.name`). */
  formation?: string
  spellLore?: string
  prayerLore?: string
  manifestationLore?: string
  enhancements: AosEnhancement[]
  /** Up to 2 battle tactics cards from the season's battlepack (`AosTacticsCard.id`). */
  tacticsCards?: string[]
  createdAt: number
  updatedAt: number
  /** The export date the list was built against. */
  builtWith: { version: string }
}

export type AosIssue = {
  severity: 'error' | 'warning' | 'info'
  message: string
  /** The unit it is about, when it is about one. */
  unitId?: string
}
