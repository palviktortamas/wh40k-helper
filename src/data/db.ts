import Dexie, { type EntityTable } from 'dexie'
import type { ParsedCatalogue } from './model'
import type { Discrepancy, Unmatched } from './link/merge'
import type { Roster } from '@/roster/types'
import type { Game } from '@/play/types'
import type { MissionDeck } from '@/missions/types'
import type { ReminderOverride } from '@/reminders/types'
import type { StratagemSet } from '@/stratagems/types'
import type { CollectionEntry } from '@/collection/types'
import { migrateGameToManyDetachments } from '@/play/migrate'

/**
 * All app state lives in IndexedDB — localStorage is never used for primary
 * data. Stores are added per phase; each addition gets its own Dexie version so
 * existing rosters survive an app update.
 */

export type SettingRecord = {
  key: string
  value: unknown
  /** When it was last set, so a newer choice on another device wins. Absent on old records. */
  updatedAt?: number
}

/**
 * An installed faction. The parsed model is what the UI reads; the raw payloads
 * are kept so a later app version can re-parse without going back to the
 * network (spec §4.2) — and so the app stays usable offline after an upgrade.
 */
export type CatalogueRecord = {
  id: string
  name: string
  slug?: string
  revision: number
  installedAt: number
  parsed: ParsedCatalogue
  /** `PARSER_VERSION` that produced `parsed`; older records are re-parsed from `raw` at app start. */
  parserVersion?: number
  /** Age of Sigmar: `AOS_PARSER_VERSION` that built `parsed` from the faction's shared bundle. */
  aosParserVersion?: number
  /** Source file text, kept verbatim for re-parsing. */
  raw: {
    catalogue: string
    gameSystem: string
    mfm?: string
    /**
     * The points table built from Wahapedia's export (`data/wahapedia/points.ts`),
     * as JSON. Applied after the manual, so it wins; shared between the owner's
     * devices through a synced setting (`data/sharedPoints.ts`).
     */
    points?: string
    /** Linked library catalogues by file name, when the catalogue imports any. */
    libraries?: Record<string, string>
  }
  versions: { bsdataRevision: number; mfmVersion?: string; /** Wahapedia export date of the points in use. */ pointsVersion?: string }
}

/** Cross-source check results, per spec §4.1's Data Health screen. */
export type HealthRecord = {
  catalogueId: string
  checkedAt: number
  discrepancies: Discrepancy[]
  unmatched: Unmatched[]
  matchedDatasheets: number
  matchedDetachments: number
}

/**
 * A user's decision about one discrepancy. Keyed by the discrepancy key so it
 * survives data updates, and included in the backup export.
 */
export type OverrideRecord = {
  key: string
  value: string
  note?: string
  decidedAt: number
}

const db = new Dexie('wh40k-helper') as Dexie & {
  settings: EntityTable<SettingRecord, 'key'>
  catalogues: EntityTable<CatalogueRecord, 'id'>
  health: EntityTable<HealthRecord, 'catalogueId'>
  overrides: EntityTable<OverrideRecord, 'key'>
  rosters: EntityTable<Roster, 'id'>
  games: EntityTable<Game, 'id'>
  missions: EntityTable<MissionDeck, 'id'>
  reminderOverrides: EntityTable<ReminderOverride, 'id'>
  stratagems: EntityTable<StratagemSet, 'id'>
  collection: EntityTable<CollectionEntry, 'id'>
}

db.version(1).stores({
  settings: 'key',
})

db.version(2).stores({
  settings: 'key',
  catalogues: 'id, name',
  health: 'catalogueId',
  overrides: 'key',
})

db.version(3).stores({
  settings: 'key',
  catalogues: 'id, name',
  health: 'catalogueId',
  overrides: 'key',
  rosters: 'id, catalogueId, updatedAt',
})

