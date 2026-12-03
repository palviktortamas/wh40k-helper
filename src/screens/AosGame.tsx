import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ask } from '@/app/dialogs'
import type { CatalogueRecord } from '@/data/db'
import { getCatalogue } from '@/data/worker/client'
import { bookOf } from '@/aos/book'
import { getAosList } from '@/aos/store'
import { getAosGame, saveAosGame } from '@/aos/gameStore'
import { addBuff, advance, armyStates, buffOptions, phaseCues, removeBuff, sheetFor, unitView, type BuffOption } from '@/aos/game'
import type { AosDuration } from '@/aos/effects'
import { AOS_LAST_ROUND, AOS_PHASE_LABELS, AOS_PHASES, type AosBuff, type AosGame as Game, type AosGameUnit, type Whose } from '@/aos/gameTypes'
import type { AosList } from '@/aos/types'
import { SYNCED } from '@/sync/engine'
import { StatStrip, ModList } from './StatStrip'
import { WeaponTable } from './WeaponTable'
import { AbilityChips } from './DatasheetBody'
import { Marked } from './Marked'
import './Rosters.css'
import './Units.css'
import './Game.css'
import './AosGame.css'

type Tab = 'units' | 'phase' | 'army'

const DURATION_LABELS: Record<AosDuration, string> = {
  phase: 'this phase',
  turn: 'this turn',
  nextTurn: 'until your next turn',
  battle: 'rest of the battle',
  passive: 'always',
  manual: 'until removed',
}

/**
 * An Age of Sigmar game at the table: the turn and phase with Next, command
 * points, every unit with its buffs and the numbers they make, the army's
 * standing options (a faction's blessings) and the rules that belong to this
 * phase. Buffs end by their own words (`aos/game.ts`).
 */
