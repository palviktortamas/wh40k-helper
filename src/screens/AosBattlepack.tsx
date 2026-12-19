import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { AosBattleplan, AosBattlepack, AosPackAbility, AosTacticsCard } from '@/data/aos/battlepack'
import { AOS_BATTLEPACK_CHANGED, getBattlepack, loadBattlepack } from '@/data/aos/install'
import { SYNCED } from '@/sync/engine'
import { Marked } from './Marked'
import './AosBattlepack.css'

/**
 * The season's battlepack kept for the account (battle tactics cards,
 * battleplans), with a way to read it now when it is missing or old.
 */
export function useBattlepack() {
  const [pack, setPack] = useState<AosBattlepack | null | undefined>(undefined)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const load = async () => setPack(await getBattlepack())
    void load()
    window.addEventListener(SYNCED, load)
    window.addEventListener(AOS_BATTLEPACK_CHANGED, load)
    return () => {
      window.removeEventListener(SYNCED, load)
      window.removeEventListener(AOS_BATTLEPACK_CHANGED, load)
    }
  }, [])
  const read = useCallback(async () => {
    setReading(true)
    setError(null)
    try {
      setPack(await loadBattlepack())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setReading(false)
    }
  }, [])
  return { pack, reading, error, read }
}

/** Where the battlepack came from, and a button to read it again (online). */
export function PackSource({ pack, reading, error, read }: ReturnType<typeof useBattlepack>) {
  return (
    <p className="muted bpack__source">
      {pack ? (
        <>
          {pack.title || 'Battlepack'} · read {new Date(pack.readAt).toLocaleDateString()} ·{' '}
        </>
      ) : (
        <>The season's battle tactics and battleplans are not on this device yet. </>
      )}
      <button className="button button--quiet bpack__read" disabled={reading} onClick={() => void read()}>
        {reading ? 'Reading…' : pack ? 'Read again' : 'Read them from Wahapedia'}
      </button>
      {error && <span className="data__warn"> {error}</span>}
    </p>
  )
}

function PackAbilities({ abilities }: { abilities: readonly AosPackAbility[] }) {
  if (abilities.length === 0) return null
  return (
    <dl className="sheet__abilities bpack__abilities">
      {abilities.map((a) => (
        <div key={a.name}>
          <dt>
            {a.name} <span className="muted bpack__timing">{a.timing}</span>
          </dt>
          <dd>
            <Marked text={a.text} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * A battle tactics card: its set-up, abilities and the three tactics in order.
 * `done` marks how many are completed; `action` renders what goes beside the
 * next one (the game's Complete button).
 */
export function TacticsCardBody({ card, done, action }: { card: AosTacticsCard; done?: number; action?: ReactNode }) {
  return (
    <div className="bpack__card">
      {card.setup && <p className="bpack__setup"><Marked text={card.setup} /></p>}
      <PackAbilities abilities={card.abilities} />
      <ol className="bpack__tactics">
        {card.tactics.map((t, i) => {
          const state = done === undefined ? '' : i < done ? ' bpack__tactic--done' : i === done ? ' bpack__tactic--next' : ''
          return (
            <li key={t.name} className={`bpack__tactic${state}`}>
              <div className="bpack__tacticHead">
                <span>
                  {done !== undefined && i < done && <span aria-label="completed">✓ </span>}
                  <span className="bpack__tier">{t.tier}:</span> <b>{t.name}</b>
                </span>
                <span className="bpack__vp">{t.points} VP</span>
              </div>
              <Marked text={t.text} />
              {i === done && action}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** A battleplan: the twist and scoring, its abilities, and a link to the map. */
export function BattleplanBody({ plan }: { plan: AosBattleplan }) {
  return (
    <div className="bpack__plan">
      <p>
        <Marked text={plan.text} />
      </p>
      <PackAbilities abilities={plan.abilities} />
      {plan.map && (
        <p>
          <a className="button button--quiet tap" href={plan.map} target="_blank" rel="noreferrer">
            Map (opens Wahapedia, online)
          </a>
        </p>
      )}
    </div>
  )
}
