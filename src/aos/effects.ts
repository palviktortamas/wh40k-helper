/**
 * What an Age of Sigmar rule does to a unit, read from its own words.
 *
 * The 4th-edition wording is regular: "Add 1 to wound rolls for the target's
 * combat attacks", "Add 1 to the Rend characteristic of this unit's melee
 * weapons", "the target has WARD (5+)", "melee weapons have Crit (Auto-wound)",
 * "until the start of your next turn". This reads that grammar into the same
 * `StatMod`s the 40k table shows (so the stat strip and the weapons table
 * change), weapon abilities to grant, and notes for what is not a number
 * (Strike-first, crits on 5+). Anything it cannot read is still a buff the
 * player can put on a unit — it shows by name — it just changes no number.
 *
 * Stats: M, SV (a save roll modifier is a better/worse SV), OC, INVSV (ward),
 * and on weapons A, HIT, WOUND, RND (rend), D.
 */

import type { Ability } from '@/data/model'
import type { ModTarget, StatMod } from '@/play/mods'

export type AosEffect = {
  mod?: StatMod
  grant?: { keyword: string; target: ModTarget; when?: string }
  note?: string
  /**
   * "Add X … where X is the number of times you have used the 'Blessings of
   * Khaine' ability this battle, to a maximum of 3": the value follows that
   * count, which the game keeps (`counter` is the ability's name).
   */
  counter?: { name: string; max?: number }
}

/** Who a rule is for. */
export type AosTarget =
  | 'self' // "this unit"
  | 'friendly' // a friendly unit picked as the target
  | 'aura' // friendly units near the bearer, while they are
  | 'army' // "those units": every friendly unit of the faction
  | 'enemy' // not a buff

/** How long it lasts once used. */
export type AosDuration = 'phase' | 'turn' | 'nextTurn' | 'battle' | 'passive' | 'manual'

export type AosRuleEffects = {
  target: AosTarget
  duration: AosDuration
  base: AosEffect[]
  /** "If the chanting roll was 7+": more when the roll reached it. */
  thresholds: { label: string; effects: AosEffect[] }[]
  /** "Pick 1 of the following": each option on its own. */
  choices: { name: string; effects: AosEffect[] }[]
  /** The options become "active" for the army (a set of blessings), not used once. */
  armyState: boolean
}

export const CHARGED = 'charged this turn'

const plainOf = (text: string) =>
  text
    .replace(/\*\*|__/g, '')
    .replace(/[‘’]/g, "'")
    .replace(/ /g, ' ')

const MINUS = '−'

function mod(stat: string, value: string, target: ModTarget, rule: string, when?: string, counter?: AosEffect['counter']): AosEffect {
  return {
    mod: {
      stat,
      op: stat === 'INVSV' && value.endsWith('+') ? 'set' : 'delta',
      value,
      target,
      subject: 'unit',
      rule,
      source: '',
      ...(when ? { when } : {}),
    },
    ...(counter ? { counter } : {}),
  }
}

const attackTarget = (s: string): ModTarget => (/\bcombat attacks?\b|\bmelee\b/.test(s) ? 'melee' : /\bshooting attacks?\b|\branged\b/.test(s) ? 'ranged' : 'any')

