/**
 * Playing an Age of Sigmar game: the turn and its phases, the buffs on each
 * unit and when they end, the army's standing options (a faction's blessings),
 * and what all of it does to a unit's numbers. Pure; the screen saves.
 *
 * A buff ends by its own words (`effects.ts` reads them): "for the rest of the
 * phase" at the next phase, "for the rest of the turn" when the turn ends,
 * "until the start of your next turn" when my next turn starts; "for the rest
 * of the battle", auras and passives stay.
 */

import type { Ability, Datasheet } from '@/data/model'
import type { StatMod } from '@/play/mods'
import type { WeaponGrant } from '@/play/grants'
import { factionOptions, type AosBook } from './army'
import { CHARGED, readEffects, type AosEffect, type AosRuleEffects } from './effects'
import type { AosList, AosUnit } from './types'
import { seizes } from './tactics'
import {
  AOS_COMMAND_POINTS,
  AOS_HISTORY_DEPTH,
  AOS_PHASE_OF_ABILITY,
  AOS_PHASES,
  type AosBuff,
  type AosGame,
  type AosGameSnapshot,
  type AosGameUnit,
  type AosRuleRef,
  type Whose,
} from './gameTypes'

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`)
const sheetOf = (book: AosBook, id: string) => book.sheets.find((s) => s.id === id)

function gameUnit(unit: AosUnit, book: AosBook): AosGameUnit {
  const sheet = sheetOf(book, unit.sheetId)
  const base = sheet?.pricing?.[0]?.costs[0]?.models ?? 1
  const models = unit.reinforced ? base * 2 : base
  return { id: unit.id, sheetId: unit.sheetId, name: unit.name ?? sheet?.name ?? 'Unit', ...(unit.reinforced ? { reinforced: true } : {}), models, modelsMax: models, damage: 0, charged: false, situations: [], buffs: [] }
}

export function newAosGame(list: AosList, book: AosBook, o: { opponentName: string; factionName: string; first: Whose }): AosGame {
  const now = Date.now()
  const units = [...list.regiments.flatMap((r) => [r.hero, ...r.units]), ...list.auxiliary, ...(list.terrain ? [list.terrain] : [])]
  // A Regiment of Renown's members play as units of their own.
  const renown = list.regimentOfRenown && sheetOf(book, list.regimentOfRenown.sheetId)
  const renownUnits: AosUnit[] = (renown?.aos?.renown?.members ?? []).flatMap((m, i) =>
    m.sheetId ? [{ id: `${list.regimentOfRenown!.id}:${i}`, sheetId: m.sheetId }] : [],
  )
  return {
    id: `aosgame-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    game: 'aos',
    listId: list.id,
    listName: list.name,
    catalogueId: list.catalogueId,
    factionName: o.factionName,
    opponentName: o.opponentName,
    round: 1,
    turn: o.first,
    turnInRound: 1,
    phase: 'start',
    commandPoints: AOS_COMMAND_POINTS,
    units: [...units, ...renownUnits].map((u) => gameUnit(u, book)),
    active: [],
    counters: {},
    status: 'active',
    createdAt: now,
    updatedAt: now,
    log: [],
    ...(list.tacticsCards?.length ? { tacticsCards: [...list.tacticsCards] } : {}),
  }
}

/** Whether a buff is over now that the game has moved on to `next`. */
function lapsed(buff: AosBuff, previous: AosGame, next: AosGame): boolean {
  const phaseChanged = previous.phase !== next.phase || previous.turn !== next.turn || previous.round !== next.round
  const turnChanged = previous.turn !== next.turn || previous.round !== next.round
  if (buff.duration === 'phase') return phaseChanged
  if (buff.duration === 'turn') return turnChanged
  if (buff.duration === 'nextTurn') return turnChanged && next.turn === 'mine'
  return false
}

