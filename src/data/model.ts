/**
 * The app's internal model (spec §4.3). Deliberately source-agnostic: nothing
 * here names a faction, and every record carries the ids needed to cross-link
 * back to the source it came from.
 */

import type { SelectionEntry, Association, Constraint } from './bsdata/schema'
import type { SourceId } from './sources'

/** A single line of a stat block. Values stay strings — they carry "6\"", "2+", "D6". */
export type UnitStats = {
  name: string
  m?: string
  t?: string
  sv?: string
  w?: string
  ld?: string
  oc?: string
  invSv?: string
}

export type WeaponKind = 'ranged' | 'melee'

export type WeaponProfile = {
  id: string
  name: string
  kind: WeaponKind
  range?: string
  a?: string
  /** BS for ranged, WS for melee. */
  skill?: string
  s?: string
  ap?: string
  d?: string
  /** Sustained Hits, Lethal Hits, Anti-Infantry 4+, … */
  keywords: string[]
  /**
   * Reached only through a shared option tree the datasheet links (Crusade
   * relics, army-wide wargear), not through one of this datasheet's own
   * options. Every datasheet in the game links those trees, so such a profile
   * is listed only when a model actually carries it.
   */
  shared?: boolean
}

export type AbilityKind =
  | 'core'
  | 'faction'
  | 'detachment'
  | 'datasheet'
  | 'wargear'
  | 'enhancement'
  | 'stratagem'
  | 'other'

export type Ability = {
  id: string
  name: string
  kind: AbilityKind
  /** May contain HTML when it came from a rules-text source. */
  text: string
  /**
   * The heading the source filed it under when that is not simply "Abilities" —
   * "Psychic Abilities", a D6 table's name. Some of those rows are called "1-2"
   * and mean nothing without it.
   */
  group?: string
  /**
   * The detachments (by name) of which the army must hold one for this unit to
   * have the ability — the data hides it otherwise. Absent: every army has it.
   */
  onlyWith?: string[]
  /**
   * The characters (by datasheet name) of which one must be attached to the unit
   * for it to have the ability — the data hides it otherwise. An empty list means
   * any attached character. Absent: attachment makes no difference.
   */
  onlyWithAttached?: string[]
  /** Age of Sigmar: when it is used, as the warscroll prints it ("Once Per Turn (Army), Your Hero Phase"). */
  timing?: string
  /** Age of Sigmar: the phase it belongs to ("Hero Phase", "Combat Phase", "Start of Turn"). */
  phase?: string
  /** Age of Sigmar: the ability's colour band — Offensive, Defensive, Movement, Special… */
  effectType?: string
  /** Age of Sigmar: the ability's own keywords (Spell, Prayer, Exalted, Summon…). */
  keywords?: string[]
  /** Age of Sigmar: a Reaction, used in answer to something declared. */
  reaction?: boolean
  /** Age of Sigmar: casting or chanting value, or a command's cost. */
  value?: number
  valueType?: string
  /** Age of Sigmar: what it costs in a list (an enhancement), from the faction page's battle profile. */
  points?: number
}

/**
 * One model entry inside a datasheet — "Boy", "Nob" — with its own count
 * limits and weapon options.
 */
export type ModelEntry = {
  id: string
  name: string
  min?: number
  max?: number
  /** Weapon option groups, kept as the raw entry so the Phase 2 editor can walk them. */
  optionGroupIds: string[]
}

export type PointsAtSize = {
  models: number
  points: number
}

/**
 * A Requisition Threshold band: "your 1st to 3rd units cost …", "your 4th+ …".
 * `from`/`to` are 1-based counts of this datasheet already in the roster.
 */
/** One wargear option's price from the price list, per copy taken. */
export type WargearPoints = { name: string; points: number }

export type PricingBand = {
  label?: string
  from: number
  to?: number
  costs: PointsAtSize[]
}

export type Datasheet = {
  /** BSData shared selection entry id — the app's primary key for a unit. */
  id: string
  name: string
  /** Battlefield role from the primary category link: Character, Battleline, … */
  role?: string
  /** Bracketed variant tag BSData appends, e.g. "Legends" — the mirror omits it. */
  variant?: string
  keywords: string[]
  factionKeywords: string[]
  type: SelectionEntry['type']
  stats: UnitStats[]
  /** Wounds threshold at which the damaged profile applies, when the data says. */
  weapons: WeaponProfile[]
  abilities: Ability[]
  models: ModelEntry[]
  transportCapacity?: string
  /** Base cost from BSData, before modifiers and Requisition Thresholds. */
  basePoints?: number
  /** Authoritative pricing bands, from the MFM mirror where it matched. */
  pricing?: PricingBand[]
  /** What the price list charges for a wargear option, each ("per Big Gun"), paid on top of the bands. */
  wargearPoints?: WargearPoints[]
  /** Units this one may lead / support, by name, where the source says so. */
  leaderTo?: string[]
  supportTo?: string[]
  /** Name of the linked library catalogue this came from, when not the faction's own file. */
  library?: string
  /** Leader/Support attachment rules as encoded by BSData. */
  associations: Association[]
  /** Kept faithfully for the Phase 2 constraint evaluator — never lossy. */
  constraints: Constraint[]
  sources: SourceId[]
  /** Age of Sigmar: the date (YYYY-MM-DD) the unit goes to Warhammer Legends (`isLegends`). */
  legendsFrom?: string
  /** Age of Sigmar: who may join this hero's regiment, as the warscroll prints it. */
  regimentOptions?: string
  /** Age of Sigmar: the warscroll's notes ("This unit cannot be reinforced."). */
  notes?: string
  /** Age of Sigmar: the rules the notes and the battle profile state, read for the list builder. */
  aos?: AosProfile
}