export function AosGame() {
  const { gameId } = useParams<{ gameId: string }>()
  const [game, setGame] = useState<Game | null | undefined>(undefined)
  const [list, setList] = useState<AosList | null>(null)
  const [catalogue, setCatalogue] = useState<CatalogueRecord | null>(null)
  const [tab, setTab] = useState<Tab>('units')

  useEffect(() => {
    if (!gameId) return
    const load = async () => {
      const g = await getAosGame(gameId)
      setGame(g ?? null)
      if (g) {
        setList((await getAosList(g.listId)) ?? null)
        setCatalogue((await getCatalogue(g.catalogueId)) ?? null)
      }
    }
    void load()
    window.addEventListener(SYNCED, load)
    return () => window.removeEventListener(SYNCED, load)
  }, [gameId])

  const book = useMemo(() => (catalogue ? bookOf(catalogue) : null), [catalogue])

  if (game === undefined) return <p>Loading…</p>
  if (game === null) return <p>That game is not on this device.</p>
  if (!book || !list)
    return (
      <section>
        <Link className="sheet__back tap" to="/play">‹ Play</Link>
        <p>The list or the faction of this game is missing on this device.</p>
      </section>
    )

  const update = (next: Game) => {
    setGame(next)
    void saveAosGame(next)
  }
  const changeUnit = (id: string, change: Partial<AosGameUnit>) =>
    update({ ...game, units: game.units.map((u) => (u.id === id ? { ...u, ...change } : u)) })

  const roundOver = game.phase === 'end' && game.turnInRound === 2
  const next = (first?: Whose) => {
    const moved = advance(game, first)
    update({ ...moved, log: [...game.log, `R${moved.round} ${moved.turn === 'mine' ? 'my' : 'their'} turn: ${AOS_PHASE_LABELS[moved.phase]}`].slice(-200) })
  }
  const cues = phaseCues(game, list, book)

  return (
    <section className="aosgame">
      <div className="gametabs">
        <div className="gametabs__row">
          <Link className="sheet__back tap" to="/play" aria-label="Back to Play">
            ‹
          </Link>
          <div className="gametabs__phase">
            <strong>{AOS_PHASE_LABELS[game.phase]}</strong>
            <span className="gametabs__round">
              Round {game.round} · {game.turn === 'mine' ? 'your turn' : `${game.opponentName || 'opponent'}'s turn`} · {game.commandPoints} CP
            </span>
          </div>
          {roundOver ? (
            game.round >= AOS_LAST_ROUND ? (
              <button
                className="button gametabs__next"
                onClick={async () => {
                  if (await ask({ title: 'End the game?', message: 'The fifth battle round is over.', confirmLabel: 'End game' })) update({ ...game, status: 'finished' })
                }}
              >
                Finish
              </button>
            ) : (
              <span className="aosgame__priority">
                <button className="button gametabs__next" onClick={() => next('mine')}>
                  I go first
                </button>
                <button className="button button--quiet gametabs__next" onClick={() => next('theirs')}>
                  They do
                </button>
              </span>
            )
          ) : (
            <button className="button gametabs__next" onClick={() => next()}>
              Next ›
            </button>
          )}
        </div>
        <div className="gametabs__tabs" role="tablist">
          {(
            [
              ['units', 'Units'],
              ['phase', 'This phase'],
              ['army', 'Army'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} role="tab" className="gametabs__tab" aria-selected={tab === id} onClick={() => setTab(id)}>
              {label}
              {id === 'phase' && <span className={`gametabs__count${cues.length === 0 ? ' gametabs__count--zero' : ''}`}>{cues.length}</span>}
            </button>
          ))}
        </div>
      </div>

      {tab === 'units' && (
        <>
          <div className="aosgame__cp">
            <span>Command points</span>
            <button className="button button--quiet" aria-label="Spend a command point" onClick={() => update({ ...game, commandPoints: Math.max(0, game.commandPoints - 1) })}>
              −
            </button>
            <strong>{game.commandPoints}</strong>
            <button className="button button--quiet" aria-label="Gain a command point" onClick={() => update({ ...game, commandPoints: game.commandPoints + 1 })}>
              +
            </button>
          </div>
          {game.units.map((unit) => (
            <UnitCard
              key={unit.id}
              game={game}
              unit={unit}
              list={list}
              book={book}
              onChange={(c) => changeUnit(unit.id, c)}
              onBuff={(option, o) => update(addBuff(game, unit.id, option, o))}
              onRemoveBuff={(id) => update(removeBuff(game, unit.id, id))}
            />
          ))}
        </>
      )}

      {tab === 'phase' && (
        <>
          {AOS_PHASES.indexOf(game.phase) === 0 && <p className="muted">Start of turn. Next moves to the hero phase.</p>}
          {cues.length === 0 ? (
            <p className="muted">Nothing of your army's to use in this phase.</p>
          ) : (
            <dl className="sheet__abilities aosgame__cues">
              {cues.map((cue) => (
                <div key={`${cue.who}:${cue.ability.name}`}>
                  <dt>
                    <span className="muted">{cue.who} — </span>
                    {cue.ability.name} <AbilityChips ability={cue.ability} />
                  </dt>
                  <dd>
                    <Marked text={cue.ability.text} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}

      {tab === 'army' && <ArmyStates game={game} list={list} book={book} onChange={update} />}

      <p className="muted aosgame__foot">
        {game.listName} vs {game.opponentName || 'opponent'} · {game.factionName}
      </p>
    </section>
  )
}

function ArmyStates({ game, list, book, onChange }: { game: Game; list: AosList; book: ReturnType<typeof bookOf>; onChange: (g: Game) => void }) {
  const states = armyStates(list, book)
  if (states.length === 0) return <p className="muted">This army has no army-wide options to switch on.</p>
  return (
    <>
      {states.map(({ ability, choices }) => {
        const used = game.counters[ability.name] ?? 0
        return (
          <section key={ability.id} className="aosgame__state">
            <h3>{ability.name}</h3>
            <p className="muted">Switched on for every unit of the army until you switch it off.</p>
            <div className="aosgame__counter">
              <span>Used this battle</span>
              <button className="button button--quiet" aria-label={`${ability.name}: one use fewer`} onClick={() => onChange({ ...game, counters: { ...game.counters, [ability.name]: Math.max(0, used - 1) } })}>
                −
              </button>
              <strong>{used}</strong>
              <button className="button button--quiet" aria-label={`${ability.name}: one use more`} onClick={() => onChange({ ...game, counters: { ...game.counters, [ability.name]: used + 1 } })}>
                +
              </button>
            </div>
            <ul className="aosgame__choices">
              {choices.map((choice) => {
                const key = `${ability.name}::${choice}`
                const on = game.active.includes(key)
                return (
                  <li key={choice}>
                    <button
                      className={`button ${on ? '' : 'button--quiet'} aosgame__choice`}
                      aria-pressed={on}
                      onClick={() =>
                        onChange({
                          ...game,
                          active: on ? game.active.filter((k) => k !== key) : [...game.active, key],
                          // Switching one on is a use of the ability.
                          counters: on ? game.counters : { ...game.counters, [ability.name]: used + 1 },
                        })
                      }
                    >
                      {on ? '✓ ' : ''}
                      {choice}
                    </button>
                  </li>
                )
              })}
            </ul>
            <details className="aoslist__rule">
              <summary className="tap">The rule</summary>
              <Marked text={ability.text} />
            </details>
          </section>
        )
      })}
    </>
  )
}

function buffLabel(buff: AosBuff): string {
  return `${buff.choice ?? buff.rule}${buff.thresholds?.length ? ` (${buff.thresholds.join(', ')})` : ''}`
}

function UnitCard({
  game,
  unit,
  list,
  book,
  onChange,
  onBuff,
  onRemoveBuff,
}: {
  game: Game
  unit: AosGameUnit
  list: AosList
  book: ReturnType<typeof bookOf>
  onChange: (c: Partial<AosGameUnit>) => void
  onBuff: (option: BuffOption, o: { thresholds?: string[]; duration?: AosDuration }) => void
  onRemoveBuff: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const sheet = sheetFor(book, unit)
  const view = unitView(game, unit, book, list)
  const health = Number(sheet?.stats[0]?.w ?? 1)
  const single = unit.modelsMax === 1
  const rows = (kind: 'ranged' | 'melee') => (sheet?.weapons ?? []).filter((w) => w.kind === kind).map((profile) => ({ profile, count: unit.models }))
  return (
    <article className={`aosgame__unit${unit.destroyed ? ' aosgame__unit--gone' : ''}`}>
      <div className="aosgame__unitHead">
        <button className="aosgame__name tap" aria-expanded={open} onClick={() => setOpen(!open)}>
          <strong>{unit.name}</strong>
          <span className="muted">{single ? `${health - unit.damage}/${health} health` : `${unit.models}/${unit.modelsMax} models`}</span>
        </button>
        <div className="aosgame__steppers">
          {single ? (
            <>
              <button className="button button--quiet" aria-label={`${unit.name}: one damage`} onClick={() => onChange({ damage: Math.min(health, unit.damage + 1), destroyed: unit.damage + 1 >= health })}>
                −1
              </button>
              <button className="button button--quiet" aria-label={`${unit.name}: heal one`} onClick={() => onChange({ damage: Math.max(0, unit.damage - 1), destroyed: false })}>
                +1
              </button>
            </>
          ) : (
            <>
              <button className="button button--quiet" aria-label={`${unit.name}: one model slain`} onClick={() => onChange({ models: Math.max(0, unit.models - 1), destroyed: unit.models - 1 <= 0 })}>
                −1
              </button>
              <button className="button button--quiet" aria-label={`${unit.name}: one model back`} onClick={() => onChange({ models: Math.min(unit.modelsMax, unit.models + 1), destroyed: false })}>
                +1
              </button>
            </>
          )}
        </div>
      </div>

      {sheet && <StatStrip stats={sheet.stats} game="aos" mods={view.mods} {...(single ? { wounds: { current: health - unit.damage, total: health } } : {})} />}

      <div className="aosgame__toggles">
        <button className={`button ${unit.charged ? '' : 'button--quiet'}`} aria-pressed={unit.charged} onClick={() => onChange({ charged: !unit.charged })}>
          {unit.charged ? '✓ Charged' : 'Charged'}
        </button>
        {view.situations.map((s) => {
          const on = unit.situations.includes(s.rule)
          return (
            <button
              key={s.rule}
              className={`button ${on ? '' : 'button--quiet'}`}
              aria-pressed={on}
              title={s.when}
              onClick={() => onChange({ situations: on ? unit.situations.filter((x) => x !== s.rule) : [...unit.situations, s.rule] })}
            >
              {on ? '✓ ' : ''}
              {s.rule}: in range
            </button>
          )
        })}
      </div>

      {(unit.buffs.length > 0 || view.notes.length > 0) && (
        <ul className="aosgame__buffs">
          {unit.buffs.map((buff) => (
            <li key={buff.id} className="aosgame__buff">
              <span>
                <strong>{buffLabel(buff)}</strong> <span className="muted">· {buff.source} · {DURATION_LABELS[buff.duration]}</span>
              </span>
              <button className="aosgame__remove tap" aria-label={`Remove ${buffLabel(buff)}`} onClick={() => onRemoveBuff(buff.id)}>
                ×
              </button>
            </li>
          ))}
          {view.notes.map((note) => (
            <li key={note} className="aosgame__note">
              {note}
            </li>
          ))}
        </ul>
      )}

      {picking ? (
        <BuffPicker
          options={buffOptions(game, list, book, unit.id)}
          onPick={(option, o) => {
            onBuff(option, o)
            setPicking(false)
          }}
          onClose={() => setPicking(false)}
        />
      ) : (
        <button className="button aosgame__add" onClick={() => setPicking(true)}>
          + Buff
        </button>
      )}

      {open && sheet && (
        <div className="aosgame__sheet">
          <WeaponTable title="Ranged weapons" rows={rows('ranged')} game="aos" mods={view.mods} grants={view.grants} />
          <WeaponTable title="Melee weapons" rows={rows('melee')} game="aos" mods={view.mods} grants={view.grants} />
          {view.mods.filter((m) => m.target === 'unit').length > 0 && <ModList mods={view.mods.filter((m) => m.target === 'unit')} />}
          <dl className="sheet__abilities">
            {sheet.abilities.map((a) => (
              <div key={a.id}>
                <dt>
                  {a.name} <AbilityChips ability={a} />
                </dt>
                <dd>
                  <Marked text={a.text} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </article>
  )
}

/** The buffs a unit can take, by where they come from; a rule with a stronger roll asks which was reached. */
function BuffPicker({ options, onPick, onClose }: { options: BuffOption[]; onPick: (o: BuffOption, x: { thresholds?: string[] }) => void; onClose: () => void }) {
  const [chosen, setChosen] = useState<BuffOption | null>(null)
  const [reached, setReached] = useState<string[]>([])
  const sources = [...new Set(options.map((o) => o.source))]
  if (chosen)
    return (
      <div className="aoslist__picker">
        <div className="aoslist__pickerHead">
          <strong>{chosen.label}</strong>
          <button className="button button--quiet" onClick={() => setChosen(null)}>
            Back
          </button>
        </div>
        <p className="muted">What was rolled?</p>
        {chosen.thresholds.map((t) => (
          <label key={t} className="aosgame__check">
            <input type="checkbox" checked={reached.includes(t)} onChange={(e) => setReached(e.target.checked ? [...reached, t] : reached.filter((x) => x !== t))} />
            {t} or more
          </label>
        ))}
        <button className="button" onClick={() => onPick(chosen, { thresholds: reached })}>
          Put it on
        </button>
      </div>
    )
  return (
    <div className="aoslist__picker">
      <div className="aoslist__pickerHead">
        <strong>Put a buff on</strong>
        <button className="button button--quiet" onClick={onClose}>
          Close
        </button>
      </div>
      {options.length === 0 && <p className="muted">Nothing in this army buffs this unit.</p>}
      {sources.map((source) => (
        <div key={source}>
          <p className="aosgame__source">{source}</p>
          <ul className="aosgame__options">
            {options
              .filter((o) => o.source === source)
              .map((o) => (
                <li key={o.key}>
                  <button className="aosgame__option tap" onClick={() => (o.thresholds.length > 0 ? setChosen(o) : onPick(o, {}))}>
                    <span>{o.label}</span>
                    <span className="muted">{DURATION_LABELS[o.duration]}</span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