/** The next phase; after the end of a turn, the other player's turn or the next round. */
export function advance(game: AosGame, firstNextRound?: Whose): AosGame {
  const at = AOS_PHASES.indexOf(game.phase)
  let next: AosGame
  if (at < AOS_PHASES.length - 1) next = { ...game, phase: AOS_PHASES[at + 1]! }
  else if (game.turnInRound === 1) next = { ...game, phase: 'start', turn: game.turn === 'mine' ? 'theirs' : 'mine', turnInRound: 2 }
  else {
    // A new round: whoever won the priority roll goes first (the same player, unless told).
    const first = firstNextRound ?? (game.turn === 'mine' ? 'theirs' : 'mine')
    next = { ...game, phase: 'start', round: game.round + 1, turn: first, turnInRound: 1, commandPoints: AOS_COMMAND_POINTS }
    // Going first after going second seizes the initiative: no battle tactics that turn.
    if (first === 'mine' && seizes(game, 'mine')) next.seizedRound = next.round
  }
  const turnEnded = next.turn !== game.turn || next.round !== game.round
  const { history = [], ...before } = game
  return {
    ...next,
    units: next.units.map((u) => ({
      ...u,
      buffs: u.buffs.filter((b) => !lapsed(b, game, next)),
      ...(turnEnded ? { charged: false } : {}),
    })),
    // Each command once per phase: a new phase, a clean slate.
    commandsUsed: [],
    history: [...history, before as AosGameSnapshot].slice(-AOS_HISTORY_DEPTH),
    updatedAt: Date.now(),
  }
}

/** Back to how the game was before the last phase change; the game itself when there is none. */
export function back(game: AosGame): AosGame {
  const history = game.history ?? []
  const previous = history[history.length - 1]
  if (!previous) return game
  return { ...previous, history: history.slice(0, -1), updatedAt: Date.now() }
}

// --- manifestations ---------------------------------------------------------------

const isManifestation = (sheet: Datasheet) => /manifestation|endless spell/i.test(sheet.role ?? '')

/** A manifestation set up during the game: a unit of its own until it is banished. */
export function summon(game: AosGame, sheetId: string, book: AosBook): AosGame {
  const unit = { ...gameUnit({ id: `m-${newId()}`, sheetId }, book), manifestation: true }
  return { ...game, units: [...game.units, unit], updatedAt: Date.now() }
}

export const banish = (game: AosGame, unitId: string): AosGame => ({
  ...game,
  units: game.units.filter((u) => u.id !== unitId),
  updatedAt: Date.now(),
})

/** The manifestations a rule sets up, by the names its text gives. */
const summonsOf = (ability: Ability, book: AosBook): Datasheet[] =>
  book.sheets.filter((s) => isManifestation(s) && ability.text.includes(s.name))

// --- commands ---------------------------------------------------------------------

export type CommandOption = {
  ability: Ability
  cost: number
  source: string
  /** It belongs to this phase of this turn, or it is a reaction (any time it is called for). */
  now: boolean
  /** Already used by the army in this phase. */
  used: boolean
}

/** The core rules' commands and the army's own, with whether they fit the moment. */
export function commandOptions(game: AosGame, list: AosList, book: AosBook): CommandOption[] {
  const own = listRules(list, book, game).filter(({ ability }) => ability.valueType === 'Command')
  return [...(book.commands ?? []).map((ability) => ({ source: 'Core rules', ability })), ...own].map(({ source, ability }) => {
    const reaction = /^reaction\b/i.test(ability.timing ?? '')
    const phase = AOS_PHASE_OF_ABILITY[ability.phase ?? '']
    return {
      ability,
      cost: ability.value ?? 0,
      source,
      now: reaction || (phase === game.phase && forTurn(ability.timing, game.turn)),
      used: (game.commandsUsed ?? []).includes(ability.name),
    }
  })
}

/** Spends a command's points and marks it used for this phase. */
export const useCommand = (game: AosGame, ability: Ability): AosGame => ({
  ...game,
  commandPoints: game.commandPoints - (ability.value ?? 0),
  commandsUsed: [...(game.commandsUsed ?? []), ability.name],
  updatedAt: Date.now(),
})

