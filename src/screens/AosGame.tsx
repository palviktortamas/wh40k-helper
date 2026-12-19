import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ask } from '@/app/dialogs'
import type { CatalogueRecord } from '@/data/db'
import type { Ability, Datasheet } from '@/data/model'
import { getCatalogue } from '@/data/worker/client'
import { bookOf } from '@/aos/book'
import type { AosBook } from '@/aos/army'
import { getAosList } from '@/aos/store'
import { getAosGame, saveAosGame } from '@/aos/gameStore'
import { getCoreCommands, loadCoreCommands } from '@/data/aos/install'
import {
  addBuff,
  advance,
  armyStates,
  back,
  banish,
  buffOptions,
  commandBuff,
  commandChangesNumbers,
  commandOptions,
  enhancementsOf,
  magicOptions,
  phaseCues,
  removeBuff,
  sheetFor,
  summon,
  unitView,
  useCommand,
  type BuffOption,
  type MagicOption,
} from '@/aos/game'
import type { AosDuration } from '@/aos/effects'
import { AOS_LAST_ROUND, AOS_PHASE_LABELS, type AosBuff, type AosGame as Game, type AosGameUnit, type Whose } from '@/aos/gameTypes'
import type { AosList } from '@/aos/types'
import { SYNCED } from '@/sync/engine'
import { StatStrip, ModList } from './StatStrip'
import { WeaponTable } from './WeaponTable'
import { AbilityChips } from './DatasheetBody'
import { Marked } from './Marked'
import { BattleplanBody, PackSource, TacticsCardBody, useBattlepack } from './AosBattlepack'
import { addPoints, cardsOf, completeTactic, gameCardIds, setBattleplan, tacticState, tiersDone, undoTactic } from '@/aos/tactics'
import { roleKey } from '@/roster/roles'
import './Rosters.css'
import './Units.css'
import './Game.css'
import './AosGame.css'

type Tab = 'units' | 'plan' | 'magic' | 'commands' | 'army' | 'phase'

const DURATION_LABELS: Record<AosDuration, string> = {
  phase: 'this phase',
  turn: 'this turn',
  nextTurn: 'to your next turn',
  battle: 'all battle',
  passive: 'always',
  manual: 'until removed',
}

/**
 * An Age of Sigmar game at the table. A sticky bar says where the game is and
 * moves it on or back; the tabs hold the army (units with their buffs), its
 * magic (spells, prayers, manifestations), the commands, the army-wide
 * options and what belongs to this phase. Buffs end by their own words
 * (`aos/game.ts`).
 */
