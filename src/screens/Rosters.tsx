import { useCallback, useEffect, useState } from 'react'
import { ask, tell } from '@/app/dialogs'
import { Link, useNavigate } from 'react-router-dom'
import { getInstalledCatalogues } from '@/data/worker/client'
import type { CatalogueRecord } from '@/data/db'
import {
  deleteRoster,
  duplicateRoster,
  graphFor,
  listRosters,
  newRoster,
  normaliseRoster,
  saveRoster,
  validate,
} from '@/roster/store'
import type { Roster } from '@/roster/types'
import { PointsLimitField } from './PointsLimitField'
import { adoptRoster, exportRosterJson, parseRosterEnvelope, shareText } from '@/roster/transfer'
import { lastBackupAt } from '@/data/backup'
import { storageState } from '@/data/persist'
import { SYNCED } from '@/sync/engine'
import { deleteAosList, duplicateAosList, listAosLists, newAosList, saveAosList } from '@/aos/store'
import { bookOf } from '@/aos/book'
import { pointsOf, seasonalLabels, validateAosList } from '@/aos/army'
import type { AosList } from '@/aos/types'
import './Rosters.css'

/** How old a backup may get before the Rosters screen mentions it, when the browser may clear storage. */
const BACKUP_NUDGE_DAYS = 14

export function Rosters() {
  const navigate = useNavigate()
  const [rosters, setRosters] = useState<Roster[]>([])
  const [aosLists, setAosLists] = useState<AosList[]>([])
  const [catalogues, setCatalogues] = useState<CatalogueRecord[]>([])
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [catalogueId, setCatalogueId] = useState('')
  const [limit, setLimit] = useState<number>(2000)
  /** An Age of Sigmar list: the season's alternative warscrolls, decided when it is made. */
  const [seasonal, setSeasonal] = useState(false)
  const [importing, setImporting] = useState(false)
  const [pasted, setPasted] = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const [backupDue, setBackupDue] = useState(false)

  const refresh = useCallback(async () => {
    setRosters(await listRosters())
    setAosLists(await listAosLists())
    const installed = await getInstalledCatalogues()
    setCatalogues(installed)
    setCatalogueId((current) => current || (installed[0]?.id ?? ''))
  }, [])

  useEffect(() => {
    void refresh()
    // Saving may bring rosters made on another device.
    const onSynced = () => void refresh()
    window.addEventListener(SYNCED, onSynced)
    return () => window.removeEventListener(SYNCED, onSynced)
  }, [refresh])

  // Only worth saying when the browser has not promised to keep the data.
  useEffect(() => {
    void Promise.all([storageState(), lastBackupAt()]).then(([storage, last]) =>
      setBackupDue(
        storage.persisted !== true && (last === null || Date.now() - last > BACKUP_NUDGE_DAYS * 86_400_000),
      ),
    )
  }, [])

  const create = async () => {
    const catalogue = catalogues.find((c) => c.id === catalogueId)
    if (!catalogue) return
    // An Age of Sigmar faction gets its own builder (screens/AosListEditor.tsx).
    if (catalogue.parsed.game === 'aos') {
      const list = newAosList(catalogue, name.trim() || 'New army', limit, seasonal)
      await saveAosList(list)
      navigate(`/aos/${encodeURIComponent(list.id)}`)
      return
    }
    const roster = newRoster(catalogue, name.trim() || 'New army', limit)
    await saveRoster(roster)
    navigate(`/rosters/${encodeURIComponent(roster.id)}`)
  }

  // Import a roster exported on another device (spec §4.4). The receiving
  // device validates it against its own installed data.
  const importText = async (text: string) => {
    setImportError(null)
    try {
      const envelope = parseRosterEnvelope(text)
      const roster = adoptRoster(envelope.roster, rosters.map((r) => r.name))
      await saveRoster(roster)
      if (!catalogues.some((c) => c.id === roster.catalogueId)) {
        void tell({ title: 'Imported', message: `Install "${envelope.catalogueName}" under Data to edit and validate it.` })
      }
      setImporting(false)
      setPasted('')
      await refresh()
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e))
    }
  }

  if (catalogues.length === 0) {
    return (
      <section>
        <h2>Rosters</h2>
        <p>
          No faction data installed yet. Open <Link to="/data">Data</Link> and install a faction
          first.
        </p>
        <p className="muted">
          Lists gone after the app sat unused? Restore a backup file under{' '}
          <Link to="/settings">Settings</Link>.
        </p>
      </section>
    )
  }

  return (
    <section className="rosters">
      <h2>Rosters</h2>

      {creating ? (
        <div className="rosters__form">
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New army" />
          </label>
          <label>
            Faction
            <select value={catalogueId} onChange={(e) => setCatalogueId(e.target.value)}>
              {catalogues.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.parsed.game === 'aos' ? ' (Age of Sigmar)' : ''}
                </option>
              ))}
            </select>
          </label>
          <PointsLimitField label="Points limit" value={limit} onChange={setLimit} />
          {(() => {
            const chosen = catalogues.find((c) => c.id === catalogueId)
            if (chosen?.parsed.game !== 'aos') return null
            return seasonalLabels(bookOf(chosen)).map((label) => (
              <label key={label} className="rosters__check">
                <input type="checkbox" checked={seasonal} onChange={(e) => setSeasonal(e.target.checked)} />
                Use {label} warscrolls (all of them, instead of the regular ones)
              </label>
            ))
          })()}
          <div className="rosters__formActions">
            <button className="button" onClick={() => void create()}>
              Create
            </button>
            <button className="button button--quiet" onClick={() => setCreating(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : importing ? (
        <div className="rosters__form">
          <label>
            Paste an exported roster
            <textarea
              className="rosters__paste"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={6}
              placeholder='{"app":"wh40k-helper","kind":"roster",…}'
            />
          </label>
          <label>
            …or pick the file
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void file.text().then(importText)
              }}
            />
          </label>
          {importError && (
            <p className="issues__item issues__item--error" role="alert">
              {importError}
            </p>
          )}
          <div className="rosters__formActions">
            <button className="button" disabled={!pasted.trim()} onClick={() => void importText(pasted)}>
              Import
            </button>
            <button
              className="button button--quiet"
              onClick={() => {
                setImporting(false)
                setImportError(null)
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="rosters__controls">
          <button className="button" onClick={() => setCreating(true)}>
            New roster
          </button>
          <button className="button button--quiet" onClick={() => setImporting(true)}>
            Import
          </button>
        </div>
      )}

      {aosLists.length > 0 && (
        <ul className="rosters__list">
          {aosLists.map((list) => (
            <AosListCard
              key={list.id}
              list={list}
              catalogue={catalogues.find((c) => c.id === list.catalogueId)}
              onChanged={refresh}
            />
          ))}
        </ul>
      )}

      {rosters.length === 0 && aosLists.length === 0 ? (
        <p className="muted">
          No rosters yet. Had some before? Restore a backup under <Link to="/settings">Settings</Link>.
        </p>
      ) : (
        <ul className="rosters__list">
          {rosters.map((roster) => (
            <RosterCard
              key={roster.id}
              roster={roster}
              catalogue={catalogues.find((c) => c.id === roster.catalogueId)}
              onChanged={refresh}
            />
          ))}
        </ul>
      )}

      {backupDue && rosters.length > 0 && (
        <p className="issues__item issues__item--warning">
          This browser may clear its data when the app goes unused.{' '}
          <Link to="/settings">Save a backup</Link> of your lists.
        </p>
      )}
    </section>
  )
}

