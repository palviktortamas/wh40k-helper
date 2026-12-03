import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getCatalogue } from '@/data/worker/client'
import type { CatalogueRecord } from '@/data/db'
import type { AosRuleGroup, Datasheet } from '@/data/model'
import { AbilityChips } from './DatasheetBody'
import { Marked } from './Marked'
import { groupByRole } from '@/roster/roles'
import { StatStrip } from './StatStrip'
import { gameOf } from '@/data/games'
import { isLegends } from '@/data/aos/parse'
import './Datasheets.css'
import './Units.css'

/** Cheapest listed points, which is what a browse list wants to show. */
export function startingPoints(sheet: Datasheet): number | undefined {
  const band = sheet.pricing?.[0]
  if (band && band.costs.length > 0) {
    return band.costs.reduce((min, c) => (c.points < min ? c.points : min), band.costs[0]!.points)
  }
  return sheet.basePoints
}

/**
 * An Age of Sigmar faction's own rules — battle traits, formations, lores,
 * heroic traits, artefacts, armies of renown — folded by kind, each group
 * under its own name, every rule with its timing.
 */
function AosRules({ groups }: { groups: readonly AosRuleGroup[] }) {
  const types = [...new Set(groups.map((g) => g.type))]
  return (
    <section className="aosrules">
      <h3>Faction rules</h3>
      {types.map((type) => {
        const ofType = groups.filter((g) => g.type === type)
        return (
          <details key={type} className="aosrules__type">
            <summary className="tap">
              {type} <span className="muted">({ofType.reduce((n, g) => n + g.abilities.length, 0)})</span>
            </summary>
            {ofType.map((group) => (
              <div key={group.name} className="aosrules__group">
                {group.name !== type && <h4>{group.name}</h4>}
                <dl className="sheet__abilities">
                  {group.abilities.map((ability) => (
                    <div key={ability.id}>
                      <dt>
                        {ability.name}
                        <AbilityChips ability={ability} />
                      </dt>
                      <dd>
                        <Marked text={ability.text} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </details>
        )
      })}
    </section>
  )
}

export function Datasheets() {
  const { catalogueId } = useParams<{ catalogueId: string }>()
  const [record, setRecord] = useState<CatalogueRecord | null>(null)
  const [query, setQuery] = useState('')
  /** A group id from `groupByRole`, or 'all'. */
  const [role, setRole] = useState<string>('all')

  useEffect(() => {
    if (!catalogueId) return
    void getCatalogue(catalogueId).then((r) => setRecord(r ?? null))
  }, [catalogueId])

  // Units gone to Legends are not offered (Age of Sigmar dates them; 40k's data gates its own).
  const all = useMemo(() => (record?.parsed.datasheets ?? []).filter((d) => !isLegends(d)), [record])
  const game = gameOf(record?.parsed)
  const allGroups = useMemo(() => groupByRole(all, (d) => d.role), [all])

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return groupByRole(
      all.filter(
        (sheet) =>
          !needle ||
          sheet.name.toLowerCase().includes(needle) ||
          sheet.keywords.some((k) => k.toLowerCase().includes(needle)),
      ),
      (d) => d.role,
    ).filter((g) => role === 'all' || g.id === role)
  }, [all, query, role])

  if (!record) return <p>Loading…</p>

  const shownCount = shown.reduce((sum, g) => sum + g.items.length, 0)

  return (
    <section className="sheets">
      <h2>{record.name}</h2>

      <input
        className="sheets__search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search units and keywords"
        aria-label="Search datasheets"
      />

      <div className="sheets__roles" role="group" aria-label="Filter by role">
        <button
          className={`sheets__role${role === 'all' ? ' sheets__role--on' : ''}`}
          aria-pressed={role === 'all'}
          onClick={() => setRole('all')}
        >
          All
        </button>
        {allGroups.map((g) => (
          <button
            key={g.id}
            className={`sheets__role role--${g.key}${role === g.id ? ' sheets__role--on' : ''}`}
            aria-pressed={role === g.id}
            onClick={() => setRole(role === g.id ? 'all' : g.id)}
          >
            <span className="role-tag">{g.heading}</span>
          </button>
        ))}
      </div>

      {record.parsed.aos && <AosRules groups={record.parsed.aos.ruleGroups} />}

      <p className="sheets__count">
        {shownCount} of {all.length} {game === 'aos' ? 'warscrolls' : 'datasheets'}
      </p>

      {shown.map((group) => (
        <section key={group.id} className={`unitgroup role--${group.key}`}>
          <div className="unitgroup__head">
            <h3>{group.heading}</h3>
            <span className="unitgroup__sum">{group.items.length}</span>
          </div>
          <ul className="sheets__list">
            {group.items.map((sheet) => {
              const points = startingPoints(sheet)
              return (
                <li key={sheet.id}>
                  <Link
                    className={`sheets__item tap role-stripe role--${group.key}`}
                    to={`/datasheets/${encodeURIComponent(record.id)}/${encodeURIComponent(sheet.id)}`}
                  >
                    <span className="sheets__main">
                      <span className="sheets__name">
                        {sheet.name}
                        {sheet.variant && <span className="sheets__variant">{sheet.variant}</span>}
                        {sheet.library && (
                          <span className="sheets__variant" title={`From ${sheet.library}`}>
                            linked
                          </span>
                        )}
                      </span>
                      <StatStrip stats={sheet.stats} firstOnly game={game} />
                    </span>
                    <span className="sheets__points">{points === undefined ? '—' : `${points} pts`}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </section>
  )
}
