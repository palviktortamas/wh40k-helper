import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { CatalogueRecord } from '@/data/db'
import type { AosRuleGroup, Datasheet } from '@/data/model'
import { getCatalogue } from '@/data/worker/client'
import { getCollection } from '@/collection/store'
import { COUNTS, STAGE_LABELS, type CollectionEntry } from '@/collection/types'
import { hasStage, type StageFilter } from '@/collection/collection'
import { groupByRole } from '@/roster/roles'
import {
  addRegiment,
  addToRegiment,
  allUnits,
  changeLeader,
  auxiliaryCandidates,
  eligibleFor,
  factionOptions,
  GENERAL_REGIMENT_UNITS,
  heroCandidates,
  MAX_REGIMENTS,
  pointsOf,
  regimentCandidates,
  REGIMENT_UNITS,
  renownCandidates,
  seasonalLabels,
  terrainCandidates,
  unitCost,
  validateAosList,
} from '@/aos/army'
import { bookOf, collectedUnder } from '@/aos/book'
import { getAosList, saveAosList } from '@/aos/store'
import type { AosIssue, AosList, AosUnit } from '@/aos/types'
import { SYNCED } from '@/sync/engine'
import { StatStrip } from './StatStrip'
import { AbilityChips, DatasheetBody } from './DatasheetBody'
import { Marked } from './Marked'
import { PointsLimitField } from './PointsLimitField'
import { PackSource, TacticsCardBody, useBattlepack } from './AosBattlepack'
import { MAX_TACTICS_CARDS } from '@/aos/tactics'
import './Datasheets.css'
import './Rosters.css'
import './Units.css'
import './AosListEditor.css'

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`)

/**
 * The Age of Sigmar list builder (matched play, Army Composition 2026-27):
 * regiments led by heroes, the general, auxiliary units, faction terrain, a
 * Regiment of Renown, the battle formation, lores and enhancements. Every
 * check comes from `aos/army.ts`; this screen only shows and edits.
 */
export function AosListEditor() {
  const { listId } = useParams<{ listId: string }>()
  const [list, setList] = useState<AosList | null | undefined>(undefined)
  const [catalogue, setCatalogue] = useState<CatalogueRecord | null>(null)
  const [owned, setOwned] = useState<Map<string, CollectionEntry>>(new Map())
  /** Which picker is open: a regiment id, 'regiment' (a new one), 'auxiliary'. */
  const [picking, setPicking] = useState<string | null>(null)

  useEffect(() => {
    if (!listId) return
    const load = async () => {
      const l = await getAosList(listId)
      setList(l ?? null)
      if (l) {
        setCatalogue((await getCatalogue(l.catalogueId)) ?? null)
        const rows = await getCollection(l.catalogueId)
        setOwned(new Map(rows.map((r) => [r.entryId, r])))
      }
    }
    void load()
    window.addEventListener(SYNCED, load)
    return () => window.removeEventListener(SYNCED, load)
  }, [listId])

  const book = useMemo(() => (catalogue && list ? bookOf(catalogue, list) : null), [catalogue, list])
  const options = useMemo(() => factionOptions(book?.groups ?? []), [book])

  if (list === undefined) return <p>Loading…</p>
  if (list === null) return <p>That list is not on this device.</p>
  if (!catalogue || !book)
    return (
      <section>
        <Link className="sheet__back tap" to="/rosters">‹ Rosters</Link>
        <p>Install {list.catalogueId.replace(/^aos:/, '')} under <Link to="/data">Data</Link> to edit this list.</p>
      </section>
    )

  const update = (next: AosList) => {
    setList(next)
    void saveAosList(next)
  }
  const sheet = (id: string) => book.sheets.find((s) => s.id === id)
  const issues = validateAosList(list, book)
  const points = pointsOf(list, book)
  const errors = issues.filter((i) => i.severity === 'error')
  const unitIssues = (unitId: string) => issues.filter((i) => i.unitId === unitId)
  const armyIssues = issues.filter((i) => !i.unitId)

  // --- edits ----------------------------------------------------------------
  /** Removes a unit; removing a leader removes their regiment, and what was given to its units goes too. */
  const removeUnit = (unitId: string) => {
    const led = list.regiments.find((r) => r.hero.id === unitId)
    const gone = new Set([unitId, ...(led?.units.map((u) => u.id) ?? [])])
    const next: AosList = {
      ...list,
      regiments: list.regiments.filter((r) => r !== led).map((r) => ({ ...r, units: r.units.filter((u) => !gone.has(u.id)) })),
      auxiliary: list.auxiliary.filter((u) => !gone.has(u.id)),
      enhancements: list.enhancements.filter((e) => !gone.has(e.unitId)),
    }
    if (next.generalId && gone.has(next.generalId)) delete next.generalId
    update(next)
  }
  const changeUnit = (unitId: string, change: Partial<AosUnit>) => {
    const apply = (u: AosUnit) => (u.id === unitId ? { ...u, ...change } : u)
    update({
      ...list,
      regiments: list.regiments.map((r) => ({ ...r, hero: apply(r.hero), units: r.units.map(apply) })),
      auxiliary: list.auxiliary.map(apply),
    })
  }
  const setOptional = (key: 'formation' | 'spellLore' | 'prayerLore' | 'manifestationLore', value: string) => {
    const next = { ...list }
    if (value) next[key] = value
    else delete next[key]
    update(next)
  }

  /** Models of each warscroll the list already fields, as the Collection counts them (a season's version under the regular one). */
  const modelsInList = new Map<string, number>()
  for (const { unit } of allUnits(list)) {
    const s = sheet(unit.sheetId)
    if (!s) continue
    const size = (s.pricing?.[0]?.costs[0]?.models ?? 1) * (unit.reinforced ? 2 : 1)
    modelsInList.set(collectedUnder(s), (modelsInList.get(collectedUnder(s)) ?? 0) + size)
  }

  const regimentCap = (heroId: string) => (heroId === list.generalId ? GENERAL_REGIMENT_UNITS : REGIMENT_UNITS)

  return (
    <section className="rosters aoslist">
      <Link className="sheet__back tap" to="/rosters">
        ‹ Rosters
      </Link>
      <input
        className="aoslist__name"
        value={list.name}
        aria-label="List name"
        onChange={(e) => update({ ...list, name: e.target.value })}
      />
      <p className="aoslist__summary">
        <span className={points.total > list.pointsLimit ? 'aoslist__over' : ''}>
          {points.total} / {list.pointsLimit} pts
        </span>
        <span className="muted">
          {catalogue.name} · {list.regiments.length}/{MAX_REGIMENTS} regiments
        </span>
        <span className={`badge ${errors.length === 0 ? 'badge--ok' : 'badge--error'}`}>
          {errors.length === 0 ? '✓ Legal' : `✕ ${errors.length} error${errors.length === 1 ? '' : 's'}`}
        </span>
      </p>
      {points.extras.length > 0 && (
        <p className="muted aoslist__extras">
          Includes {points.extras.map((x) => `${x.label} ${x.points}`).join(' · ')} pts
        </p>
      )}
      <div className="rosters__form aoslist__limit">
        <PointsLimitField label="Points limit" value={list.pointsLimit} onChange={(pointsLimit) => update({ ...list, pointsLimit })} />
        {seasonalLabels(book).map((label) => (
          <label key={label} className="aoslist__seasonal">
            <input
              type="checkbox"
              checked={Boolean(list.seasonal)}
              onChange={(e) => {
                const next = { ...list }
                if (e.target.checked) next.seasonal = true
                else delete next.seasonal
                update(next)
              }}
            />
            Use {label} warscrolls
            <span className="muted"> — wherever a unit has one, and only then</span>
          </label>
        ))}
        {book.sheets.some((s) => s.legendsFrom && s.legendsFrom > book.now.toISOString().slice(0, 10)) && (
          <label className="aoslist__seasonal">
            <input
              type="checkbox"
              checked={Boolean(list.showRetiring)}
              onChange={(e) => {
                const next = { ...list }
                if (e.target.checked) next.showRetiring = true
                else delete next.showRetiring
                update(next)
              }}
            />
            Show units moving to Legends
            <span className="muted"> — still legal until their date</span>
          </label>
        )}
      </div>

      {catalogue.parsed.aos?.missing && (
        <p className="issues__item issues__item--warning">
          This faction was installed before the app read {catalogue.parsed.aos.missing.join(', ')}. Press <strong>Update</strong> on it under{' '}
          <Link to="/data">Data</Link> — until then those costs are not counted.
        </p>
      )}
      {armyIssues.length > 0 && <IssueList issues={armyIssues} />}

      {/* --- regiments --------------------------------------------------- */}
      <h3>Regiments</h3>
      {list.regiments.map((regiment) => {
        const hero = sheet(regiment.hero.sheetId)
        const general = regiment.hero.id === list.generalId
        return (
          <article key={regiment.id} className={`aoslist__regiment${general ? ' aoslist__regiment--general' : ''}`}>
            <UnitRow
              unit={regiment.hero}
              sheet={hero}
              points={points.units[regiment.hero.id] ?? 0}
              issues={unitIssues(regiment.hero.id)}
              owned={owned}
              lead
              onRemove={() => removeUnit(regiment.hero.id)}
              onChange={(c) => changeUnit(regiment.hero.id, c)}
              extra={
                <>
                  <button
                    className={`button ${general ? '' : 'button--quiet'} aoslist__general`}
                    aria-pressed={general}
                    onClick={() => update({ ...list, generalId: regiment.hero.id })}
                  >
                    {general ? '★ General' : 'Make general'}
                  </button>
                  <button className="button button--quiet" onClick={() => setPicking(`leader:${regiment.id}`)}>
                    Change leader
                  </button>
                </>
              }
            />
            {picking === `leader:${regiment.id}` && (
              <SheetPicker
                title={`A new leader for ${hero?.name ?? 'this'} regiment — its units stay`}
                sheets={heroCandidates(book).filter((s) => s.id !== regiment.hero.sheetId)}
                owned={owned}
                models={modelsInList}
                closeOnPick
                onPick={(s) => update(changeLeader(list, regiment.id, s.id, book))}
                onClose={() => setPicking(null)}
              />
            )}
            <ul className="aoslist__units">
              {regiment.units.map((unit) => (
                <li key={unit.id}>
                  <UnitRow
                    unit={unit}
                    sheet={sheet(unit.sheetId)}
                    points={points.units[unit.id] ?? 0}
                    issues={unitIssues(unit.id)}
                    owned={owned}
                    onRemove={() => removeUnit(unit.id)}
                    onChange={(c) => changeUnit(unit.id, c)}
                  />
                </li>
              ))}
            </ul>
            <p className="muted aoslist__room">
              {regiment.units.length} of {regimentCap(regiment.hero.id)} units
              {hero?.regimentOptions ? ` · takes: ${hero.regimentOptions}` : ''}
            </p>
            {picking === regiment.id ? (
              <SheetPicker
                title={`Add to ${hero?.name ?? 'the'} regiment`}
                sheets={regimentCandidates(list, regiment.id, book)}
                owned={owned}
                models={modelsInList}
                onPick={(s) => update(addToRegiment(list, regiment.id, s.id))}
                onClose={() => setPicking(null)}
              />
            ) : (
              regiment.units.length < regimentCap(regiment.hero.id) && (
                <button className="button button--quiet" onClick={() => setPicking(regiment.id)}>
                  + Add unit
                </button>
              )
            )}
          </article>
        )
      })}
      {picking === 'regiment' ? (
        <SheetPicker
          title="Pick the hero who leads it"
          sheets={heroCandidates(book)}
          owned={owned}
          models={modelsInList}
          closeOnPick
          onPick={(s) => {
            const next = addRegiment(list, s.id, book)
            // The first regiment's hero is the general until the owner says otherwise.
            update(next.generalId ? next : { ...next, generalId: next.regiments[0]!.hero.id })
          }}
          onClose={() => setPicking(null)}
        />
      ) : (
        list.regiments.length < MAX_REGIMENTS && (
          <button className="button" onClick={() => setPicking('regiment')}>
            + Add regiment
          </button>
        )
      )}

      {/* --- auxiliary ---------------------------------------------------- */}
      <h3>Auxiliary units</h3>
      <p className="muted">Outside any regiment. Each after the first costs a cumulative 20 points more, and the player with fewer gets 1 extra command point each round.</p>
      <ul className="aoslist__units">
        {list.auxiliary.map((unit) => (
          <li key={unit.id}>
            <UnitRow
              unit={unit}
              sheet={sheet(unit.sheetId)}
              points={points.units[unit.id] ?? 0}
              issues={unitIssues(unit.id)}
              owned={owned}
              onRemove={() => removeUnit(unit.id)}
              onChange={(c) => changeUnit(unit.id, c)}
            />
          </li>
        ))}
      </ul>
      {picking === 'auxiliary' ? (
        <SheetPicker
          title="Add an auxiliary unit"
          sheets={auxiliaryCandidates(book)}
          owned={owned}
          models={modelsInList}
          onPick={(s) => update({ ...list, auxiliary: [...list.auxiliary, { id: newId(), sheetId: s.id }] })}
          onClose={() => setPicking(null)}
        />
      ) : (
        <button className="button button--quiet" onClick={() => setPicking('auxiliary')}>
          + Add auxiliary unit
        </button>
      )}

      {/* --- army choices --------------------------------------------------- */}
      <h3>Army</h3>
      <div className="aoslist__choices">
        <GroupChoice label="Battle formation" groups={options.formations} value={list.formation} onChange={(v) => setOptional('formation', v)} />
        <GroupChoice label="Spell lore" groups={options.spellLores} value={list.spellLore} onChange={(v) => setOptional('spellLore', v)} />
        <GroupChoice label="Prayer lore" groups={options.prayerLores} value={list.prayerLore} onChange={(v) => setOptional('prayerLore', v)} />
        <GroupChoice
          label="Manifestation lore"
          groups={options.manifestationLores}
          value={list.manifestationLore}
          onChange={(v) => setOptional('manifestationLore', v)}
        />
        <SheetChoice
          label="Faction terrain"
          sheets={terrainCandidates(book)}
          value={list.terrain?.sheetId}
          onChange={(id) => {
            const next = { ...list }
            if (id) next.terrain = { id: list.terrain?.id ?? newId(), sheetId: id }
            else delete next.terrain
            update(next)
          }}
        />
        <SheetChoice
          label="Regiment of Renown"
          sheets={renownCandidates(book)}
          value={list.regimentOfRenown?.sheetId}
          onChange={(id) => {
            const next = { ...list }
            if (id) next.regimentOfRenown = { id: list.regimentOfRenown?.id ?? newId(), sheetId: id }
            else delete next.regimentOfRenown
            update(next)
          }}
        />
      </div>

      {/* --- enhancements -------------------------------------------------- */}
      {options.enhancementTables.length > 0 && <h3>Enhancements</h3>}
      {options.enhancementTables.map((table) => {
        const taken = list.enhancements.find((e) => e.table === table.table)
        const eligible = allUnits(list).filter(({ unit }) => {
          const s = sheet(unit.sheetId)
          return s && eligibleFor(table, s)
        })
        const setTaken = (name: string, unitId: string) =>
          update({
            ...list,
            enhancements: [
              ...list.enhancements.filter((e) => e.table !== table.table),
              ...(name && unitId ? [{ table: table.table, name, unitId }] : []),
            ],
          })
        const chosen = table.options.find((o) => o.name === taken?.name)
        return (
          <div key={table.table} className="aoslist__enhancement">
            <p className="aoslist__tableName">
              {table.table}
              {chosen?.points !== undefined && <span className="aoslist__cost"> — {chosen.points ? `${chosen.points} pts` : 'free'}</span>}
              {table.description && <span className="muted aoslist__who"> {table.description}</span>}
            </p>
            <div className="aoslist__pair">
              <select
                aria-label={`${table.table}: which`}
                value={taken?.name ?? ''}
                onChange={(e) => setTaken(e.target.value, taken?.unitId ?? eligible[0]?.unit.id ?? '')}
              >
                <option value="">None</option>
                {table.options.map((o) => (
                  <option key={o.id} value={o.name}>
                    {o.name}
                    {o.points ? ` (${o.points} pts)` : ''}
                  </option>
                ))}
              </select>
              <select
                aria-label={`${table.table}: on which unit`}
                value={taken?.unitId ?? ''}
                disabled={!taken}
                onChange={(e) => setTaken(taken?.name ?? '', e.target.value)}
              >
                {!taken && <option value="">—</option>}
                {eligible.map(({ unit }) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name ?? sheet(unit.sheetId)?.name}
                  </option>
                ))}
              </select>
            </div>
            {chosen && (
              <details className="aoslist__rule">
                <summary className="tap">{chosen.name}: the rule</summary>
                <AbilityChips ability={chosen} />
                <Marked text={chosen.text} />
              </details>
            )}
          </div>
        )
      })}

      {/* --- battle tactics ------------------------------------------------ */}
      <h3>Battle tactics cards</h3>
      <TacticsChoice
        value={list.tacticsCards ?? []}
        onChange={(ids) => {
          const next = { ...list }
          if (ids.length > 0) next.tacticsCards = ids
          else delete next.tacticsCards
          update(next)
        }}
      />

      <p className="muted aoslist__built">Points and rules: Wahapedia, {catalogue.versions.pointsVersion?.slice(0, 10)}.</p>
    </section>
  )
}

function IssueList({ issues }: { issues: readonly AosIssue[] }) {
  return (
    <ul className="issues">
      {issues.map((issue, i) => (
        <li
          key={`${issue.message}-${i}`}
          className={`issues__item ${issue.severity === 'error' ? 'issues__item--error' : issue.severity === 'warning' ? 'issues__item--warning' : ''}`}
        >
          {issue.severity === 'error' ? '✕ ' : issue.severity === 'warning' ? '⚠ ' : 'ℹ '}
          {issue.message}
        </li>
      ))}
    </ul>
  )
}

/** "own 10 · 5 painted": what the Collection holds of a warscroll. */
function ownedLabel(entry: CollectionEntry | undefined): string | undefined {
  if (!entry || entry.bought === 0) return undefined
  return `own ${entry.bought}${entry.painted > 0 ? ` · ${entry.painted} painted` : entry.assembled > 0 ? ` · ${entry.assembled} built` : ''}`
}

function UnitRow({
  unit,
  sheet,
  points,
  issues,
  owned,
  lead = false,
  extra,
  onRemove,
  onChange,
}: {
  unit: AosUnit
  sheet: Datasheet | undefined
  points: number
  issues: readonly AosIssue[]
  owned: Map<string, CollectionEntry>
  lead?: boolean
  extra?: React.ReactNode
  onRemove: () => void
  onChange: (change: Partial<AosUnit>) => void
}) {
  const [open, setOpen] = useState(false)
  const own = ownedLabel(owned.get(sheet ? collectedUnder(sheet) : unit.sheetId))
  return (
    <div className={`aoslist__unit${lead ? ' aoslist__unit--lead' : ''}`}>
      <div className="aoslist__unitHead">
        <button className="aoslist__unitName tap" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="picker__name">
            {unit.name ?? sheet?.name ?? 'Unknown unit'}
            {unit.reinforced && <span className="picker__count">reinforced</span>}
            {own && <span className="picker__count picker__count--owned">{own}</span>}
          </span>
          <span className="muted">{points} pts</span>
        </button>
        <div className="aoslist__unitActions">
          {extra}
          {sheet?.aos?.reinforceable && (
            <button
              className={`button ${unit.reinforced ? '' : 'button--quiet'}`}
              aria-pressed={Boolean(unit.reinforced)}
              onClick={() => onChange({ reinforced: !unit.reinforced })}
            >
              Reinforced
            </button>
          )}
          <button className="button button--quiet" aria-label={`Remove ${sheet?.name ?? 'unit'}`} onClick={onRemove}>
            Remove
          </button>
        </div>
      </div>
      {sheet && <StatStrip stats={sheet.stats} game="aos" firstOnly />}
      {issues.map((issue, i) => (
        <p key={i} className={`issues__item ${issue.severity === 'error' ? 'issues__item--error' : 'issues__item--warning'}`}>
          {issue.message}
        </p>
      ))}
      {open && sheet && (
        <div className="picker__preview sheet">
          <DatasheetBody sheet={sheet} game="aos" stats={false} />
        </div>
      )}
    </div>
  )
}

/** A searchable list of warscrolls to add, each with its points, stats and the whole sheet under "i". */
function SheetPicker({
  title,
  sheets,
  owned,
  models,
  onPick,
  onClose,
  closeOnPick = false,
}: {
  title: string
  sheets: readonly Datasheet[]
  owned: Map<string, CollectionEntry>
  /** Models of each warscroll the list already fields, which the collection filter counts against. */
  models: Map<string, number>
  onPick: (sheet: Datasheet) => void
  onClose: () => void
  closeOnPick?: boolean
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  /** A role group's id from `groupByRole`, or 'all'. */
  const [role, setRole] = useState('all')
  /** Only warscrolls the Collection has at a stage, with models left over after the list. */
  const [stage, setStage] = useState<StageFilter>('any')
  const needle = query.trim().toLowerCase()
  const groups = groupByRole(sheets, (s) => s.role)
  const shown = sheets.filter(
    (s) =>
      (!needle || s.name.toLowerCase().includes(needle) || s.keywords.some((k) => k.toLowerCase().includes(needle))) &&
      (role === 'all' || groups.find((g) => g.id === role)?.items.includes(s)) &&
      hasStage(owned.get(collectedUnder(s)), stage, models.get(collectedUnder(s)) ?? 0, s),
  )
  return (
    <div className="aoslist__picker">
      <div className="aoslist__pickerHead">
        <strong>{title}</strong>
        <button className="button button--quiet" onClick={onClose}>
          Done
        </button>
      </div>
      <input className="sheets__search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search units" />
      {groups.length > 1 && (
        <div className="sheets__roles" role="group" aria-label="Filter by type">
          <button className={`sheets__role${role === 'all' ? ' sheets__role--on' : ''}`} aria-pressed={role === 'all'} onClick={() => setRole('all')}>
            All
          </button>
          {groups.map((g) => (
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
      )}
      {owned.size > 0 && (
        <div className="sheets__roles" role="group" aria-label="Filter by your collection">
          {(['any', ...COUNTS] as const).map((st) => (
            <button key={st} className={`sheets__role${stage === st ? ' sheets__role--on' : ''}`} aria-pressed={stage === st} onClick={() => setStage(st)}>
              {st === 'any' ? 'All units' : STAGE_LABELS[st]}
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 && <p className="muted">{stage === 'any' && role === 'all' && !needle ? 'Nothing here can be added.' : 'Nothing matches these filters.'}</p>}
      <ul className="picker__list">
        {shown.map((s) => {
          const own = ownedLabel(owned.get(collectedUnder(s)))
          return (
            <li key={s.id} className="picker__item">
              <div className="picker__row">
                <button
                  className="picker__main tap"
                  onClick={() => {
                    onPick(s)
                    if (closeOnPick) onClose()
                  }}
                >
                  <span className="picker__name">
                    {s.name}
                    {own && <span className="picker__count picker__count--owned">{own}</span>}
                  </span>
                  <span className="muted picker__pts">{unitCost(s)} pts</span>
                  <StatStrip stats={s.stats} game="aos" />
                </button>
                <button
                  className="picker__info tap"
                  aria-expanded={open === s.id}
                  aria-label={`${open === s.id ? 'Hide' : 'Show'} the warscroll of ${s.name}`}
                  onClick={() => setOpen(open === s.id ? null : s.id)}
                >
                  {open === s.id ? '−' : 'i'}
                </button>
              </div>
              {open === s.id && (
                <div className="picker__preview sheet">
                  <DatasheetBody sheet={s} game="aos" stats={false} />
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Up to `MAX_TACTICS_CARDS` battle tactics cards from the season's battlepack, each with its tactics. */
function TacticsChoice({ value, onChange }: { value: readonly string[]; onChange: (ids: string[]) => void }) {
  const battlepack = useBattlepack()
  const { pack } = battlepack
  if (pack === undefined) return null
  // A card the pack no longer has (a new season) is said, so it can be taken off.
  const lost = value.filter((id) => !pack?.cards.some((c) => c.id === id))
  const full = value.length >= MAX_TACTICS_CARDS
  return (
    <div className="aoslist__tactics">
      <p className="muted">
        Pick up to {MAX_TACTICS_CARDS}: {value.length} picked. Tell your opponent which before deployment.
      </p>
      {lost.length > 0 && (
        <p className="data__warn">
          {lost.length === 1 ? 'A card' : `${lost.length} cards`} picked earlier {lost.length === 1 ? 'is' : 'are'} not in this season's battlepack.{' '}
          <button className="button button--quiet" onClick={() => onChange(value.filter((id) => !lost.includes(id)))}>
            Take off
          </button>
        </p>
      )}
      {pack && (
        <ul className="bpack__pick">
          {pack.cards.map((card) => {
            const on = value.includes(card.id)
            return (
              <li key={card.id} className={`bpack__pickRow${on ? ' bpack__pickRow--on' : ''}`}>
                <label className="bpack__pickLabel">
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!on && full}
                    onChange={() => onChange(on ? value.filter((id) => id !== card.id) : [...value, card.id])}
                  />
                  <span>
                    {card.name} <span className="muted">· {card.tactics.map((t) => t.name).join(' › ')}</span>
                  </span>
                </label>
                <details className="aoslist__rule">
                  <summary className="tap">{card.name}: the card</summary>
                  <TacticsCardBody card={card} />
                </details>
              </li>
            )
          })}
        </ul>
      )}
      <PackSource {...battlepack} />
    </div>
  )
}

/** A choice of one rule group (formation, lore) with its rules shown under it. */
function GroupChoice({ label, groups, value, onChange }: { label: string; groups: readonly AosRuleGroup[]; value: string | undefined; onChange: (name: string) => void }) {
  if (groups.length === 0) return null
  const chosen = groups.find((g) => g.name === value)
  return (
    <div className="aoslist__choice">
      <label>
        <span>
          {label}
          {chosen?.points !== undefined && <span className="aoslist__cost"> — {chosen.points ? `${chosen.points} pts` : 'free'}</span>}
        </span>
        <select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">None</option>
          {groups.map((g) => (
            <option key={g.name} value={g.name}>
              {g.name}
              {g.points ? ` (${g.points} pts)` : ''}
            </option>
          ))}
        </select>
      </label>
      {chosen && (
        <details className="aoslist__rule">
          <summary className="tap">{chosen.name}: the rules</summary>
          <dl className="sheet__abilities">
            {chosen.abilities.map((a) => (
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
        </details>
      )}
    </div>
  )
}

/** A choice of one warscroll (faction terrain, a Regiment of Renown), with what it brings. */
function SheetChoice({ label, sheets, value, onChange }: { label: string; sheets: readonly Datasheet[]; value: string | undefined; onChange: (id: string) => void }) {
  if (sheets.length === 0) return null
  const chosen = sheets.find((s) => s.id === value)
  return (
    <div className="aoslist__choice">
      <label>
        {label}
        <select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">None</option>
          {sheets.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({unitCost(s)} pts)
            </option>
          ))}
        </select>
      </label>
      {chosen && (
        <details className="aoslist__rule">
          <summary className="tap">{chosen.name}: what it brings</summary>
          {chosen.aos?.renown && (
            <ul className="sheet__plain">
              {chosen.aos.renown.members.map((m, i) => (
                <li key={i}>
                  {m.label}
                  {m.count && m.count !== '1' ? ` (${m.count})` : ''}
                </li>
              ))}
            </ul>
          )}
          <DatasheetBody sheet={chosen} game="aos" stats={chosen.stats.some((l) => l.sv)} />
        </details>
      )}
    </div>
  )
}
