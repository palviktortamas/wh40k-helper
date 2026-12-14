import { groupModes, type WargearNote, type WeaponRow } from '@/play/weapons'
import { grantsFor, type WeaponGrant } from '@/play/grants'
import { appliesToWeapon, applyMod, modsFor, skillMods, woundMods, type StatMod } from '@/play/mods'
import { ModList, modLabel } from './StatStrip'
import type { GameId } from '@/data/model'
import type { WeaponStratagem } from '@/stratagems/weapons'
import { Marked } from './Marked'
import { WEAPON_LABELS } from '@/data/games'
import './Datasheets.css'

/**
 * One characteristic cell. A change already in force changes the number; one
 * still waiting on a condition leaves it alone and marks it — the number a
 * player reads has to be the one they would roll against right now.
 */
function Cell({ value, mods }: { value: string | undefined; mods: readonly StatMod[] }) {
  const applied = applyMod(value, mods)
  const title = applied.pending
    .map((mod) => `${modLabel(mod)} ${mod.when ?? ''} (${mod.rule})`.trim())
    .join('; ')
  return (
    <td
      className={applied.changed ? (applied.temporary ? 'value--temporary' : 'value--changed') : ''}
      {...(title ? { title } : {})}
    >
      {applied.value}
      {applied.changed && applied.temporary ? '*' : ''}
      {!applied.changed && applied.pending.length > 0 && <span className="value--maybe">*</span>}
    </td>
  )
}

/** A grant that is in force right now — unconditional, or its condition met. */
const live = (grant: WeaponGrant): boolean => !grant.when || grant.met === true

/**
 * One weapons table (ranged or melee) with the count column in front.
 *
 * `grants` are the weapon abilities the army's rules add to these weapons —
 * the datasheet never prints them, and a weapon read without them is a weaker
 * weapon than the one being rolled. Abilities that hold only under a condition
 * ("if this unit made a charge move this turn") are shown differently and
 * spelled out under the table, so the table itself never claims more than is
 * true.
 */