/** A command's change, to put on the unit that used it (All-out Attack's +1 to hit). */
export function commandBuff(ability: Ability): BuffOption {
  const e = readEffects(ability)
  return { key: `c:${ability.id}`, label: ability.name, source: 'Command', ref: { kind: 'command', abilityId: ability.id }, ability, thresholds: e.thresholds.map((t) => t.label), duration: 'phase' }
}

/** Whether a command has a change the app can put on a unit. */
export const commandChangesNumbers = (ability: Ability): boolean => readable(readEffects(ability))

// --- what can be put on a unit ------------------------------------------------

export type BuffOption = {
  key: string
  label: string
  /** Who or what it comes from: a unit's name, a lore's. */
  source: string
  ref: AosRuleRef
  ability: Ability
  choice?: string
  /** Rolls that make it stronger, to tick when applying. */
  thresholds: string[]
  duration: AosRuleEffects['duration']
}

const readable = (e: AosRuleEffects) => e.base.length > 0 || e.thresholds.length > 0 || e.choices.some((c) => c.effects.length > 0)

/**
 * The faction rules the list carries: traits always, the chosen formation,
 * lores and enhancements. An enhancement's source names its bearer.
 */
function listRules(list: AosList, book: AosBook, game?: AosGame): { source: string; type: string; ability: Ability }[] {
  const options = factionOptions(book.groups)
  const picked = [list.formation, list.spellLore, list.prayerLore, list.manifestationLore].filter(Boolean)
  const groups = [...options.traits, ...book.groups.filter((g) => picked.includes(g.name) && g.type !== 'Battle Traits')]
  const enhancements = list.enhancements.flatMap((e) => {
    const a = options.enhancementTables.find((t) => t.table === e.table)?.options.find((o) => o.name === e.name)
    const bearer = game?.units.find((u) => u.id === e.unitId)?.name
    return a ? [{ source: bearer ? `${a.name} — ${bearer}` : e.table, type: e.table, ability: a }] : []
  })
  return [...groups.flatMap((g) => g.abilities.map((ability) => ({ source: g.name, type: g.type, ability }))), ...enhancements]
}

/** The enhancements the list gives one unit. */
export function enhancementsOf(list: AosList, book: AosBook, unitId: string): Ability[] {
  const tables = factionOptions(book.groups).enhancementTables
  return list.enhancements
    .filter((e) => e.unitId === unitId)
    .flatMap((e) => tables.find((t) => t.table === e.table)?.options.find((o) => o.name === e.name) ?? [])
}

// --- magic ---------------------------------------------------------------------------

export type MagicOption = {
  ability: Ability
  kind: 'spell' | 'prayer'
  /** The lore's or the unit's name. */
  source: string
  /** The units that can cast or chant it now. */
  casters: string[]
  /** The manifestations it sets up. */
  summons: Datasheet[]
  /** Its change on a friendly unit, when it has one the app reads. */
  buff?: BuffOption
}

const hasKeyword = (sheet: Datasheet | undefined, word: string) => (sheet?.keywords ?? []).some((k) => k.toUpperCase().startsWith(word))

function magicKind(ability: Ability, groupType?: string): 'spell' | 'prayer' | undefined {
  const words = [ability.valueType ?? '', ...(ability.keywords ?? [])].map((w) => w.toLowerCase())
  if (words.includes('prayer')) return 'prayer'
  if (words.includes('spell')) return 'spell'
  if (groupType === 'Prayer Lore') return 'prayer'
  if (groupType === 'Spell Lore' || groupType === 'Manifestation Lore') return /\bchanting roll\b/i.test(ability.text) ? 'prayer' : 'spell'
  return undefined
}

