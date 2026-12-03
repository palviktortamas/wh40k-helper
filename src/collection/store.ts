/** The collection on the device (IndexedDB, one record per datasheet per faction). */

import { db } from '@/data/db'
import { recordDeletion } from '@/sync/client'
import { collectionId, type CollectionEntry } from './types'
import { foldVariantRows } from './collection'
import type { Datasheet } from '@/data/model'

export const getCollection = (catalogueId: string): Promise<CollectionEntry[]> =>
  db.collection.where('catalogueId').equals(catalogueId).toArray()

export function newEntry(
  catalogueId: string,
  entryId: string,
  name: string,
  counts: { bought?: number; planned?: number },
): CollectionEntry {
  return {
    id: collectionId(catalogueId, entryId),
    catalogueId,
    entryId,
    name,
    bought: counts.bought ?? 0,
    assembled: 0,
    painted: 0,
    planned: counts.planned ?? 0,
    updatedAt: Date.now(),
  }
}

/** Saves a row; a row with nothing bought or planned is no longer part of the collection. */
export async function saveEntry(entry: CollectionEntry): Promise<void> {
  if (entry.bought <= 0 && (entry.planned ?? 0) <= 0) {
    await db.collection.delete(entry.id)
    // So a synced device removes the row too (spec §4.4).
    await recordDeletion('collection', entry.id)
  } else await db.collection.put({ ...entry, updatedAt: Date.now() })
}

/**
 * Moves rows kept under a season's alternative warscroll onto the regular
 * warscroll's row (the same models). Returns whether anything moved.
 */
export async function foldVariants(catalogueId: string, sheets: readonly Datasheet[]): Promise<boolean> {
  const byId = new Map(sheets.map((s) => [s.id, s]))
  const variantOf = new Map<string, { id: string; name: string }>()
  for (const s of sheets) {
    const base = s.aos?.variantOf ? byId.get(s.aos.variantOf) : undefined
    if (base) variantOf.set(s.id, { id: base.id, name: base.name })
  }
  if (variantOf.size === 0) return false
  const { save, remove } = foldVariantRows(await getCollection(catalogueId), variantOf, (entryId) => collectionId(catalogueId, entryId))
  if (remove.length === 0) return false
  for (const entry of save) await saveEntry(entry)
  for (const id of remove) {
    await db.collection.delete(id)
    await recordDeletion('collection', id)
  }
  return true
}
