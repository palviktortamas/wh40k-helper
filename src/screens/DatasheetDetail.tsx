import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getCatalogue } from '@/data/worker/client'
import type { CatalogueRecord } from '@/data/db'
import { DatasheetBody } from './DatasheetBody'
import { gameOf } from '@/data/games'
import './Datasheets.css'

export function DatasheetDetail() {
  const { catalogueId, datasheetId } = useParams<{ catalogueId: string; datasheetId: string }>()
  const [record, setRecord] = useState<CatalogueRecord | null>(null)

  useEffect(() => {
    if (!catalogueId) return
    void getCatalogue(catalogueId).then((r) => setRecord(r ?? null))
  }, [catalogueId])

  if (!record) return <p>Loading…</p>
  const sheet = record.parsed.datasheets.find((d) => d.id === datasheetId)
  if (!sheet) return <p>That datasheet is not in the installed data.</p>

  return (
    <article className="sheet">
      <Link className="sheet__back tap" to={`/datasheets/${encodeURIComponent(record.id)}`}>
        ‹ {record.name}
      </Link>
      <h2>{sheet.name}</h2>
      <p className="sheet__meta">
        {sheet.role}
        {sheet.variant ? ` · ${sheet.variant}` : ''}
        {/* The capacity is a sentence, not a subtitle — it reads in the ability list. */}
      </p>

      <DatasheetBody sheet={sheet} game={gameOf(record.parsed)} />
    </article>
  )
}