/** The same change said twice ("if in combat… if not, on a 3+…") is one change. */
function once(effects: AosEffect[]): AosEffect[] {
  const seen = new Set<string>()
  return effects.filter((e) => {
    const key = JSON.stringify([e.mod?.stat, e.mod?.value, e.mod?.target, e.mod?.when, e.grant?.keyword, e.note])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** Everything one sentence says, in order. */
function sentenceEffects(sentence: string, rule: string): AosEffect[] {
  const original = sentence
  const s = sentence.toLowerCase()
  // A condition the player can see: a charge this turn, or standing near something.
  const near = /\bwhile (?:this unit is |they are |it is )?(?:wholly )?within (\d+)" of ([^,.;]+)/.exec(s)
  const when = /\bcharged (?:in the same turn|this turn)\b/.test(s)
    ? CHARGED
    : near && !/\bfriendly\b[^.;]*\bunits?\b[^.;]*\bwhile\b/.test(s)
      ? `within ${near[1]}" of ${original.slice(near.index + near[0].length - near[2]!.length, near.index + near[0].length).trim()}`
      : undefined
  const out: AosEffect[] = []

  // Hit and wound rolls: someone else's attacks on this unit, or this unit's own.
  for (const m of s.matchAll(/\b(add|subtract) (\d+) (?:to|from) ((?:hit|wound) rolls(?: and (?:hit|wound) rolls)?)\b([^.;]*)/g)) {
    const sign = m[1] === 'add' ? '+' : '-'
    const rest = m[4]!
    const rolls = m[3]!
    const which = [...(rolls.includes('hit') ? ['hit'] : []), ...(rolls.includes('wound') ? ['wound'] : [])]
    if (/\battacks? (?:made )?(?:against|that target)\b/.test(rest)) {
      const scope = /\bcombat attacks\b/.test(rest) ? ' (combat attacks)' : /\bshooting attacks\b/.test(rest) ? ' (shooting attacks)' : ''
      // "…that target friendly units while they are wholly within 12\" of the target": an aura around it.
      const around = /\bunits while they are (?:wholly )?within (\d+)" of\b/.exec(rest)
      const whom = around ? `friendly units within ${around[1]}" of it` : 'it'
      for (const w of which) out.push({ note: `${sign === '-' ? MINUS : '+'}${m[2]} to ${w} ${whom}${scope}` })
    } else {
      for (const w of which) out.push(mod(w === 'hit' ? 'HIT' : 'WOUND', `${sign}${m[2]}`, attackTarget(rest), rule, when))
    }
  }

  // Weapon characteristics: "Add 1 to the Attacks, Rend and Damage characteristics of … melee weapons".
  for (const m of s.matchAll(/\b(add|subtract) (\d+|x) (?:to|from) the ((?:attacks|rend|damage)(?:(?:,| and|, and) (?:attacks|rend|damage))*) characteristics? of ([^.;]*?)\bweapons\b([^.;]*)/g)) {
    const sign = m[1] === 'add' ? '+' : '-'
    const target = /\bmelee\b/.test(m[4]!) ? 'melee' : /\branged\b/.test(m[4]!) ? 'ranged' : 'any'
    let counter: AosEffect['counter']
    if (m[2] === 'x') {
      const counted = /where x is the number of times you have used the '([^']+)' ability(?:[^.;]*?maximum of (\d+))?/.exec(original.replace(/[‘’]/g, "'").toLowerCase())
      if (!counted) continue
      const name = original.replace(/[‘’]/g, "'").slice(counted.index).match(/'([^']+)'/)?.[1] ?? counted[1]!
      counter = { name, ...(counted[2] ? { max: Number(counted[2]) } : {}) }
    }
    for (const name of m[3]!.match(/attacks|rend|damage/g) ?? [])
      out.push(mod(name === 'attacks' ? 'A' : name === 'rend' ? 'RND' : 'D', counter ? '+X' : `${sign}${m[2]}`, target, rule, when, counter))
  }

  const move = /\badd (\d+)" to [^.;]*?move characteristic\b/.exec(s)
  if (move) out.push(mod('M', `+${move[1]}"`, 'unit', rule, when))

  const save = /\b(add|subtract) (\d+) (?:to|from) save rolls\b/.exec(s)
  if (save && !/\bsave rolls for attacks\b/.test(s)) out.push(mod('SV', `${save[1] === 'add' ? '-' : '+'}${save[2]}`, 'unit', rule, when))

  const wardRoll = /\badd (\d+) to ward rolls\b/.exec(s)
  if (wardRoll) out.push(mod('INVSV', `-${wardRoll[1]}`, 'unit', rule, when))

  for (const m of s.matchAll(/\bward\s*\(\s*(\d)\+\s*\)([^.;]*)/g)) {
    // "WARD (4+) against mortal damage inflicted by SPELL abilities" holds against some damage only.
    if (/^\s*against\b/.test(m[2]!)) out.push({ note: `Ward ${m[1]}+ ${m[2]!.trim().replace(/\s+/g, ' ')}` })
    else out.push(mod('INVSV', `${m[1]}+`, 'unit', rule, when))
  }

  const control = /\badd (\d+) to [^.;]*?control score\b/.exec(s)
  if (control) out.push(mod('OC', `+${control[1]}`, 'unit', rule, when))

  // Weapon abilities given: "melee weapons have Crit (Auto-wound)", "Charge (+1 Damage)", "Anti-charge (+1 Rend)".
  for (const m of original.matchAll(/\b(melee |ranged )?weapons have ((?:Crit|Charge|Anti-[^\s(]+|Shoot in Combat|Companion)\s*(?:\([^)]*\))?)/gi)) {
    const half = (m[1] ?? '').trim().toLowerCase()
    out.push({ grant: { keyword: m[2]!.trim(), target: half === 'melee' ? 'melee' : half === 'ranged' ? 'ranged' : 'any', ...(when ? { when } : {}) } })
  }

  const crit = /\bscore critical hits on unmodified hit rolls of (\d)\+/.exec(s)
  if (crit) {
    // "…if the target of those attacks has STRIKE-LAST": only against some targets.
    const against = /\bif the target of (?:those|these|the) attacks ([^.;,]+)/.exec(s)
    out.push({ note: `Crits on ${crit[1]}+${/\bcombat attacks\b/.test(s) ? ' (combat attacks)' : ''}${against ? ` if the target ${against[1]!.trim()}` : ''}` })
  }
  // Strike-first/last said of the unit itself, not of a target it picks or of a later fight.
  const aboutOthers = /\bif the target\b|\bafter the first\b/.test(s)
  if (!aboutOthers && /\bha(?:s|ve) strike-first\b/.test(s)) out.push({ note: 'Strike-first' })
  if (!aboutOthers && /\bha(?:s|ve) strike-last\b/.test(s)) out.push({ note: 'Strike-last' })
  if (/\bcan use 2 fight abilities\b/.test(s)) out.push({ note: 'Can fight twice (Strike-last after the first)' })
  if (/\bignore negative modifiers to save rolls\b/.test(s)) out.push({ note: 'Ignores negative save modifiers' })
  if (/\bignore the first damage point\b/.test(s)) out.push({ note: 'Ignores the first damage point each phase' })
  if (/\bha(?:s|ve) fly\b/.test(s)) out.push({ note: 'Fly' })
  if (/\bre-roll charge rolls\b/.test(s)) out.push({ note: 'Re-roll charge rolls' })
  if (/\bcan use charge abilities\b/.test(s) && /\brun\b/.test(s)) out.push({ note: 'Can charge after running' })
  if (/\bcannot be picked to be the target of shooting attacks\b/.test(s)) out.push({ note: 'Cannot be targeted by shooting attacks' })
  const magic = /\badd (\d+) to (casting rolls(?: and chanting rolls)?|chanting rolls(?: and casting rolls)?)\b/.exec(s)
  if (magic) out.push({ note: `+${magic[1]} to ${magic[2]!.includes('casting') && magic[2]!.includes('chanting') ? 'cast and chant' : magic[2]!.startsWith('casting') ? 'cast' : 'chant'}` })
  if (/\beven if (?:it has|they have) used a retreat ability\b/.test(s)) out.push({ note: 'Can charge and shoot after retreating' })
  return once(out)
}