/** What an Age of Sigmar battle profile says about building a list (`data/aos/parse.ts`). */
export type AosProfile = {
  /** "This HERO can join an eligible regiment as a Coven Matriarch" → "Coven Matriarch". */
  joinsAs?: string
  /** "This HERO can join Trugg's regiment" → the heroes (by name) whose regiment it may join. */
  joinsRegimentOf?: string[]
  /** "This unit can only be taken in X's regiment" → X. */
  onlyInRegimentOf?: string
  /** "can only be included in a … Army of Renown": not for a plain matched-play list. */
  armyOfRenownOnly?: boolean
  /** "legal for Matched Play … General's Handbook 2025-26": the season, "2025-26". */
  season?: string
  /** "You can include 1 unit of this type for each X in your army" → X. */
  onePerUnitOf?: string
  /** "You cannot include this unit and A or B in the same army" → A, B. */
  excludes?: string[]
  /** A non-hero's own regiment keywords ("Duardin, Infantry"), matched by heroes' options. */
  profileKeywords?: string[]
  /** A hero's regiment options, read (`aos/army.ts`). Absent for non-heroes. */
  regiment?: RegimentOption[]
  unique?: boolean
  warmaster?: boolean
  /** The unit size can be doubled (not single models, not unique, not "cannot be reinforced"). */
  reinforceable?: boolean
  /** A Regiment of Renown: its members as the battle profile lists them. */
  renown?: { members: { label: string; count: string; sheetId?: string }[] }
  /** Another faction's unit, in the bundle only as a member of a Regiment of Renown. */
  renownOnly?: boolean
  /**
   * A season's alternative warscroll ("Scourge of Aqshy Melusai Ironscale"):
   * the regular warscroll's id it stands in for, its name, and the season's
   * label ("Scourge of Aqshy"). The same models; rules that name the regular
   * unit name this one too.
   */
  variantOf?: string
  baseName?: string
  variantLabel?: string
}

/** One item of a hero's regiment options: "0-1 Coven Matriarch", "Any AELF", "The Shadow Queen (required)". */
export type RegimentOption = {
  /** What it names: a keyword phrase, a unit name, or a role heroes join as. "non-" negates. */
  selector: string
  /** At most this many units by this item; absent means any number. */
  max?: number
  required?: boolean
}

export type Enhancement = {
  name: string
  points?: number
}

export type Detachment = {
  id?: string
  name: string
  /** Detachment Points cost in the 11e modular detachment system. */
  dp?: number
  /** Force Dispositions this detachment can field, e.g. Take and Hold. */
  forceDispositions: string[]
  enhancements: Enhancement[]
  /** The detachment's own rules, as BSData attaches them to the entry. Absent on catalogues parsed before Phase 5. */
  rules?: Ability[]
  /** Name of the linked library catalogue this came from, when not the faction's own file. */
  library?: string
  sources: SourceId[]
}

export type ParsedCatalogue = {
  /** BSData catalogue id. */
  id: string
  name: string
  /** MFM slug when one matched, e.g. for refreshing points. */
  slug?: string
  revision: number
  gameSystemId: string
  gameSystemRevision?: number
  datasheets: Datasheet[]
  detachments: Detachment[]
  /** Rules text shared across the catalogue, keyed by BSData rule id. */
  rules: Ability[]
  /**
   * Every enhancement in the catalogue with its rules text, by entry id (the
   * roster's `entryId` for a taken enhancement). Absent on catalogues parsed
   * before Phase 5.
   */
  enhancements?: Ability[]
  /** Constructs the parser met but does not yet model, for the Data Health screen. */
  unsupported: string[]
  /** Which game the faction is for; absent means Warhammer 40,000 (BSData). */
  game?: GameId
  /** Age of Sigmar: the export's date and the faction's rules, grouped as the source files them. */
  aos?: {
    version: string
    ruleGroups: AosRuleGroup[]
    /** What an older install lacks and an Update brings ("Regiments of Renown"). */
    missing?: string[]
    /** The core rules' commands (cost in `value`, `valueType` 'Command'), read from the core rules page. */
    commands?: Ability[]
  }
}

export type GameId = '40k' | 'aos'

/** A group of faction rules: "Battle Traits", a battle formation, a spell lore, an army of renown's part. */
export type AosRuleGroup = {
  /** What kind of group: Battle Traits, Battle Formations, Spell Lore, Prayer Lore, Heroic Traits… */
  type: string
  /** Its own name: the formation's, the lore's ("Lore of Shadows"). */
  name: string
  /** The group's own line, often who may take it ("HERO only"). */
  description?: string
  /** What taking it costs in a list (a battle formation, a lore), from the faction page's battle profile. */
  points?: number
  abilities: Ability[]
}

export type CatalogueSummary = {
  id: string
  name: string
  file: string
  slug?: string
  installedRevision?: number
  installedAt?: number
  datasheetCount?: number
}