/** An Age of Sigmar list on the Rosters screen: points, legality, duplicate, delete. */
function AosListCard({ list, catalogue, onChanged }: { list: AosList; catalogue: CatalogueRecord | undefined; onChanged: () => Promise<void> }) {
  const book = catalogue ? bookOf(catalogue, list) : undefined
  const errors = book ? validateAosList(list, book).filter((i) => i.severity === 'error').length : undefined
  const points = book ? pointsOf(list, book).total : undefined
  return (
    <li className="rosters__card">
      <Link className="rosters__link tap" to={`/aos/${encodeURIComponent(list.id)}`}>
        <span className="rosters__name">{list.name}</span>
        <span className="muted">
          {catalogue?.name ?? 'Faction not installed'} · Age of Sigmar
          {list.formation ? ` · ${list.formation}` : ''}
        </span>
        <span className="muted">
          {points ?? '—'} / {list.pointsLimit} pts
        </span>
      </Link>
      <div className="rosters__cardActions">
        {errors !== undefined && (
          <span className={`badge ${errors === 0 ? 'badge--ok' : 'badge--error'}`}>{errors === 0 ? '✓ Legal' : `✕ ${errors} errors`}</span>
        )}
        <button
          className="button button--quiet"
          onClick={async () => {
            await duplicateAosList(list)
            await onChanged()
          }}
        >
          Duplicate
        </button>
        <button
          className="button button--quiet"
          onClick={async () => {
            if (!(await ask({ title: `Delete "${list.name}"?`, message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true }))) return
            await deleteAosList(list.id)
            await onChanged()
          }}
        >
          Delete
        </button>
      </div>
    </li>
  )
}

function RosterCard({
  roster,
  catalogue,
  onChanged,
}: {
  roster: Roster
  catalogue: CatalogueRecord | undefined
  onChanged: () => Promise<void>
}) {
  // Validation is cheap enough to run per card, and the badge is the whole point.
  // Older rosters are normalised in memory only; the editor saves the upgrade.
  const validation = catalogue
    ? validate(normaliseRoster(roster, graphFor(catalogue)), graphFor(catalogue), catalogue.parsed.datasheets, catalogue.parsed.detachments)
    : undefined
  const detachment = validation?.detachments.map((d) => d.name).join(' + ')

  return (
    <li className="rosters__card">
      <Link className="rosters__link tap" to={`/rosters/${encodeURIComponent(roster.id)}`}>
        <span className="rosters__name">{roster.name}</span>
        <span className="muted">
          {catalogue?.name ?? 'Faction not installed'}
          {detachment ? ` · ${detachment}` : ''}
        </span>
        <span className="muted">
          {validation ? `${validation.points}` : '—'} / {roster.pointsLimit} pts
        </span>
      </Link>
      <div className="rosters__cardActions">
        {validation && (
          <span className={`badge ${validation.legal ? 'badge--ok' : 'badge--error'}`}>
            {validation.legal ? '✓ Legal' : `✕ ${validation.errors.length} errors`}
          </span>
        )}
        <button
          className="button button--quiet"
          onClick={async () => {
            await duplicateRoster(roster)
            await onChanged()
          }}
        >
          Duplicate
        </button>
        <button
          className="button button--quiet"
          onClick={async () => {
            // Phone: share sheet. PC: clipboard. Paste it into "Import" on the other device.
            const outcome = await shareText(
              roster.name,
              exportRosterJson(roster, catalogue?.name ?? 'Unknown faction'),
            )
            if (outcome === 'copied') void tell({ title: 'Roster copied', message: 'Paste it into "Import" on the other device.' })
          }}
        >
          Share
        </button>
        <button
          className="button button--quiet"
          onClick={async () => {
            if (!(await ask({ title: `Delete "${roster.name}"?`, message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true }))) return
            await deleteRoster(roster.id)
            await onChanged()
          }}
        >
          Delete
        </button>
      </div>
    </li>
  )
}
