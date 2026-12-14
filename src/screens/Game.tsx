import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ask } from '@/app/dialogs'
import { Link, useParams } from 'react-router-dom'
import { getCatalogue } from '@/data/worker/client'
import type { CatalogueRecord } from '@/data/db'
import { apply, isBattleOver, type GameAction } from '@/play/actions'
import { getGame, saveGame } from '@/play/store'
import { useWakeLock } from '@/play/useWakeLock'
import {
  LAST_ROUND,
  PHASE_LABELS,
  STATUS_LABELS,
  defaultCasualtyGroup,
  inReserves,
  modelsAlive,
  modelsTotal,
  unitsToTest,
  totalVp,
  type Game as GameModel,
  type GameUnit,
  type Side,
  type UnitStatus,
} from '@/play/types'
import { GameUnitSheet } from './GameUnitSheet'
import { GameMission } from './GameMission'
import { GameReminders } from './GameReminders'
import { getOverrides, getRemindersEnabled, setRemindersEnabled } from '@/reminders/store'
import type { ReminderOverride } from '@/reminders/types'
import { getMissionDeck } from '@/missions/store'
import type { MissionDeck } from '@/missions/types'
import { getStratagemSet } from '@/stratagems/store'
import type { StratagemSet } from '@/stratagems/types'
import type { Datasheet, ParsedCatalogue } from '@/data/model'
import { discoverMarks, type Mark } from '@/play/marks'
import { attachedFamily, effectsForUnit } from '@/play/unitEffects'
import { hostOf, livingModels, startingStrength, wholeUnitOf } from '@/play/attached'
import { roleKey } from '@/roster/roles'
import { scrollParent } from './scrollToTop'
import { remindersForGame, showsNow } from '@/reminders/derive'
import { appliesNow, forDetachment } from '@/stratagems/select'
import { GameStratagems } from './GameStratagems'
import { StatStrip } from './StatStrip'
import './Rosters.css'
import './Game.css'
import './Units.css'

/** The parts of the game screen, one at a time. */
type GameTab = 'turn' | 'cues' | 'mission' | 'strats' | 'army'

const STATUSES: UnitStatus[] = [
  'battleShocked',
  'advanced',
  'fellBack',
  'charged',
  'arrived',
  'reserves',
  'deepStrike',
  'embarked',
]

/**
 * The table screen (spec §6.2–6.3): round and phase tracker, CP/VP for both
 * players, and the army view with per-model wound tracking. Every change goes
 * through `apply`, so undo and the log come for free.
 */