export function AosGame() {
  const { gameId } = useParams<{ gameId: string }>()
  const [game, setGame] = useState<Game | null | undefined>(undefined)
  const [list, setList] = useState<AosList | null>(null)
  const [catalogue, setCatalogue] = useState<CatalogueRecord | null>(null)
  const [tab, setTab] = useState<Tab>('units')
  /** What the bottom sheet is asking. */
  const [sheet, setSheet] = useState<SheetRequest | null>(null)
  /** The core rules' commands kept for the account, for a faction installed before it carried them. */
  const [accountCommands, setAccountCommands] = useState<Ability[]>([])
  const battlepack = useBattlepack()

  useEffect(() => {
    if (!gameId) return
    const load = async () => {
      const g = await getAosGame(gameId)
      setGame(g ?? null)
      if (g) {
        setList((await getAosList(g.listId)) ?? null)
        setCatalogue((await getCatalogue(g.catalogueId)) ?? null)
      }
      setAccountCommands(await getCoreCommands())
    }
    void load()
    window.addEventListener(SYNCED, load)
    return () => window.removeEventListener(SYNCED, load)
  }, [gameId])

  const book = useMemo(() => {
    if (!catalogue) return null
    const b = bookOf(catalogue)
    return b.commands?.length ? b : { ...b, commands: accountCommands }
  }, [catalogue, accountCommands])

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
  const next = (first?: Whose) => update(advance(game, first))
  const cues = phaseCues(game, list, book)
  const unitName = (id: string) => game.units.find((u) => u.id === id)?.name ?? ''
  /** Asks which unit gets a buff, then which roll thresholds were reached. */
  const putOnUnit = (option: BuffOption, title: string, units = game.units.filter((u) => !u.destroyed)) =>
    setSheet({ kind: 'target', title, option, units: units.map((u) => u.id) })

  return (
    <section className="aosgame">
      {/* The same bar as the 40k game: where the game is, then Next; the tabs under it. */}
      <div className="gametabs">
        <div className="gametabs__row">
          {/* Leaving the game is at the foot of the page, far from Next. */}
          <button className="aosbar__icon tap" aria-label="Back a phase" disabled={!game.history?.length} onClick={() => update(back(game))}>
            ◀
          </button>
          <div className="gametabs__phase">
            <span className="gametabs__round">
              Round {Math.min(game.round, AOS_LAST_ROUND)}/{AOS_LAST_ROUND} ·{' '}
              {game.turn === 'mine' ? 'your turn' : `${game.opponentName || 'their'}${game.opponentName ? "'s" : ''} turn`} · {game.commandPoints} CP
            </span>
            <strong>{AOS_PHASE_LABELS[game.phase]}</strong>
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
              <span className="aosbar__priority">
                <button className="button gametabs__next" onClick={() => next('mine')}>
                  I go first
                </button>
                <button className="button button--quiet gametabs__next" onClick={() => next('theirs')}>
                  They do
                </button>
              </span>
            )
          ) : (
            <button className="button gametabs__next" onClick={() => next()} aria-label="Next phase">
              Next ›
            </button>
          )}
        </div>
        <div className="gametabs__tabs" role="tablist" aria-label="Parts of the game screen">
          {(
            [
              ['units', 'Army'],
              ['plan', 'Plan'],
              ['magic', 'Magic'],
              ['commands', 'Cmds'],
              ['phase', 'Cues'],
              ['army', 'Rules'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} role="tab" className="gametabs__tab" aria-selected={tab === id} onClick={() => setTab(id)}>
              {label}
              {id === 'units' && <span className="gametabs__count">{game.units.filter((u) => !u.destroyed).length}</span>}
              {id === 'plan' && <span className="gametabs__count">{game.victoryPoints?.mine ?? 0}</span>}
              {id === 'phase' && <span className={`gametabs__count${cues.length === 0 ? ' gametabs__count--zero' : ''}`}>{cues.length}</span>}
            </button>
          ))}
        </div>
      </div>

      {(tab === 'units' || tab === 'commands') && (
        <div className="aosbar__cp" aria-label="Command points">
          <span>Command points</span>
          <button className="aosbar__step tap" aria-label="Spend a command point" onClick={() => update({ ...game, commandPoints: Math.max(0, game.commandPoints - 1) })}>
            −
          </button>
          <strong>{game.commandPoints}</strong>
          <button className="aosbar__step tap" aria-label="Gain a command point" onClick={() => update({ ...game, commandPoints: game.commandPoints + 1 })}>
            +
          </button>
        </div>
      )}
      {tab === 'units' && <UnitsTab game={game} list={list} book={book} onChange={changeUnit} onUpdate={update} onPick={setSheet} />}
      {tab === 'plan' && <PlanTab game={game} list={list} battlepack={battlepack} onChange={update} />}
      {tab === 'magic' && (
        <MagicTab
          options={magicOptions(game, list, book)}
          onCast={(m) => m.buff && putOnUnit(m.buff, `${m.ability.name}: on which unit?`)}
          onSummon={(s) => {
            update(summon(game, s.id, book))
            setTab('units')
          }}
        />
      )}
      {tab === 'commands' && (
        <CommandsTab
          game={game}
          list={list}
          book={book}
          onLoad={async () => setAccountCommands(await loadCoreCommands())}
          onUse={(ability) => {
            const used = useCommand(game, ability)
            update(used)
            if (commandChangesNumbers(ability)) setSheet({ kind: 'target', title: `${ability.name}: on which unit? (or close)`, option: commandBuff(ability), units: used.units.filter((u) => !u.destroyed).map((u) => u.id), base: used })
          }}
        />
      )}
      {tab === 'army' && <ArmyTab game={game} list={list} book={book} onChange={update} unitName={unitName} />}
      {tab === 'phase' && <PhaseTab cues={cues} phase={AOS_PHASE_LABELS[game.phase]} />}

      <p className="muted aosgame__foot">
        {game.listName} vs {game.opponentName || 'opponent'} · {game.factionName}
      </p>
      <p className="aosgame__leave">
        <Link className="button button--quiet tap" to="/play">
          ‹ All games
        </Link>
      </p>

      {sheet && (
        <BottomSheet title={sheet.kind === 'buff' ? `Buff ${unitName(sheet.unitId)}` : sheet.title} onClose={() => setSheet(null)}>
          {sheet.kind === 'buff' ? (
            <BuffPicker
              options={buffOptions(game, list, book, sheet.unitId)}
              onPick={(option, o) => {
                update(addBuff(game, sheet.unitId, option, o))
                setSheet(null)
              }}
            />
          ) : (
            <TargetPicker
              units={(sheet.base ?? game).units.filter((u) => sheet.units.includes(u.id))}
              option={sheet.option}
              onPick={(unitId, o) => {
                update(addBuff(sheet.base ?? game, unitId, sheet.option, o))
                setSheet(null)
              }}
            />
          )}
        </BottomSheet>
      )}
    </section>
  )
}