export function WeaponTable({
  title,
  rows,
  showCount = true,
  grants = [],
  mods = [],
  used,
  onToggleUsed,
  stratagems = [],
  inEffect,
  notes,
  game = '40k',
}: {
  /** Which game's column names the table wears (`data/games.ts`). */
  game?: GameId
  title: string
  rows: WeaponRow[]
  showCount?: boolean
  grants?: readonly WeaponGrant[]
  /** Characteristics the army's rules change on these weapons. */
  mods?: readonly StatMod[]
  /**
   * Weapons already used this turn, by profile id — at the table only. A mob
   * with four different guns is four things to remember in the middle of a
   * phase, and remembering is what this app is for.
   */
  used?: ReadonlySet<string>
  onToggleUsed?: (weaponId: string, name: string) => void
  /**
   * Stratagems that would change these weapons (`stratagems/weapons.ts`). Until
   * one is used on the unit the numbers above do not show it, so it is named
   * here, with when it can be used.
   */
  stratagems?: readonly WeaponStratagem[]
  /** Ids of the rules already in effect on the unit: those are in the numbers already. */
  inEffect?: ReadonlySet<string>
  /** Wargear that changes a weapon, by profile id (`wargearOnWeapons`): said on that weapon's row. */
  notes?: ReadonlyMap<string, readonly WargearNote[]>
}) {
  if (rows.length === 0) return null
  const kind = rows[0]!.profile.kind
  // The rules' own name for the skill column (`play/mods`), whatever it is labelled.
  const skillLabel = kind === 'ranged' ? 'BS' : 'WS'
  const labels = WEAPON_LABELS[game]
  // One ability, however many rules grant it: a live grant wins over a
  // conditional one, so a weapon never carries the same ability twice.
  const here: WeaponGrant[] = []
  for (const grant of grantsFor(grants, kind)) {
    const at = here.findIndex((g) => g.keyword === grant.keyword)
    if (at === -1) here.push(grant)
    else if (live(grant) && !live(here[at]!)) here[at] = grant
  }
  const conditional = here.filter((g) => !live(g))
  // A weapon with several firing modes is one weapon, carried once.
  const groups = groupModes(rows)
  // Listed under the table only when some weapon in it is one the rule is for.
  const modsHere = mods.filter(
    (mod) =>
      (mod.target === kind || mod.target === 'any') &&
      !(mod.stat === 'R' && kind === 'melee') &&
      groups.some((g) => appliesToWeapon(mod, { name: g.name, keywords: g.modes[0]!.profile.keywords })),
  )
  return (
    <>
      <h3>{title}</h3>
      <div className="sheet__scroll">
        <table className="sheet__table">
          <thead>
            <tr>
              {showCount && <th scope="col">#</th>}
              <th scope="col">Weapon</th>
              <th scope="col">{labels.range}</th>
              <th scope="col">{labels.a}</th>
              <th scope="col">{labels.skill(kind)}</th>
              <th scope="col">{labels.s}</th>
              <th scope="col">{labels.ap}</th>
              <th scope="col">{labels.d}</th>
            </tr>
          </thead>
          {groups.map((weapon) => {
          const isUsed = Boolean(used?.has(weapon.modes[0]!.profile.id))
          return (
          <tbody
            key={weapon.modes[0]!.profile.id}
            className={`${weapon.modes.length > 1 ? 'weapon-group' : ''} ${isUsed ? 'weapon-group--used' : ''}`}
          >
            {weapon.modes.map(({ label, profile }, index) => {
              const count = weapon.count
              const absent = showCount && count === 0
              // A bonus for "[PSYCHIC] attacks" or one named weapon is for that weapon only.
              const ref = { name: weapon.name, keywords: profile.keywords }
              return (
                <tr key={profile.id} className={absent ? 'weapon--absent' : ''}>
                  {showCount && index === 0 && (
                    <td className="weapon__count" rowSpan={weapon.modes.length}>
                      {count > 0 ? `${count}×` : '—'}
                    </td>
                  )}
                  <th scope="row">
                    {/* One weapon, its modes under it: printed as separate
                        rows a two-mode weapon read as two weapons, each with
                        the full count. */}
                    {index === 0 && (
                      <span className="weapon__name">
                        {weapon.name}
                        {onToggleUsed && !absent && (
                          <button
                            className={`weapon__used ${isUsed ? 'weapon__used--on' : ''}`}
                            aria-pressed={isUsed}
                            aria-label={`${weapon.name}: ${isUsed ? 'not used yet' : 'used this turn'}`}
                            onClick={() => onToggleUsed(weapon.modes[0]!.profile.id, weapon.name)}
                          >
                            {isUsed ? '✓ used' : 'used?'}
                          </button>
                        )}
                        {weapon.modes.length > 1 && (
                          <span className="weapon__pick">pick one profile each time it attacks</span>
                        )}
                        {!absent &&
                          (notes?.get(weapon.modes[0]!.profile.id) ?? []).map((note) => (
                            <span key={note.name} className="weapon__note">
                              <strong>
                                ✦ {showCount ? `${note.count}× ` : ''}
                                {note.name}:
                              </strong>{' '}
                              <Marked text={note.text} />
                            </span>
                          ))}
                      </span>
                    )}
                    {label && <span className="weapon__mode">{label}</span>}
                    {(profile.keywords.length > 0 || (!absent && here.length > 0)) && (
                      <span className="sheet__keywords">
                        {profile.keywords.map((keyword) => (
                          <span key={keyword} className="weapon__kw">
                            [{keyword}]
                          </span>
                        ))}
                        {!absent &&
                          here.map((grant) => (
                            <span
                              key={`${grant.rule}:${grant.keyword}`}
                              className={`weapon__kw weapon__kw--granted ${live(grant) ? '' : 'weapon__kw--maybe'}`}
                              title={`${grant.rule} (${grant.source})${grant.when ? ` — ${grant.when}` : ''}`}
                            >
                              [{grant.keyword}]{live(grant) ? '' : '*'}
                            </span>
                          ))}
                      </span>
                    )}
                  </th>
                  <Cell value={profile.range} mods={absent ? [] : modsFor(modsHere, kind, 'R', ref)} />
                  <Cell value={profile.a} mods={absent ? [] : modsFor(modsHere, kind, 'A', ref)} />
                  {/* The skill cell carries the hit-roll modifiers too: the
                      number a player reads here is the one they roll against,
                      and doing that arithmetic by hand mid-phase is the whole
                      job. The modifier is still named as "+1 to hit" below. */}
                  <Cell
                    value={profile.skill}
                    mods={
                      absent
                        ? []
                        : [...modsFor(modsHere, kind, skillLabel, ref), ...skillMods(modsHere, kind, ref)]
                    }
                  />
                  {/* Age of Sigmar: the Wound column is a roll and Rend counts up (data/games.ts). */}
                  <Cell value={profile.s} mods={absent ? [] : game === 'aos' ? woundMods(modsHere, kind, ref) : modsFor(modsHere, kind, 'S', ref)} />
                  <Cell value={profile.ap} mods={absent ? [] : modsFor(modsHere, kind, game === 'aos' ? 'RND' : 'AP', ref)} />
                  <Cell value={profile.d} mods={absent ? [] : modsFor(modsHere, kind, 'D', ref)} />
                </tr>
              )
            })}
          </tbody>
          )
          })}
        </table>
      </div>
      {here.length > 0 && (
        <ul className="grants">
          {here.map((grant) => (
            <li key={`${grant.rule}:${grant.keyword}`} className={live(grant) ? '' : 'grants__item--maybe'}>
              <span className="weapon__kw weapon__kw--granted">
                [{grant.keyword}]{live(grant) ? '' : '*'}
              </span>{' '}
              {grant.when ? `${grant.when}${grant.met ? ' — now' : ''} — ` : ''}
              <span className="muted">
                {grant.rule} · {grant.source}
              </span>
            </li>
          ))}
        </ul>
      )}
      {modsHere.length > 0 && <ModList mods={modsHere} />}
      {stratagems.length > 0 && (
        <ul className="grants wstrats" aria-label={`Stratagems for these weapons`}>
          {stratagems.map(({ stratagem, mods: changes, abilities }) => (
            <li key={stratagem.id}>
              <span className="rule-chip rule-chip--cp">{stratagem.cp} CP</span>{' '}
              <strong>{stratagem.name}</strong>:{' '}
              {[...changes.map(modLabel), ...abilities.map((a) => `[${a}]`)].join(', ')}
              {inEffect?.has(stratagem.id) ? (
                <span className="wstrats__on"> — in effect</span>
              ) : (
                stratagem.when && (
                  <span className="muted">
                    {' '}
                    — <Marked text={stratagem.when} />
                  </span>
                )
              )}
            </li>
          ))}
        </ul>
      )}
      {(conditional.length > 0 || modsHere.some((mod) => mod.when)) && (
        <p className="grants__note">* only while the condition above holds.</p>
      )}
    </>
  )
}