function buffOf(ability: Ability, source: string, ref: AosRuleRef): BuffOption | undefined {
  const e = readEffects(ability)
  if (e.target === 'enemy' || e.armyState || !readable(e)) return undefined
  return { key: `${ref.kind}:${ability.id}`, label: ability.name, source, ref, ability, thresholds: e.thresholds.map((t) => t.label), duration: e.duration === 'passive' ? 'turn' : e.duration }
}

/** The army's spells and prayers: its lores' (known by its wizards and priests) and its units' own. */
export function magicOptions(game: AosGame, list: AosList, book: AosBook): MagicOption[] {
  const out: MagicOption[] = []
  const alive = game.units.filter((u) => !u.destroyed)
  const named = (word: string) => alive.filter((u) => hasKeyword(sheetOf(book, u.sheetId), word)).map((u) => u.name)
  for (const { source, type, ability } of listRules(list, book, game)) {
    if (!/lore/i.test(type)) continue
    const kind = magicKind(ability, type)
    if (!kind) continue
    const ref: AosRuleRef = { kind: 'faction', abilityId: ability.id }
    const buff = buffOf(ability, source, ref)
    out.push({ ability, kind, source, casters: named(kind === 'spell' ? 'WIZARD' : 'PRIEST'), summons: summonsOf(ability, book), ...(buff ? { buff } : {}) })
  }
  for (const unit of alive) {
    const sheet = sheetOf(book, unit.sheetId)
    for (const ability of sheet?.abilities ?? []) {
      const kind = magicKind(ability)
      if (!kind || out.some((m) => m.ability.id === ability.id)) continue
      const ref: AosRuleRef = { kind: 'warscroll', sheetId: sheet!.id, abilityId: ability.id }
      const buff = buffOf(ability, unit.name, ref)
      out.push({ ability, kind, source: unit.name, casters: [unit.name], summons: summonsOf(ability, book), ...(buff ? { buff } : {}) })
    }
  }
  return out
}

/** The buffs that can be put on one unit: its own, other units' that pick a friendly target, the list's rules. */
export function buffOptions(game: AosGame, list: AosList, book: AosBook, unitId: string): BuffOption[] {
  const out: BuffOption[] = []
  const seen = new Set<string>()
  const push = (o: BuffOption) => {
    if (!seen.has(o.key)) {
      seen.add(o.key)
      out.push(o)
    }
  }
  for (const unit of game.units) {
    const sheet = sheetOf(book, unit.sheetId)
    for (const ability of sheet?.abilities ?? []) {
      const e = readEffects(ability)
      if (e.target === 'enemy' || e.duration === 'passive' || !readable(e)) continue
      if (e.target === 'self' && unit.id !== unitId) continue
      push({ key: `${sheet!.id}:${ability.id}`, label: ability.name, source: unit.name, ref: { kind: 'warscroll', sheetId: sheet!.id, abilityId: ability.id }, ability, thresholds: e.thresholds.map((t) => t.label), duration: e.duration })
    }
  }
  const rules = listRules(list, book, game)
  for (const { source, ability } of rules) {
    const e = readEffects(ability)
    if (e.target === 'enemy' || e.duration === 'passive' || e.armyState || !readable(e)) continue
    push({ key: `f:${ability.id}`, label: ability.name, source, ref: { kind: 'faction', abilityId: ability.id }, ability, thresholds: e.thresholds.map((t) => t.label), duration: e.duration })
  }
  // An army-wide option on one unit only (a hero's ability that grants "a blessing that is not active").
  for (const { source, ability } of rules) {
    const e = readEffects(ability)
    if (!e.armyState) continue
    for (const c of e.choices.filter((x) => x.effects.length > 0))
      push({ key: `f:${ability.id}:${c.name}`, label: c.name, source: `${ability.name} (${source})`, ref: { kind: 'faction', abilityId: ability.id }, ability, choice: c.name, thresholds: [], duration: 'nextTurn' })
  }
  return out
}