function durationOf(effect: string, timing: string | undefined, target: AosTarget): AosDuration {
  const s = effect.toLowerCase()
  if (/\bfor the rest of the battle\b/.test(s)) return 'battle'
  if (/\buntil the start of your next turn\b/.test(s)) return 'nextTurn'
  if (/\bfor the rest of the turn\b|\buntil the end of the turn\b/.test(s)) return 'turn'
  if (/\bfor the rest of the phase\b|\bthis phase\b|\buntil the end of the phase\b/.test(s)) return 'phase'
  if (/^passive\b/i.test(timing ?? '')) return target === 'aura' ? 'manual' : 'passive'
  return 'turn'
}

function targetOf(declare: string, effect: string, timing: string | undefined): AosTarget {
  const d = declare.toLowerCase()
  const e = effect.toLowerCase()
  if (/\bpick (?:an?|each|one|up to \d+|\d+|another) (?:visible )?enemy\b/.test(d) || /\bpick a point\b[^.]*\benemy units?\b/.test(d)) return 'enemy'
  if (/\bfriendly\b/.test(d)) return 'friendly'
  // Some rules pick their friendly target inside the effect ("Effect: Pick a friendly … unit … to be the target").
  if (/\bpick (?:an?|each|one|up to \d+) (?:visible )?friendly\b[^.]*\bto be the targets?\b/.test(e)) return 'friendly'
  if (/^passive\b/i.test(timing ?? '') && /\bfriendly\b[^.]*\bwithin\b/.test(e)) return 'aura'
  if (/\bthose units\b/.test(e)) return 'army'
  if (/\bfriendly\b[^.]*\bwholly within\b/.test(e)) return 'aura'
  // "friendly DAUGHTERS OF KHAINE AELF INFANTRY units have WARD (5+)": the whole army.
  if (/\bfriendly\b[^.]*\bunits (?:have|has|can)\b/.test(e)) return 'army'
  return 'self'
}

