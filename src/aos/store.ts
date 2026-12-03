/**
 * Age of Sigmar lists on the device. They live in the same `rosters` table as
 * the 40k lists, marked `game: 'aos'`, so they are saved to the owner's server,
 * backed up and deleted across devices exactly like those.
 */

import { db } from '@/data/db'
import type { CatalogueRecord } from '@/data/db'
import type { Roster } from '@/roster/types'
import { recordDeletion } from '@/sync/client'
import type { AosList } from './types'

const newListId = () => `aos-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

export function newAosList(catalogue: CatalogueRecord, name: string, pointsLimit: number, seasonal = false): AosList {
  const now = Date.now()
  return {
    id: newListId(),
    name,
    game: 'aos',
    catalogueId: catalogue.id,
    pointsLimit,
    ...(seasonal ? { seasonal: true } : {}),
    regiments: [],
    auxiliary: [],
    enhancements: [],
    createdAt: now,
    updatedAt: now,
    builtWith: { version: catalogue.versions.pointsVersion ?? '' },
  }
}

const isAos = (row: unknown): row is AosList => (row as { game?: string } | undefined)?.game === 'aos'

export const listAosLists = async (): Promise<AosList[]> =>
  (await db.rosters.orderBy('updatedAt').reverse().toArray()).filter(isAos) as unknown as AosList[]

export async function getAosList(id: string): Promise<AosList | undefined> {
  const row = await db.rosters.get(id)
  return isAos(row) ? (row as unknown as AosList) : undefined
}

export async function saveAosList(list: AosList): Promise<void> {
  await db.rosters.put({ ...list, updatedAt: Date.now() } as unknown as Roster)
}

export async function deleteAosList(id: string): Promise<void> {
  await db.rosters.delete(id)
  await recordDeletion('rosters', id)
}

export async function duplicateAosList(list: AosList): Promise<AosList> {
  const copy: AosList = { ...structuredClone(list), id: newListId(), name: `${list.name} (copy)`, createdAt: Date.now(), updatedAt: Date.now() }
  await db.rosters.put(copy as unknown as Roster)
  return copy
}
