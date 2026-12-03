/**
 * One set of points for all of the owner's devices.
 *
 * The points used to come with a faction's install, from the Munitorum Field
 * Manual mirror — so each device kept whatever was current the day it
 * installed, and the mirror is gone now anyway. Instead, any device can fetch
 * the points from Wahapedia's export (through the owner's server), and the
 * table is kept in a setting, `points.<faction>`. Settings are saved to the
 * server like everything else, so the other devices receive the same table and
 * apply it the next time they start or sync.
 */

import { getSetting, setSetting } from './db'
import { getInstalledCatalogues, reparseAndSave } from './worker/client'
import type { MfmCatalogue } from './mfm/parse'
import { buildPointsTable, POINTS_FILES, WAHAPEDIA_EXPORT, type WahapediaPointsFiles } from './wahapedia/points'
import { fetchThroughServer } from '@/sync/server'

export type SharedPoints = {
  /** The export's own date, "2026-11-23 01:43:36". */
  version: string
  fetchedAt: number
  table: MfmCatalogue
}

/** The setting holding a faction's table; keyed by name, which every device's install shares. */
export const pointsKey = (catalogueName: string): string => `points.${catalogueName}`

export const getSharedPoints = (catalogueName: string): Promise<SharedPoints | undefined> =>
  getSetting<SharedPoints | undefined>(pointsKey(catalogueName), undefined)

let applying: Promise<number> | undefined

/**
 * Puts each installed faction on the points its shared setting holds, where it
 * is not on them already. Returns how many factions changed. Runs at start and
 * after every sync; one run at a time.
 */
export function applySharedPoints(): Promise<number> {
  applying ??= (async () => {
    let changed = 0
    try {
      for (const record of (await getInstalledCatalogues()).filter((r) => r.parsed.game !== 'aos')) {
        const shared = await getSharedPoints(record.name)
        if (!shared) continue
        const text = JSON.stringify(shared.table)
        if (record.raw.points === text) continue
        try {
          await reparseAndSave({ ...record, raw: { ...record.raw, points: text } })
          changed++
        } catch (error) {
          console.warn(`Could not apply the points to ${record.name}:`, error)
        }
      }
    } finally {
      applying = undefined
    }
    if (changed > 0) window.dispatchEvent(new Event(POINTS_CHANGED))
    return changed
  })()
  return applying
}

/** Fired on `window` when an installed faction's points changed. */
export const POINTS_CHANGED = 'wh40k:points-changed'

/**
 * Fetches the export through the server, builds a table for every installed
 * faction, saves it (which shares it) and applies it here. Returns the export's date.
 */
export async function updatePointsFromWahapedia(onStep?: (step: string) => void): Promise<string> {
  // Age of Sigmar factions come with their points (`aos/install.ts`).
  const installed = (await getInstalledCatalogues()).filter((r) => r.parsed.game !== 'aos')
  if (installed.length === 0) throw new Error('Install a faction first.')
  const files = {} as WahapediaPointsFiles
  for (const [key, file] of Object.entries(POINTS_FILES) as [keyof WahapediaPointsFiles, string][]) {
    onStep?.(`Downloading ${file}`)
    files[key] = await fetchThroughServer(`${WAHAPEDIA_EXPORT}/${file}`)
  }
  onStep?.('Building the points')
  let version = ''
  for (const record of installed) {
    const table = buildPointsTable(files, {
      datasheets: record.parsed.datasheets.map((d) => d.name),
      detachments: record.parsed.detachments.map((d) => d.name),
    })
    if (table.units.length === 0) throw new Error(`Wahapedia's export held no points for ${record.name}.`)
    version = table.version
    await setSetting(pointsKey(record.name), { version: table.version, fetchedAt: Date.now(), table } satisfies SharedPoints)
  }
  onStep?.('Applying')
  await applySharedPoints()
  return version
}