/** The army-wide rules whose options turn on for the whole army ("pick 1 of the following blessings…"). */
export function armyStates(list: AosList, book: AosBook): { ability: Ability; choices: string[] }[] {
  return listRules(list, book).flatMap(({ ability }) => {
    const e = readEffects(ability)
    return e.armyState ? [{ ability, choices: e.choices.map((c) => c.name) }] : []
  })
}

export function addBuff(game: AosGame, unitId: string, option: BuffOption, o: { thresholds?: string[]; duration?: AosRuleEffects['duration'] } = {}): AosGame {
  const buff: AosBuff = {
    id: newId(),
    ref: option.ref,
    rule: option.label,
    source: option.source,
    ...(option.choice ? { choice: option.choice } : {}),
    ...(o.thresholds?.length ? { thresholds: o.thresholds } : {}),
    duration: o.duration ?? option.duration,
    round: game.round,
    turn: game.turn,
  }
  return { ...game, units: game.units.map((u) => (u.id === unitId ? { ...u, buffs: [...u.buffs, buff] } : u)), updatedAt: Date.now() }
}

export const removeBuff = (game: AosGame, unitId: string, buffId: string): AosGame => ({
  ...game,
  units: game.units.map((u) => (u.id === unitId ? { ...u, buffs: u.buffs.filter((b) => b.id !== buffId) } : u)),
  updatedAt: Date.now(),
})

// --- what a unit's numbers become ---------------------------------------------------

function abilityOf(ref: AosRuleRef, book: AosBook): Ability | undefined {
  if (ref.kind === 'warscroll') return sheetOf(book, ref.sheetId)?.abilities.find((a) => a.id === ref.abilityId)
  if (ref.kind === 'command') return [...(book.commands ?? []), ...book.groups.flatMap((g) => g.abilities)].find((a) => a.id === ref.abilityId)
  return book.groups.flatMap((g) => g.abilities).find((a) => a.id === ref.abilityId)
}

export type UnitView = {
  /** Unit and weapon changes, as the stat strip and the weapons table read them. */
  mods: StatMod[]
  grants: WeaponGrant[]
  /** What is not a number: Strike-first, crits on 5+, −1 to wound it. */
  notes: string[]
  /** Conditions this unit's rules wait on that the player can switch ("within 12\" of …"). */
  situations: { rule: string; when: string }[]
}

/**
 * Everything in force on a unit: its own passive rules (the conditional ones
 * when their condition holds), the army's active options, and its buffs.
 */