type SheetRequest =
  | { kind: 'buff'; unitId: string }
  | { kind: 'target'; title: string; option: BuffOption; units: string[]; base?: Game }

/** A panel over the bottom of the screen (a native dialog: focus stays in it, Escape closes it). */
function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && typeof d.showModal === 'function' && !d.open) d.showModal()
    else d?.setAttribute('open', '')
  }, [])
  return (
    <dialog
      ref={ref}
      className="bsheet"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bsheet__box">
        <div className="bsheet__head">
          <strong>{title}</strong>
          <button className="aosbar__icon tap" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="bsheet__body">{children}</div>
      </div>
    </dialog>
  )
}

// --- units ----------------------------------------------------------------------------

function UnitsTab({
  game,
  list,
  book,
  onChange,
  onUpdate,
  onPick,
}: {
  game: Game
  list: AosList
  book: AosBook
  onChange: (id: string, c: Partial<AosGameUnit>) => void
  onUpdate: (g: Game) => void
  onPick: (r: SheetRequest) => void
}) {
  const alive = game.units.filter((u) => !u.destroyed)
  const heroes = alive.filter((u) => !u.manifestation && sheetFor(book, u)?.role === 'Hero')
  const manifestations = alive.filter((u) => u.manifestation)
  const others = alive.filter((u) => !u.manifestation && sheetFor(book, u)?.role !== 'Hero')
  const gone = game.units.filter((u) => u.destroyed)
  const card = (unit: AosGameUnit) => (
    <UnitCard
      key={unit.id}
      game={game}
      unit={unit}
      list={list}
      book={book}
      onChange={(c) => onChange(unit.id, c)}
      onBuff={() => onPick({ kind: 'buff', unitId: unit.id })}
      onRemoveBuff={(id) => onUpdate(removeBuff(game, unit.id, id))}
      onBanish={() => onUpdate(banish(game, unit.id))}
    />
  )
  return (
    <>
      {(
        [
          ['Heroes', heroes],
          ['Units', others],
          ['Manifestations', manifestations],
        ] as const
      ).map(([heading, units]) =>
        units.length === 0 ? null : (
          <section key={heading}>
            <h3 className="aosgame__group">{heading}</h3>
            <ul className="units">{units.map(card)}</ul>
          </section>
        ),
      )}
      {gone.length > 0 && (
        <details className="aosgame__gone">
          <summary className="tap">Destroyed ({gone.length})</summary>
          <ul className="units">{gone.map(card)}</ul>
        </details>
      )}
    </>
  )
}

/**
 * A unit as the 40k game shows one: its role's stripe, the stat line with what
 * the rules change, models or health, what is on it as chips, and one line of
 * quick buttons. "More…" holds the rest — healing, Charged, buffs, weapons, rules.
 */