export function Game() {
  const { gameId } = useParams<{ gameId: string }>()
  const [game, setGame] = useState<GameModel | null>(null)
  const [catalogue, setCatalogue] = useState<CatalogueRecord | null>(null)
  const [openUnit, setOpenUnit] = useState<string | null>(null)
  const [showLog, setShowLog] = useState(false)
  const [deck, setDeck] = useState<MissionDeck | null>(null)
  const [overrides, setOverrides] = useState<Map<string, ReminderOverride>>(new Map())
  const [remindersOn, setRemindersOn] = useState(true)
  const [stratagemSet, setStratagemSet] = useState<StratagemSet | null>(null)
  const [tab, setTab] = useState<GameTab>('army')
  const shell = useRef<HTMLElement>(null)
  /** Where the army list was when a unit was opened, so closing it comes back there. */
  const listScroll = useRef<number | null>(null)

  useEffect(() => {
    if (!gameId) return
    void getGame(gameId).then(async (g) => {
      setGame(g ?? null)
      if (g) setCatalogue((await getCatalogue(g.catalogueId)) ?? null)
      if (g?.mission) setDeck((await getMissionDeck()) ?? null)
    })
    void getOverrides().then(setOverrides)
    void getRemindersEnabled().then(setRemindersOn)
    void getStratagemSet().then((s) => setStratagemSet(s ?? null))
  }, [gameId])

  const toggleReminders = useCallback(() => {
    setRemindersOn((on) => {
      void setRemindersEnabled(!on)
      return !on
    })
  }, [])

  useWakeLock(game?.status === 'active')

  const dispatch = useCallback((action: GameAction) => {
    setGame((current) => {
      if (!current) return current
      const next = apply(current, action)
      if (next !== current) void saveGame(next)
      return next
    })
  }, [])

  // Opening a unit swaps the whole screen, so the list's scroll position is
  // remembered by hand: coming back to the top of a twenty-unit army after
  // every look at a datasheet is the kind of thing that loses a turn.
  const openUnitSheet = useCallback((id: string) => {
    listScroll.current = scrollParent(shell.current)?.scrollTop ?? 0
    setOpenUnit(id)
  }, [])

  useLayoutEffect(() => {
    if (openUnit !== null || listScroll.current === null) return
    const scroller = scrollParent(shell.current)
    if (scroller) scroller.scrollTop = listScroll.current
    listScroll.current = null
  }, [openUnit])

  const sheets = useMemo(
    () => new Map((catalogue?.parsed.datasheets ?? []).map((d) => [d.id, d])),
    [catalogue],
  )
  // The states the installed data names, found once: every card asks which of
  // them it is in, and what they do to its numbers.
  const marks = useMemo(() => (catalogue ? discoverMarks(catalogue.parsed) : []), [catalogue])

  if (!game) return <p>Loading…</p>

  if (openUnit) {
    const unit = game.units.find((u) => u.id === openUnit)
    if (unit) {
      return (
        <GameUnitSheet
          game={game}
          unit={unit}
          sheets={sheets}
          catalogue={catalogue?.parsed}
          stratagems={stratagemSet ? forDetachment(stratagemSet.stratagems, game.detachmentNames) : []}
          dispatch={dispatch}
          onBack={() => setOpenUnit(null)}
        />
      )
    }
  }

  if (game.status === 'finished') return <Summary game={game} dispatch={dispatch} />

  // A character stands with its bodyguard only while the bodyguard is on the
  // table (see play/attached.ts): when it falls, the character becomes a unit
  // of its own — its own card, free to embark — and returns with it if the
  // bodyguard is restored.
  const leadersOf = new Map<string, GameUnit[]>()
  for (const unit of game.units) {
    const host = hostOf(unit, game.units)
    if (!host) continue
    leadersOf.set(host.id, [...(leadersOf.get(host.id) ?? []), unit])
  }
  const exists = (id: string | undefined) => Boolean(id) && game.units.some((t) => t.id === id)
  const passengersOf = new Map<string, GameUnit[]>()
  for (const unit of game.units) {
    if (!unit.embarkedIn || !exists(unit.embarkedIn) || hostOf(unit, game.units)) continue
    passengersOf.set(unit.embarkedIn, [...(passengersOf.get(unit.embarkedIn) ?? []), unit])
  }
  // Leaders ride with their unit; embarked units ride inside their transport.
  const topLevel = game.units.filter(
    (u) => !hostOf(u, game.units) && !(u.embarkedIn && exists(u.embarkedIn)),
  )
  const over = isBattleOver(game)

  const renderUnit = (unit: GameUnit, leader = false) => (
    <>
      <UnitCard
        unit={unit}
        sheet={sheets.get(unit.entryId)}
        game={game}
        catalogue={catalogue?.parsed}
        marks={marks}
        sheets={sheets}
        dispatch={dispatch}
        onOpen={() => openUnitSheet(unit.id)}
        leader={leader}
      />
      {(leadersOf.get(unit.id) ?? []).map((l) => (
        <div key={l.id} className={`unit__leader role-stripe role--${roleKey(sheets.get(l.entryId)?.role)} ${l.destroyed ? 'unit--dead' : ''}`}>
          <UnitCard
            unit={l}
            sheet={sheets.get(l.entryId)}
            game={game}
            catalogue={catalogue?.parsed}
            marks={marks}
            sheets={sheets}
            dispatch={dispatch}
            onOpen={() => openUnitSheet(l.id)}
            leader
          />
        </div>
      ))}
    </>
  )

  // One screenful at a time. A game screen that is tracker, score, cues,
  // mission, stratagems and then twenty units is five thousand pixels on a
  // phone, and the thing you need is always the one you are not looking at.
  // Each part is a tab; the round, the phase and Next ride the top edge so the
  // turn can be moved on from any of them.
  const cuesNow = catalogue
    ? remindersForGame(game, catalogue.parsed, overrides).filter((r) => showsNow(r, game)).length
    : 0
  const stratsNow = stratagemSet
    ? forDetachment(stratagemSet.stratagems, game.detachmentNames).filter((s) =>
        appliesNow(s, game.phase, game.turn),
      ).length
    : 0
  const shockTests =
    game.turn === 'me' && game.phase === 'command'
      ? unitsToTest(game.units).length
      : 0
  const standing = game.units.filter((u) => !u.destroyed).length
  // The owner's order: the army first, then the turn, the mission, stratagems and cues.
  const tabs: { id: GameTab; label: string; count?: number; alert?: boolean }[] = [
    { id: 'army', label: 'Army', count: standing },
    { id: 'turn', label: 'Turn', ...(shockTests > 0 ? { count: shockTests, alert: true } : {}) },
    ...(game.mission && deck ? [{ id: 'mission' as GameTab, label: 'Mission' }] : []),
    ...(stratagemSet ? [{ id: 'strats' as GameTab, label: 'Strats', count: stratsNow }] : []),
    ...(catalogue ? [{ id: 'cues' as GameTab, label: 'Cues', ...(remindersOn ? { count: cuesNow } : {}) }] : []),
  ]
  const shown: GameTab = tabs.some((t) => t.id === tab) ? tab : 'army'
  const switchTab = (next: GameTab) => {
    setTab(next)
    const scroller = scrollParent(shell.current)
    if (scroller) scroller.scrollTop = 0
  }

  return (
    <section className="game" ref={shell}>
      <div className="gametabs">
        <div className="gametabs__row">
          {/* Leaving the game is at the foot of the page, far from Next. */}
          <button
            className="gametabs__phase"
            onClick={() => switchTab('turn')}
            aria-label="Show the battle round and phase"
          >
            <span className="gametabs__round">
              Round {Math.min(game.round, LAST_ROUND)}/{LAST_ROUND} · {game.turn === 'me' ? 'your turn' : `${game.opponentName}'s turn`}
            </span>
            <strong>{PHASE_LABELS[game.phase]} phase</strong>
          </button>
          {over ? (
            <button className="button gametabs__next" onClick={() => dispatch({ type: 'endGame' })}>
              End game
            </button>
          ) : (
            <button className="button gametabs__next" onClick={() => dispatch({ type: 'nextPhase' })} aria-label="Next phase">
              Next ›
            </button>
          )}
        </div>
        <div className="gametabs__tabs" role="tablist" aria-label="Parts of the game screen">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              className="gametabs__tab"
              aria-selected={shown === t.id}
              onClick={() => switchTab(t.id)}
            >
              {t.label}
              {t.count !== undefined && (
                <span className={`gametabs__count ${t.alert ? 'gametabs__count--alert' : ''} ${t.count === 0 ? 'gametabs__count--zero' : ''}`}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {shown === 'turn' && (
        <>
          <header className="game__head">
            <div>
              <h2>
                {game.rosterName} <span className="muted">vs {game.opponentName}</span>
              </h2>
              <p className="muted game__meta">
                {game.factionName}
                {game.detachmentNames.length > 0 ? ` · ${game.detachmentNames.join(' + ')}` : ''}
                {game.startedIllegal ? ' · started with validation errors' : ''}
              </p>
            </div>
          </header>

          <div id="game-turn" className={`tracker ${game.turn === 'me' ? 'tracker--me' : 'tracker--them'}`}>
            <div className="tracker__round">
              <span className="tracker__label">Battle round</span>
              <strong>
                {Math.min(game.round, LAST_ROUND)} / {LAST_ROUND}
              </strong>
            </div>
            <div className="tracker__phase">
              <span className="tracker__label">{game.turn === 'me' ? 'Your turn' : `${game.opponentName}'s turn`}</span>
              <strong>{PHASE_LABELS[game.phase]} phase</strong>
            </div>
            <div className="tracker__nav">
              <button
                className="button button--quiet tracker__btn"
                onClick={() => dispatch({ type: 'prevPhase' })}
                disabled={game.round === 1 && game.turn === game.firstTurn && game.phase === 'command'}
                aria-label="Previous phase"
              >
                ‹ Prev
              </button>
              {over ? (
                <button className="button tracker__btn" onClick={() => dispatch({ type: 'endGame' })}>
                  End game
                </button>
              ) : (
                <button className="button tracker__btn" onClick={() => dispatch({ type: 'nextPhase' })} aria-label="Next phase">
                  Next ›
                </button>
              )}
              {/* A whole turn at a time, for the turns where nothing of yours
                  happens: five taps to hand the turn over is four too many. */}
              <button
                className="button button--quiet tracker__btn tracker__btn--turn"
                onClick={() => dispatch({ type: 'prevTurn' })}
                disabled={game.round === 1 && game.turn === game.firstTurn && game.phase === 'command'}
                aria-label="Back to the start of the turn"
              >
                ‹‹ Turn
              </button>
              <button
                className="button button--quiet tracker__btn tracker__btn--turn"
                onClick={() => dispatch({ type: 'nextTurn' })}
                disabled={over}
                aria-label="Skip to the next turn"
              >
                Turn ››
              </button>
            </div>
          </div>

          {catalogue && <BattleShockStep game={game} sheets={sheets} dispatch={dispatch} />}

          <div className="score">
            <ScoreColumn label="You" side="me" game={game} dispatch={dispatch} />
            <ScoreColumn label={game.opponentName} side="opponent" game={game} dispatch={dispatch} />
          </div>

          <div className="rosters__controls game__tools">
            <button
              className="button button--quiet"
              disabled={game.undo.length === 0}
              onClick={() => dispatch({ type: 'undo' })}
            >
              ↶ Undo
            </button>
            <button className="button button--quiet" onClick={() => setShowLog((s) => !s)}>
              {showLog ? 'Hide log' : `Log (${game.log.length})`}
            </button>
            {!over && (
              <button
                className="button button--quiet"
                onClick={() => {
                  void ask({ title: 'End the game now and record the result?', confirmLabel: 'End game' }).then((yes) => {
                    if (yes) dispatch({ type: 'endGame' })
                  })
                }}
              >
                End game
              </button>
            )}
          </div>

          {showLog && (
            <ol className="log">
              {[...game.log].reverse().map((entry, i) => (
                <li key={i}>
                  <span className="muted">
                    R{entry.round} {PHASE_LABELS[entry.phase].slice(0, 3)}
                  </span>{' '}
                  {entry.text}
                </li>
              ))}
            </ol>
          )}
        </>
      )}

      {shown === 'cues' && catalogue && (
        <GameReminders
          anchorId="game-reminders"
          game={game}
          catalogue={catalogue.parsed}
          overrides={overrides}
          enabled={remindersOn}
          onToggleEnabled={toggleReminders}
          dispatch={dispatch}
        />
      )}

      {shown === 'mission' && game.mission && deck && (
        <>
          <h3 id="game-mission" className="play__heading">Mission</h3>
          <GameMission game={game} deck={deck} dispatch={dispatch} />
        </>
      )}

      {shown === 'strats' && (
        <GameStratagems game={game} set={stratagemSet} dispatch={dispatch} anchorId="game-strats" />
      )}

      {shown === 'army' && (
        <>
          <h3 id="game-army" className="play__heading">
            Army{' '}
            <span className="muted">
              — {standing} of {game.units.length} units standing
            </span>
          </h3>
          <ul className="units">
            {topLevel.map((unit) => (
              <li
                key={unit.id}
                className={`units__item unit role-stripe role--${roleKey(sheets.get(unit.entryId)?.role)} ${unit.destroyed ? 'unit--dead' : ''}`}
              >
                {renderUnit(unit)}
                {(passengersOf.get(unit.id) ?? []).map((passenger) => (
                  <div key={passenger.id} className={`unit__leader unit__passenger ${passenger.destroyed ? 'unit--dead' : ''}`}>
                    <p className="muted unit__aboard">Embarked</p>
                    {renderUnit(passenger)}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="game__leave">
        <Link className="button button--quiet tap" to="/play">
          ‹ All games
        </Link>
      </p>
    </section>
  )
}

function ScoreColumn({
  label,
  side,
  game,
  dispatch,
}: {
  label: string
  side: Side
  game: GameModel
  dispatch: (action: GameAction) => void
}) {
  const score = game[side]
  return (
    <div className={`score__col ${game.turn === side ? 'score__col--active' : ''}`}>
      <h3>{label}</h3>
      <Counter
        label="CP"
        value={score.cp}
        onChange={(delta) => dispatch({ type: 'adjustCp', side, delta })}
      />
      <Counter
        label="Primary"
        value={score.vpPrimary}
        onChange={(delta) => dispatch({ type: 'adjustVp', side, kind: 'primary', delta })}
      />
      <Counter
        label="Secondary"
        value={score.vpSecondary}
        onChange={(delta) => dispatch({ type: 'adjustVp', side, kind: 'secondary', delta })}
      />
      <p className="score__total">
        <span className="tracker__label">Total VP</span>
        <strong>{totalVp(score)}</strong>
      </p>
    </div>
  )
}

function Counter({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (delta: number) => void
}) {
  return (
    <div className="counter">
      <span className="counter__label">{label}</span>
      <div className="stepper">
        <button aria-label={`${label} minus one`} onClick={() => onChange(-1)}>
          −
        </button>
        <span className="stepper__value">{value}</span>
        <button aria-label={`${label} plus one`} onClick={() => onChange(1)}>
          +
        </button>
      </div>
    </div>
  )
}

/**
 * The Battle-shock step of your Command phase (11e Core Rules): units below
 * half-strength, and units already Battle-shocked, take a Battle-shock test.
 * Listed with their Leadership so the roll needs no datasheet lookup; tapping
 * records the result as the unit's status.
 */
function BattleShockStep({
  game,
  sheets,
  dispatch,
}: {
  game: GameModel
  sheets: Map<string, Datasheet>
  dispatch: (action: GameAction) => void
}) {
  if (game.turn !== 'me' || game.phase !== 'command') return null
  const testing = unitsToTest(game.units)
  return (
    <section className="shock" aria-label="Battle-shock step">
      <h3 className="play__heading">
        Battle-shock step{' '}
        <span className="muted">— {testing.length === 0 ? 'no tests this turn' : `${testing.length} to test`}</span>
      </h3>
      {testing.length > 0 && (
        <ul className="shock__list">
          {testing.map((u) => {
            // An attached unit is tested as one: its characters stand with it.
            const family = wholeUnitOf(u, game.units, true)
            const shocked = family.some((m) => m.statuses.includes('battleShocked'))
            const ld = sheets.get(u.entryId)?.stats[0]?.ld
            return (
              <li key={u.id} className="shock__row">
                <span className="shock__unit">
                  <strong>{family.map((m) => m.name).join(' + ')}</strong>
                  <span className="muted">
                    {' '}
                    {livingModels(family)}/{startingStrength(family)} models{ld ? ` · Ld ${ld}` : ''}
                    {shocked ? ' · currently Battle-shocked' : ' · below half-strength'}
                  </span>
                </span>
                <span className="shock__actions">
                  <button
                    className={`chip chip--button ${shocked ? 'chip--on' : ''}`}
                    aria-pressed={shocked}
                    onClick={() => dispatch({ type: 'toggleStatus', unitId: u.id, status: 'battleShocked' })}
                  >
                    {shocked ? 'Failed — shocked' : 'Failed'}
                  </button>
                  {shocked && (
                    <button
                      className="chip chip--button"
                      onClick={() => dispatch({ type: 'toggleStatus', unitId: u.id, status: 'battleShocked' })}
                    >
                      Passed
                    </button>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function UnitCard({
  unit,
  sheet,
  game,
  catalogue,
  marks,
  sheets,
  dispatch,
  onOpen,
  leader = false,
}: {
  unit: GameUnit
  sheet: Datasheet | undefined
  game: GameModel
  catalogue: ParsedCatalogue | undefined
  marks: readonly Mark[]
  sheets: Map<string, Datasheet>
  dispatch: (action: GameAction) => void
  onOpen: () => void
  leader?: boolean
}) {
  // Units this transport could carry: anything alive, not a leader (they ride
  // with their unit), not already aboard something, not itself.
  const candidates = unit.transportCapacity
    ? game.units.filter(
        (u) =>
          u.id !== unit.id &&
          !u.destroyed &&
          !hostOf(u, game.units) &&
          !u.transportCapacity &&
          (!u.embarkedIn || u.embarkedIn === unit.id),
      )
    : []
  const [expanded, setExpanded] = useState(false)
  // The quick stats have to be the stats: a unit that is riled up rolls
  // different numbers, and the card is what a player reads between turns.
  const { mods } = useMemo(
    () =>
      effectsForUnit({
        unit,
        sheet,
        catalogue,
        detachmentNames: game.detachmentNames,
        marks,
        // One unit at the table: what a Leader's enhancement gives "this unit"
        // is on the bodyguard's card too, and the other way round.
        attached: attachedFamily(unit, game.units, sheets),
      }),
    [unit, sheet, catalogue, game, marks, sheets],
  )
  const alive = modelsAlive(unit)
  const total = modelsTotal(unit)
  const living = unit.models.filter((g) => g.alive > 0)
  const single = living.length === 1 ? living[0] : undefined
  const fallen = single ? undefined : defaultCasualtyGroup(unit)
  // The damaged profile applies once the (single) model is at or below the threshold.
  const damaged =
    unit.damagedAt !== undefined &&
    !unit.destroyed &&
    unit.models.some((g) => g.alive === 1 && g.total === 1 && g.currentWounds <= unit.damagedAt!)

  return (
    <div className="unit__body">
      <button className="units__main" onClick={onOpen}>
        <span className="units__name">
          {leader && <span className="chip">{unit.attachedAs ?? 'Leader'}</span>}
          {unit.name}
          {unit.isWarlord && <span className="chip">Warlord</span>}
          {unit.destroyed && <span className="chip chip--error">✕ Destroyed</span>}
          {damaged && <span className="chip chip--warn">⚠ Damaged</span>}
        </span>
        {sheet && !unit.destroyed && (
          <StatStrip
            stats={sheet.stats}
            firstOnly
            mods={mods}
            {...(single && single.total === 1 ? { wounds: { current: single.currentWounds, total: single.wounds } } : {})}
          />
        )}
        <span className="unit__stats">
          <span>
            <strong>{alive}</strong>/{total} models
          </span>
          {living.map((g) =>
            g.wounds > 1 ? (
              <span key={g.id}>
                {living.length > 1 ? `${g.name}: ` : ''}
                <strong>{g.currentWounds}</strong>/{g.wounds} W
              </span>
            ) : null,
          )}
        </span>
        {(unit.statuses.length > 0 || (unit.marks ?? []).length > 0) && (
          <span className="unit__chips">
            {unit.statuses.map((s) => (
              <span key={s} className="chip chip--status">
                {STATUS_LABELS[s]}
              </span>
            ))}
            {/* A state the faction's own rules name belongs on the card too:
                which units are riled up is read off the list, not by opening
                twenty sheets. */}
            {(unit.marks ?? []).map((mark) => (
              <span key={mark} className="chip chip--mark">
                {marks.find((m) => m.key === mark)?.label ?? mark}
              </span>
            ))}
          </span>
        )}
      </button>

      {!unit.destroyed && (
        <div className="unit__quick">
          {single ? (
            <>
              <button
                className="button button--quiet"
                onClick={() => dispatch({ type: 'removeModel', unitId: unit.id, groupId: single.id })}
              >
                −1 model
              </button>
              {single.wounds > 1 && (
                <button
                  className="button button--quiet"
                  onClick={() => dispatch({ type: 'damage', unitId: unit.id, groupId: single.id, amount: 1 })}
                >
                  −1 W
                </button>
              )}
            </>
          ) : (
            <>
              {/* Spec §6.3 default order: plain models first, the unit's character last. */}
              {fallen && (
                <button
                  className="button button--quiet"
                  title={`Removes one ${fallen.name}`}
                  onClick={() => dispatch({ type: 'removeModel', unitId: unit.id, groupId: fallen.id })}
                >
                  −1{' '}
                  <span className="muted unit__quickWho">{fallen.name}</span>
                </button>
              )}
              {fallen && fallen.wounds > 1 && (
                <button
                  className="button button--quiet"
                  title={`One wound on the ${fallen.name} taking damage (${fallen.currentWounds}/${fallen.wounds} left)`}
                  onClick={() => dispatch({ type: 'damage', unitId: unit.id, groupId: fallen.id, amount: 1 })}
                >
                  −1 W{' '}
                  <span className="muted unit__quickWho">
                    {fallen.currentWounds}/{fallen.wounds}
                  </span>
                </button>
              )}
            </>
          )}
          {inReserves(unit) && (
            <button className="button button--quiet" onClick={() => dispatch({ type: 'arrive', unitId: unit.id })}>
              Arrive
            </button>
          )}
          {unit.embarkedIn && (
            <button className="button button--quiet" onClick={() => dispatch({ type: 'disembark', unitId: unit.id })}>
              Disembark
            </button>
          )}
          <button className="button button--quiet" onClick={() => setExpanded((e) => !e)}>
            {expanded ? 'Less' : 'More…'}
          </button>
        </div>
      )}

      {expanded && (
        <div className="unit__more">
              {!unit.destroyed && unit.transportCapacity && (
            <label className="units__attach">
              Embark a unit{' '}
              <span className="muted unit__capacity">{unit.transportCapacity.replace(/\*\*/g, '')}</span>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) dispatch({ type: 'embark', unitId: e.target.value, transportId: unit.id })
                }}
              >
                <option value="">— choose a unit —</option>
                {candidates
                  .filter((c) => c.embarkedIn !== unit.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {/* Which model died matters: the weapons table follows the survivors. */}
          <ul className="models">
            {unit.models.map((g) => (
              <li key={g.id} className="models__row">
                <span className="models__name">
                  {g.name}
                  <span className="muted">
                    {' '}
                    {g.alive}/{g.total}
                    {g.wounds > 1 && g.alive > 0 ? ` · ${g.currentWounds}/${g.wounds} W` : ''}
                  </span>
                </span>
                <span className="models__actions">
                  <button
                    aria-label={`Remove one ${g.name}`}
                    disabled={g.alive === 0}
                    onClick={() => dispatch({ type: 'removeModel', unitId: unit.id, groupId: g.id })}
                  >
                    −1
                  </button>
                  {g.wounds > 1 && (
                    <>
                      <button
                        aria-label={`One wound to ${g.name}`}
                        disabled={g.alive === 0}
                        onClick={() => dispatch({ type: 'damage', unitId: unit.id, groupId: g.id, amount: 1 })}
                      >
                        −1 W
                      </button>
                      <button
                        aria-label={`Heal one wound on ${g.name}`}
                        disabled={g.alive === 0 || g.currentWounds >= g.wounds}
                        onClick={() => dispatch({ type: 'healModel', unitId: unit.id, groupId: g.id, amount: 1 })}
                      >
                        +1 W
                      </button>
                    </>
                  )}
                  <button
                    aria-label={`Return one ${g.name}`}
                    disabled={g.alive >= g.total}
                    onClick={() => dispatch({ type: 'addModel', unitId: unit.id, groupId: g.id })}
                  >
                    +1
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <div className="unit__chips unit__toggles">
            {STATUSES.map((status) => {
              const on = unit.statuses.includes(status)
              return (
                <button
                  key={status}
                  className={`chip chip--button ${on ? 'chip--on' : ''}`}
                  aria-pressed={on}
                  onClick={() => dispatch({ type: 'toggleStatus', unitId: unit.id, status })}
                >
                  {on ? '✓ ' : ''}
                  {STATUS_LABELS[status]}
                </button>
              )
            })}
          </div>
          <div className="rosters__controls">
            {unit.destroyed ? (
              <button className="button button--quiet" onClick={() => dispatch({ type: 'revive', unitId: unit.id })}>
                Revive at full strength
              </button>
            ) : (
              <button className="button button--quiet" onClick={() => dispatch({ type: 'destroy', unitId: unit.id })}>
                Mark destroyed
              </button>
            )}
          </div>
        </div>
      )}
      {unit.destroyed && !expanded && (
        <div className="unit__quick">
          <button className="button button--quiet" onClick={() => dispatch({ type: 'revive', unitId: unit.id })}>
            Revive
          </button>
        </div>
      )}
    </div>
  )
}

function Summary({ game, dispatch }: { game: GameModel; dispatch: (action: GameAction) => void }) {
  const result = game.result
  const rounds = Object.keys(game.vpByRound)
    .map(Number)
    .sort((a, b) => a - b)
  const destroyed = game.units.filter((u) => u.destroyed)
  return (
    <section className="game">
      <Link className="sheet__back tap" to="/play">
        ‹ Play
      </Link>
      <h2>
        {result?.winner === 'me' ? 'Victory' : result?.winner === 'opponent' ? 'Defeat' : 'Draw'}
      </h2>
      <p className="muted">
        {game.rosterName} vs {game.opponentName}
        {game.opponentFaction ? ` (${game.opponentFaction})` : ''} · ended{' '}
        {new Date(result?.endedAt ?? game.updatedAt).toLocaleString()}
      </p>
      <p className="summary__score">
        <strong>{result?.me ?? totalVp(game.me)}</strong> – <strong>{result?.opponent ?? totalVp(game.opponent)}</strong> VP
      </p>

      <div className="sheet__scroll">
        <table className="sheet__table sheet__table--stats">
          <thead>
            <tr>
              <th scope="col">Round</th>
              {rounds.map((r) => (
                <th key={r} scope="col">
                  {r}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">You</th>
              {rounds.map((r) => (
                <td key={r}>{game.vpByRound[r]?.me}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">{game.opponentName}</th>
              {rounds.map((r) => (
                <td key={r}>{game.vpByRound[r]?.opponent}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <h3>Your army</h3>
      <p className="muted">
        {game.units.length - destroyed.length} of {game.units.length} units survived
        {destroyed.length > 0 ? ` — lost: ${destroyed.map((u) => u.name).join(', ')}` : ''}.
      </p>

      <div className="rosters__controls">
        <button className="button button--quiet" onClick={() => dispatch({ type: 'undo' })}>
          ↶ Reopen game
        </button>
      </div>

      <details className="config">
        <summary>Game log ({game.log.length})</summary>
        <ol className="log">
          {game.log.map((entry, i) => (
            <li key={i}>
              <span className="muted">
                R{entry.round} {PHASE_LABELS[entry.phase].slice(0, 3)}
              </span>{' '}
              {entry.text}
            </li>
          ))}
        </ol>
      </details>
    </section>
  )
}
