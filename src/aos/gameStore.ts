/**
 * Age of Sigmar games on the device, in the synced `games` table beside the 40k
 * games (marked `game: 'aos'`), so they are saved, backed up and deleted across
 * devices like those.
 */

import { db } from '@/data/db'
import type { Game } from '@/play/types'
import { recordDeletion } from '@/sync/client'
import type { AosGame } from './gameTypes'

const isAos = (row: unknown): boolean => (row as { game?: string } | undefined)?.game === 'aos'

export const listAosGames = async (): Promise<AosGame[]> =>
  (await db.games.orderBy('updatedAt').reverse().toArray()).filter(isAos) as unknown as AosGame[]

export async function getAosGame(id: string): Promise<AosGame | undefined> {
  const row = await db.games.get(id)
  return isAos(row) ? (row as unknown as AosGame) : undefined
}

export async function saveAosGame(game: AosGame): Promise<AosGame> {
  const saved = { ...game, updatedAt: Date.now() }
  await db.games.put(saved as unknown as Game)
  return saved
}

export async function deleteAosGame(id: string): Promise<void> {
  await db.games.delete(id)
  await recordDeletion('games', id)
}