/**
 * v4: roster configuration (battle size, detachment, force disposition) became
 * real selections, and the Warlord became the data's own upgrade selection.
 * The old `detachmentId` / `warlordSelectionId` fields are parked as `pending*`
 * so `normaliseRoster` can convert them once it has the catalogue graph, which
 * a storage migration does not.
 */
db.version(4)
  .stores({
    settings: 'key',
    catalogues: 'id, name',
    health: 'catalogueId',
    overrides: 'key',
    rosters: 'id, catalogueId, updatedAt',
  })
  .upgrade((tx) =>
    tx
      .table('rosters')
      .toCollection()
      .modify((roster: Record<string, unknown>) => {
        if (!Array.isArray(roster['configuration'])) roster['configuration'] = []
        if (typeof roster['detachmentId'] === 'string') {
          roster['pendingDetachmentId'] = roster['detachmentId']
        }
        if (typeof roster['warlordSelectionId'] === 'string') {
          roster['pendingWarlordSelectionId'] = roster['warlordSelectionId']
        }
        delete roster['detachmentId']
        delete roster['warlordSelectionId']
      }),
  )

/** v5: Play Mode games (Phase 3). */
db.version(5).stores({
  settings: 'key',
  catalogues: 'id, name',
  health: 'catalogueId',
  overrides: 'key',
  rosters: 'id, catalogueId, updatedAt',
  games: 'id, rosterId, status, updatedAt',
})

/** v6: the imported mission deck (Phase 4). */
db.version(6).stores({
  settings: 'key',
  catalogues: 'id, name',
  health: 'catalogueId',
  overrides: 'key',
  rosters: 'id, catalogueId, updatedAt',
  games: 'id, rosterId, status, updatedAt',
  missions: 'id',
})

/** v7: per-rule reminder overrides (Phase 5). */
db.version(7).stores({
  settings: 'key',
  catalogues: 'id, name',
  health: 'catalogueId',
  overrides: 'key',
  rosters: 'id, catalogueId, updatedAt',
  games: 'id, rosterId, status, updatedAt',
  missions: 'id',
  reminderOverrides: 'id',
})

/** v8: the imported stratagem set (Wahapedia export). */
db.version(8).stores({
  settings: 'key',
  catalogues: 'id, name',
  health: 'catalogueId',
  overrides: 'key',
  rosters: 'id, catalogueId, updatedAt',
  games: 'id, rosterId, status, updatedAt',
  missions: 'id',
  reminderOverrides: 'id',
  stratagems: 'id',
})

/** v9: an army may hold several detachments (11e Detachment Points budget). */
db.version(9)
  .stores({
    settings: 'key',
    catalogues: 'id, name',
    health: 'catalogueId',
    overrides: 'key',
    rosters: 'id, catalogueId, updatedAt',
    games: 'id, rosterId, status, updatedAt',
    missions: 'id',
    reminderOverrides: 'id',
    stratagems: 'id',
  })
  .upgrade((tx) =>
    tx
      .table('games')
      .toCollection()
      .modify((game: Record<string, unknown>) => migrateGameToManyDetachments(game)),
  )

/** v10: the owner's collection — models bought, assembled and painted per datasheet. */
db.version(10).stores({
  settings: 'key',
  catalogues: 'id, name',
  health: 'catalogueId',
  overrides: 'key',
  rosters: 'id, catalogueId, updatedAt',
  games: 'id, rosterId, status, updatedAt',
  missions: 'id',
  reminderOverrides: 'id',
  stratagems: 'id',
  collection: 'id, catalogueId',
})

export { db }

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key)
  return row === undefined ? fallback : (row.value as T)
}

/**
 * Settings that belong to this device alone and never leave it — not in a
 * backup, not to the server: the login, the save bookkeeping, the last backup date.
 */
export const isDeviceSetting = (key: string): boolean =>
  key.startsWith('auth.') || key.startsWith('sync.') || key === 'backup.last'

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value, updatedAt: Date.now() })
}