const THRESHOLD = /\bif the (chanting|casting|banishment)? ?roll was (\d+)\+/i
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Splits prose into sentences, keeping decimals and quotes whole enough for this grammar. */
const sentences = (text: string) => text.split(/(?<=[.!?])\s+(?=[A-Z•])/).map((x) => x.trim()).filter(Boolean)

export function readEffects(ability: Pick<Ability, 'name' | 'text' | 'timing'>): AosRuleEffects {
  const plain = plainOf(ability.text)
  const at = plain.search(/\bEffect:/)
  const declare = at === -1 ? '' : plain.slice(0, at)
  const effect = at === -1 ? plain : plain.slice(at + 'Effect:'.length)

  const lines = effect.split('\n')
  const bullets = lines.filter((l) => /^\s*•/.test(l))
  const prose = lines.filter((l) => !/^\s*•/.test(l)).join(' ')

  const target = targetOf(declare, effect, ability.timing)
  const base: AosEffect[] = []
  const thresholds: AosRuleEffects['thresholds'] = []
  for (const sentence of sentences(prose)) {
    const found = sentenceEffects(sentence, ability.name)
    if (found.length === 0) continue
    const t = THRESHOLD.exec(sentence)
    if (t) {
      const label = `${cap(t[1] ?? 'the')} roll ${t[2]}+`
      const group = thresholds.find((g) => g.label === label)
      if (group) group.effects.push(...found)
      else thresholds.push({ label, effects: found })
    } else base.push(...found)
  }

  const choices = bullets.map((line, i) => {
    const text = line.replace(/^\s*•\s*/, '')
    const named = /^([^:]{2,60}):\s*(.*)$/.exec(text)
    const name = named && named[1]!.split(/\s+/).length <= 7 ? named[1]!.trim() : text.length > 60 ? `${text.slice(0, 57)}…` : text || `Option ${i + 1}`
    return { name, effects: sentenceEffects(named ? named[2]! : text, `${ability.name}: ${name}`) }
  })

  return {
    target,
    duration: durationOf(effect, ability.timing, target),
    base: once(base),
    thresholds,
    choices,
    armyState: choices.length > 0 && /\bactive\b/i.test(prose),
  }
}