function UnitCard({
  game,
  unit,
  list,
  book,
  onChange,
  onBuff,
  onRemoveBuff,
  onBanish,
}: {
  game: Game
  unit: AosGameUnit
  list: AosList
  book: AosBook
  onChange: (c: Partial<AosGameUnit>) => void
  onBuff: () => void
  onRemoveBuff: (id: string) => void
  onBanish: () => void
}) {
  const [open, setOpen] = useState(false)
  const sheet = sheetFor(book, unit)
  const view = unitView(game, unit, book, list)
  const carried = enhancementsOf(list, book, unit.id)
  const health = Number(sheet?.stats[0]?.w ?? 1)
  const single = unit.modelsMax === 1
  const rows = (kind: 'ranged' | 'melee') => (sheet?.weapons ?? []).filter((w) => w.kind === kind).map((profile) => ({ profile, count: unit.models }))
  const hurt = () =>
    single
      ? onChange({ damage: Math.min(health, unit.damage + 1), destroyed: unit.damage + 1 >= health })
      : onChange({ models: Math.max(0, unit.models - 1), destroyed: unit.models - 1 <= 0 })
  const heal = () =>
    single ? onChange({ damage: Math.max(0, unit.damage - 1), destroyed: false }) : onChange({ models: Math.min(unit.modelsMax, unit.models + 1), destroyed: false })
  return (
    <li className={`units__item unit role-stripe role--${roleKey(sheet?.role)} ${unit.destroyed ? 'unit--dead' : ''}`}>
      <div className="unit__body">
        <button className="units__main" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="units__name">
            {unit.name}
            {unit.reinforced && <span className="chip">Reinforced</span>}
            {carried.map((a) => (
              <span key={a.id} className="chip chip--mark" title="Enhancement">
                ✦ {a.name}
              </span>
            ))}
            {unit.destroyed && <span className="chip chip--error">✕ Destroyed</span>}
          </span>
          {sheet && !unit.destroyed && <StatStrip stats={sheet.stats} game="aos" mods={view.mods} {...(single ? { wounds: { current: health - unit.damage, total: health } } : {})} />}
          <span className="unit__stats">
            {single ? (
              <span>
                <strong>{health - unit.damage}</strong>/{health} health
              </span>
            ) : (
              <span>
                <strong>{unit.models}</strong>/{unit.modelsMax} models
              </span>
            )}
          </span>
          {(unit.buffs.length > 0 || view.notes.length > 0 || unit.charged) && (
            // What is on the unit stays in sight; taking it off is under "More…".
            <span className="unit__chips">
              {unit.charged && <span className="chip chip--status">Charged</span>}
              {unit.buffs.map((buff) => (
                <span key={buff.id} className="chip chip--mark" title={`${buff.source} · ${DURATION_LABELS[buff.duration]}`}>
                  {buffLabel(buff)}
                </span>
              ))}
              {view.notes.map((note) => (
                <span key={note} className="chip">
                  {note}
                </span>
              ))}
            </span>
          )}
        </button>

        {!unit.destroyed && (
          <div className="unit__quick">
            <button className="button button--quiet" onClick={hurt} aria-label={`${unit.name}: ${single ? 'one damage' : 'one model slain'}`}>
              {single ? (
                <>
                  −1 W <span className="muted unit__quickWho">{health - unit.damage}/{health}</span>
                </>
              ) : (
                <>
                  −1 <span className="muted unit__quickWho">model</span>
                </>
              )}
            </button>
            <button className="button button--quiet" onClick={() => setOpen((o) => !o)}>
              {open ? 'Less' : 'More…'}
            </button>
          </div>
        )}

        {open && (
          <div className="unit__more">
            <div className="unit__chips unit__toggles">
              <button className="chip chip--button" onClick={heal} aria-label={`${unit.name}: ${single ? 'heal one' : 'one model back'}`}>
                {single ? '+1 W' : '+1 model'}
              </button>
              <button className={`chip chip--button ${unit.charged ? 'chip--on' : ''}`} aria-pressed={unit.charged} onClick={() => onChange({ charged: !unit.charged })}>
                Charged
              </button>
              <button className="chip chip--button" onClick={onBuff}>
                + Buff
              </button>
              {view.situations.map((s) => {
                const on = unit.situations.includes(s.rule)
                return (
                  <button
                    key={s.rule}
                    className={`chip chip--button ${on ? 'chip--on' : ''}`}
                    aria-pressed={on}
                    title={s.when}
                    onClick={() => onChange({ situations: on ? unit.situations.filter((x) => x !== s.rule) : [...unit.situations, s.rule] })}
                  >
                    {s.rule}: in range
                  </button>
                )
              })}
              {unit.manifestation && (
                <button className="chip chip--button" onClick={onBanish}>
                  Banish
                </button>
              )}
            </div>
            {unit.buffs.length > 0 && (
              <ul className="pills">
                {unit.buffs.map((buff) => (
                  <li key={buff.id} className="pill pill--buff">
                    <span>
                      {buffLabel(buff)} <span className="pill__when">· {buff.source} · {DURATION_LABELS[buff.duration]}</span>
                    </span>
                    <button className="pill__x" aria-label={`Remove ${buffLabel(buff)}`} onClick={() => onRemoveBuff(buff.id)}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {sheet && (
              <>
                <WeaponTable title="Ranged weapons" rows={rows('ranged')} game="aos" mods={view.mods} grants={view.grants} />
                <WeaponTable title="Melee weapons" rows={rows('melee')} game="aos" mods={view.mods} grants={view.grants} />
                {view.mods.filter((m) => m.target === 'unit').length > 0 && <ModList mods={view.mods.filter((m) => m.target === 'unit')} />}
                <Rules abilities={[...sheet.abilities, ...carried]} />
              </>
            )}
          </div>
        )}
      </div>
    </li>
  )
}

function buffLabel(buff: AosBuff): string {
  return `${buff.choice ?? buff.rule}${buff.thresholds?.length ? ` (${buff.thresholds.join(', ')})` : ''}`
}

function Rules({ abilities }: { abilities: readonly Ability[] }) {
  return (
    <dl className="sheet__abilities">
      {abilities.map((a) => (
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
  )
}

// --- pickers ---------------------------------------------------------------------------

/** The buffs a unit can take, by where they come from; a rule with a stronger roll asks which was reached. */
function BuffPicker({ options, onPick }: { options: BuffOption[]; onPick: (o: BuffOption, x: { thresholds?: string[] }) => void }) {
  const [chosen, setChosen] = useState<BuffOption | null>(null)
  if (chosen) return <Thresholds option={chosen} onDone={(thresholds) => onPick(chosen, { thresholds })} onBack={() => setChosen(null)} />
  if (options.length === 0) return <p className="muted">Nothing in this army buffs this unit.</p>
  const sources = [...new Set(options.map((o) => o.source))]
  return (
    <>
      {sources.map((source) => (
        <div key={source}>
          <p className="bsheet__source">{source}</p>
          <ul className="bsheet__options">
            {options
              .filter((o) => o.source === source)
              .map((o) => (
                <li key={o.key}>
                  <button className="bsheet__option tap" onClick={() => (o.thresholds.length > 0 ? setChosen(o) : onPick(o, {}))}>
                    <span>{o.label}</span>
                    <span className="muted">{DURATION_LABELS[o.duration]}</span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </>
  )
}

function Thresholds({ option, onDone, onBack }: { option: BuffOption; onDone: (t: string[]) => void; onBack?: () => void }) {
  const [reached, setReached] = useState<string[]>([])
  return (
    <>
      <p>
        <strong>{option.label}</strong> — what was rolled?
      </p>
      {option.thresholds.map((t) => (
        <label key={t} className="aosgame__check">
          <input type="checkbox" checked={reached.includes(t)} onChange={(e) => setReached(e.target.checked ? [...reached, t] : reached.filter((x) => x !== t))} />
          {t} or more
        </label>
      ))}
      <div className="bsheet__actions">
        {onBack && (
          <button className="button button--quiet" onClick={onBack}>
            Back
          </button>
        )}
        <button className="button" onClick={() => onDone(reached)}>
          Put it on
        </button>
      </div>
    </>
  )
}

/** Which unit a spell, prayer or command goes on. */
function TargetPicker({ units, option, onPick }: { units: AosGameUnit[]; option: BuffOption; onPick: (unitId: string, o: { thresholds?: string[] }) => void }) {
  const [unitId, setUnitId] = useState<string | null>(null)
  if (unitId && option.thresholds.length > 0) return <Thresholds option={option} onDone={(thresholds) => onPick(unitId, { thresholds })} onBack={() => setUnitId(null)} />
  return (
    <ul className="bsheet__options">
      {units.map((u) => (
        <li key={u.id}>
          <button className="bsheet__option tap" onClick={() => (option.thresholds.length > 0 ? setUnitId(u.id) : onPick(u.id, {}))}>
            <span>{u.name}</span>
            <span className="muted">{u.modelsMax === 1 ? 'hero / single' : `${u.models} models`}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

// --- magic ------------------------------------------------------------------------------

function MagicTab({ options, onCast, onSummon }: { options: MagicOption[]; onCast: (m: MagicOption) => void; onSummon: (s: Datasheet) => void }) {
  if (options.length === 0) return <p className="muted">This army knows no spells or prayers. Pick lores in the list.</p>
  return (
    <>
      {(
        [
          // A rule that sets up a manifestation is with the manifestations, spell or prayer.
          ['Spells', options.filter((o) => o.kind === 'spell' && o.summons.length === 0)],
          ['Prayers', options.filter((o) => o.kind === 'prayer' && o.summons.length === 0)],
          ['Manifestations', options.filter((o) => o.summons.length > 0)],
        ] as const
      ).map(([heading, here]) => {
        if (here.length === 0) return null
        return (
          <section key={heading} className="aosgame__magic">
            <h3 className="aosgame__group">{heading}</h3>
            {here.map((m) => (
              <article key={`${m.source}:${m.ability.id}`} className="ucard">
                <details>
                  <summary className="rulerow tap">
                    <span className="rulerow__name">{m.ability.name}</span>
                    {m.ability.value !== undefined && (
                      <span className="ucard__tag">
                        {m.kind === 'spell' ? 'cast' : 'chant'} {m.ability.value}
                      </span>
                    )}
                    <span className="rulerow__who muted">
                      {m.source}
                      {m.casters.length > 0 ? ` · ${m.casters.join(', ')}` : ' · nobody alive can use it'}
                    </span>
                  </summary>
                  <Marked text={m.ability.text} />
                </details>
                {(m.buff || m.summons.length > 0) && (
                  <div className="ucard__actions">
                    {m.buff && (
                      <button className="chipbtn chipbtn--add" onClick={() => onCast(m)}>
                        On a unit…
                      </button>
                    )}
                    {m.summons.map((s) => (
                      <button key={s.id} className="chipbtn chipbtn--add" onClick={() => onSummon(s)}>
                        Summon {s.name}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </section>
        )
      })}
    </>
  )
}

// --- commands ---------------------------------------------------------------------------

function CommandsTab({ game, list, book, onUse, onLoad }: { game: Game; list: AosList; book: AosBook; onUse: (a: Ability) => void; onLoad: () => Promise<void> }) {
  const [loading, setLoading] = useState<string | null>(null)
  const options = commandOptions(game, list, book)
  if (options.length === 0)
    return (
      <div className="ucard">
        <p>The core rules' commands (Rally, All-out Attack, Redeploy…) are not on this device yet.</p>
        <button
          className="button"
          disabled={loading === 'busy'}
          onClick={async () => {
            setLoading('busy')
            try {
              await onLoad()
              setLoading(null)
            } catch (e) {
              setLoading(e instanceof Error ? e.message : String(e))
            }
          }}
        >
          {loading === 'busy' ? 'Loading…' : 'Load the commands'}
        </button>
        {loading && loading !== 'busy' && <p className="issues__item issues__item--error">{loading}</p>}
      </div>
    )
  const now = options.filter((o) => o.now)
  const later = options.filter((o) => !o.now)
  const row = (o: (typeof options)[number]) => (
    <article key={o.ability.id} className={`ucard${o.used ? ' ucard--used' : ''}`}>
      <div className="rulerow">
        <details className="rulerow__text">
          <summary className="tap">
            <span className="rulerow__name">{o.ability.name}</span>
            <span className="ucard__tag">{o.cost} CP</span>
            <span className="rulerow__who muted">{o.ability.timing}</span>
          </summary>
          <Marked text={o.ability.text} />
        </details>
        <button className="button rulerow__use" disabled={o.used || game.commandPoints < o.cost} onClick={() => onUse(o.ability)}>
          {o.used ? 'Used' : `Use −${o.cost}`}
        </button>
      </div>
    </article>
  )
  return (
    <>
      <p className="muted">Commands cost command points. Each one can be used once per phase by the army, and a unit can use one command per phase.</p>
      <h3 className="aosgame__group">Now</h3>
      {now.length === 0 ? <p className="muted">None for this phase.</p> : now.map(row)}
      {later.length > 0 && <h3 className="aosgame__group">Other phases</h3>}
      {later.map(row)}
    </>
  )
}

// --- army -------------------------------------------------------------------------------

function ArmyTab({ game, list, book, onChange, unitName }: { game: Game; list: AosList; book: AosBook; onChange: (g: Game) => void; unitName: (id: string) => string }) {
  const states = armyStates(list, book)
  const gifts = list.enhancements.flatMap((e) => enhancementsOf(list, book, e.unitId).filter((a) => a.name === e.name).map((a) => ({ a, bearer: unitName(e.unitId) })))
  return (
    <>
      {states.map(({ ability, choices }) => {
        const used = game.counters[ability.name] ?? 0
        return (
          <section key={ability.id} className="ucard">
            <h3>{ability.name}</h3>
            <div className="aosgame__counter">
              <span>Used this battle</span>
              <button className="aosbar__step tap" aria-label={`${ability.name}: one use fewer`} onClick={() => onChange({ ...game, counters: { ...game.counters, [ability.name]: Math.max(0, used - 1) } })}>
                −
              </button>
              <strong>{used}</strong>
              <button className="aosbar__step tap" aria-label={`${ability.name}: one use more`} onClick={() => onChange({ ...game, counters: { ...game.counters, [ability.name]: used + 1 } })}>
                +
              </button>
            </div>
            <p className="muted">Switched on for every unit until switched off. Switching one on counts a use.</p>
            <ul className="aosgame__choices">
              {choices.map((choice) => {
                const key = `${ability.name}::${choice}`
                const on = game.active.includes(key)
                return (
                  <li key={choice}>
                    <button
                      className={`chipbtn aosgame__choice${on ? ' chipbtn--on' : ''}`}
                      aria-pressed={on}
                      onClick={() =>
                        onChange({
                          ...game,
                          active: on ? game.active.filter((k) => k !== key) : [...game.active, key],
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
      {gifts.length > 0 && (
        <section className="ucard">
          <h3>Enhancements</h3>
          <dl className="sheet__abilities">
            {gifts.map(({ a, bearer }) => (
              <div key={a.id}>
                <dt>
                  ✦ {a.name} <span className="muted">— {bearer}</span> <AbilityChips ability={a} />
                </dt>
                <dd>
                  <Marked text={a.text} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {states.length === 0 && gifts.length === 0 && <p className="muted">No army-wide options or enhancements in this list.</p>}
    </>
  )
}

// --- battleplan, victory points, battle tactics ------------------------------------------------

function PlanTab({ game, list, battlepack, onChange }: { game: Game; list: AosList; battlepack: ReturnType<typeof useBattlepack>; onChange: (g: Game) => void }) {
  const { pack } = battlepack
  const vp = game.victoryPoints ?? { mine: 0, theirs: 0 }
  const plan = pack?.battleplans.find((p) => p.id === game.battleplanId)
  const ids = gameCardIds(game, list)
  const cards = cardsOf(ids, pack ?? null)
  const completed = (game.tacticsDone ?? []).length
  // The plans grouped by the page's own table label ("Battleplan 1 (Table 1)" → "Table 1").
  const groups = new Map<string, NonNullable<typeof pack>['battleplans']>()
  for (const p of pack?.battleplans ?? []) {
    const group = /\(([^)]+)\)/.exec(p.label)?.[1] ?? 'Battleplans'
    groups.set(group, [...(groups.get(group) ?? []), p])
  }
  const side = (who: 'mine' | 'theirs', label: string) => (
    <div className="bpack__side">
      <span>{label}</span>
      <strong>{vp[who]}</strong>
      <div className="bpack__steps">
        <button className="aosbar__step tap" aria-label={`${label}: one victory point fewer`} onClick={() => onChange(addPoints(game, who, -1))}>
          −
        </button>
        <button className="aosbar__step tap" aria-label={`${label}: one victory point more`} onClick={() => onChange(addPoints(game, who, 1))}>
          +
        </button>
      </div>
    </div>
  )
  return (
    <>
      <section className="ucard">
        <h3>Victory points</h3>
        <div className="bpack__score">
          {side('mine', 'You')}
          {side('theirs', game.opponentName || 'Opponent')}
        </div>
        <p className="muted">
          Battle tactics completed: {completed}. A tie on points goes to whoever completed more.
          {game.seizedRound === game.round && game.turn === 'mine' && ' You seized the initiative: no battle tactics this turn.'}
        </p>
      </section>

      <section className="ucard">
        <h3>Battleplan</h3>
        {pack && pack.battleplans.length > 0 && (
          <label className="aoslist__choice">
            <select aria-label="Battleplan" value={game.battleplanId ?? ''} onChange={(e) => onChange(setBattleplan(game, e.target.value))}>
              <option value="">Not picked</option>
              {[...groups].map(([group, plans]) => (
                <optgroup key={group} label={group}>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        {plan && <BattleplanBody plan={plan} />}
        {game.battleplanId && !plan && pack && <p className="data__warn">The battleplan picked is not in this season's battlepack.</p>}
      </section>

      {cards.map((card) => {
        const state = tacticState(game, card)
        const done = tiersDone(game, card.id)
        return (
          <section key={card.id} className="ucard">
            <h3>
              {card.name} <span className="muted">· {done}/{card.tactics.length}</span>
            </h3>
            <TacticsCardBody
              card={card}
              done={done}
              action={
                <div className="bpack__complete">
                  <button className="button" disabled={!state.can} onClick={() => onChange(completeTactic(game, card))}>
                    Completed (+{card.tactics[done]?.points} VP)
                  </button>
                  {!state.can && <span className="muted">{state.why}</span>}
                </div>
              }
            />
            {done > 0 && (
              <button className="button button--quiet" onClick={() => onChange(undoTactic(game, card.id))}>
                Undo last ({card.tactics[done - 1]?.name})
              </button>
            )}
          </section>
        )
      })}
      {pack && ids.length === 0 && (
        <p className="muted">
          This list takes no battle tactics cards. Pick up to 2 in the list builder (<Link to={`/aos/${list.id}`}>edit the list</Link>); a game already
          started keeps the cards it began with.
        </p>
      )}
      {ids.length > cards.length && pack && <p className="data__warn">A card this game plays is not in this season's battlepack.</p>}
      <PackSource {...battlepack} />
    </>
  )
}

// --- this phase -----------------------------------------------------------------------------

function PhaseTab({ cues, phase }: { cues: ReturnType<typeof phaseCues>; phase: string }) {
  if (cues.length === 0) return <p className="muted">Nothing of your army's to use in the {phase.toLowerCase()}.</p>
  return (
    <>
      {cues.map((cue) => (
        <article key={`${cue.who}:${cue.ability.name}`} className="ucard">
          <details>
            <summary className="rulerow tap">
              <span className="rulerow__name">{cue.ability.name}</span>
              <span className="rulerow__who muted">
                {cue.who} · {cue.ability.timing}
              </span>
            </summary>
            <Marked text={cue.ability.text} />
          </details>
        </article>
      ))}
    </>
  )
}