export function unitView(game: AosGame, unit: AosGameUnit, book: AosBook, list?: AosList): UnitView {
  const sheet = sheetOf(book, unit.sheetId)
  const view: UnitView = { mods: [], grants: [], notes: [], situations: [] }
  const take = (effects: readonly AosEffect[], source: string) => {
    for (const e of effects) {
      if (e.mod) {
        let value = e.mod.value
        if (e.counter) {
          const used = Object.entries(game.counters).find(([name]) => name.toLowerCase() === e.counter!.name.toLowerCase())?.[1] ?? 0
          const n = Math.min(used, e.counter.max ?? Infinity)
          if (n === 0) continue
          value = `+${n}`
        }
        const when = e.mod.when
        const met = when === CHARGED ? unit.charged : when ? unit.situations.includes(e.mod.rule) : undefined
        view.mods.push({ ...e.mod, value, source, ...(met ? { met: true } : {}) })
      }
      if (e.grant) {
        // "Charge (+1 Damage)": a weapon ability that is a number once the unit has charged.
        const charge = /^Charge \(\+(\d+) (Damage|Rend|Attacks)\)$/i.exec(e.grant.keyword)
        if (charge) {
          const stat = { damage: 'D', rend: 'RND', attacks: 'A' }[charge[2]!.toLowerCase()]!
          view.mods.push({ stat, op: 'delta', value: `+${charge[1]}`, target: e.grant.target === 'unit' ? 'any' : e.grant.target, subject: 'unit', rule: source, source, when: CHARGED, ...(unit.charged ? { met: true } : {}) })
        }
        const when = e.grant.when
        view.grants.push({
          keyword: e.grant.keyword,
          kind: e.grant.target === 'unit' ? 'any' : e.grant.target,
          subject: 'unit',
          rule: source,
          source,
          ...(when ? { when, ...(unit.situations.includes(source) ? { met: true } : {}) } : {}),
        })
      }
      if (e.note && !view.notes.includes(e.note)) view.notes.push(e.note)
    }
  }
  // The unit's own passive rules.
  for (const ability of sheet?.abilities ?? []) {
    const e = readEffects(ability)
    if (e.duration !== 'passive' || e.target !== 'self') continue
    take(e.base, ability.name)
    for (const x of e.base) {
      const when = x.mod?.when ?? x.grant?.when
      if (when && when !== CHARGED && !view.situations.some((s) => s.rule === ability.name)) view.situations.push({ rule: ability.name, when })
    }
  }
  // Enhancements given to it in the list: their passive effects are its own.
  if (list) {
    const tables = factionOptions(book.groups).enhancementTables
    for (const given of list.enhancements.filter((e) => e.unitId === unit.id)) {
      const ability = tables.find((t) => t.table === given.table)?.options.find((o) => o.name === given.name)
      if (!ability) continue
      const e = readEffects(ability)
      if (e.duration === 'passive' && e.target === 'self') take(e.base, ability.name)
    }
  }
  // The army's active options.
  if (!sheet?.aos?.renownOnly) {
    for (const key of game.active) {
      const [ruleName, choice] = key.split('::')
      const ability = book.groups.flatMap((g) => g.abilities).find((a) => a.name === ruleName)
      const option = ability && readEffects(ability).choices.find((c) => c.name === choice)
      if (option) take(option.effects, `${choice}`)
    }
  }
  // Buffs.
  for (const buff of unit.buffs) {
    const ability = abilityOf(buff.ref, book)
    if (!ability) continue
    const e = readEffects(ability)
    if (buff.choice) take(e.choices.find((c) => c.name === buff.choice)?.effects ?? [], buff.rule)
    else {
      take(e.base, buff.rule)
      for (const t of e.thresholds) if (buff.thresholds?.includes(t.label)) take(t.effects, buff.rule)
    }
  }
  return view
}

// --- cues --------------------------------------------------------------------------

export type Cue = { who: string; ability: Ability }

const forTurn = (timing: string | undefined, turn: Whose) => {
  const t = (timing ?? '').toLowerCase()
  if (/\byour\b/.test(t)) return turn === 'mine'
  if (/\benemy\b|\bopponent\b/.test(t)) return turn === 'theirs'
  return true
}

/**
 * The army's rules that belong to this phase of this turn — not the always-on
 * ones, and not spells, prayers or commands, which have tabs of their own.
 */
export function phaseCues(game: AosGame, list: AosList, book: AosBook): Cue[] {
  const cues: Cue[] = []
  const seen = new Set<string>()
  const add = (who: string, ability: Ability, groupType?: string) => {
    if (/^passive\b/i.test(ability.timing ?? '')) return
    if (magicKind(ability, groupType) || ability.valueType === 'Command') return
    if (AOS_PHASE_OF_ABILITY[ability.phase ?? ''] !== game.phase) return
    if (!forTurn(ability.timing, game.turn)) return
    const key = `${who}:${ability.name}`
    if (seen.has(key)) return
    seen.add(key)
    cues.push({ who, ability })
  }
  for (const unit of game.units.filter((u) => !u.destroyed)) for (const a of sheetOf(book, unit.sheetId)?.abilities ?? []) add(unit.name, a)
  for (const { source, type, ability } of listRules(list, book)) add(source, ability, type)
  return cues
}

export const sheetFor = (book: AosBook, unit: AosGameUnit): Datasheet | undefined => sheetOf(book, unit.sheetId)
