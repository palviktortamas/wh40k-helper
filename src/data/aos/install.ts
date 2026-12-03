/**
 * Installing an Age of Sigmar faction, and keeping every device of the account
 * on the same one.
 *
 * The device that installs fetches Wahapedia's export through the owner's
 * server, cuts the faction out of it, completes the texts the export cut short
 * from the site's pages (`fullText.ts`), and saves that bundle as the setting
 * `aos.faction.<id>`. Settings are saved to the server like everything else,
 * so the other devices receive the bundle and build the faction from it — no
 * download of their own, and never a different version.
 */

import { db, getSetting, setSetting } from '../db'
import type { CatalogueRecord } from '../db'
import { fetchThroughServer } from '@/sync/server'
import { abilityBlocks, battleProfilePoints, commandBlocks, fullTextKey, isCut, pagesToComplete } from './fullText'
import {
  AOS_EXPORT,
  AOS_FILES,
  AOS_PARSER_VERSION,
  aosCatalogueId,
  cutBundle,
  listAosFactions,
  parseAosFaction,
  type AosBundle,
  type AosExport,
} from './parse'
import { parsePipeCsv } from '@/stratagems/parseCsv'

const KEY_PREFIX = 'aos.faction.'
export const aosFactionKey = (factionId: string) => `${KEY_PREFIX}${factionId}`

/** The factions the export offers (one small file). */
export async function fetchAosFactions(): Promise<{ id: string; name: string }[]> {
  return listAosFactions(await fetchThroughServer(`${AOS_EXPORT}/${AOS_FILES.factions}`))
}

/** Downloads the export and builds one faction's bundle, its cut texts completed. */
export async function downloadAosFaction(factionId: string, onStep?: (step: string) => void): Promise<AosBundle> {
  const full = {} as AosExport
  for (const [key, file] of Object.entries(AOS_FILES) as [keyof AosExport, string][]) {
    onStep?.(`Downloading ${file}`)
    full[key] = await fetchThroughServer(`${AOS_EXPORT}/${file}`)
  }
  const bundle = cutBundle(full, factionId)
  const factionPage = parsePipeCsv(full.factions).find((f) => f['id'] === factionId)?.['link'] ?? ''
  const abilities = parsePipeCsv(bundle.files.abilities)
  const rules = parsePipeCsv(bundle.files.factionAbilities)
  const warscrolls = parsePipeCsv(bundle.files.warscrolls).map((w) => ({
    id: w['id'] ?? '',
    link: w['link'] ?? '',
    descriptions: abilities.filter((a) => a['warscroll_id'] === w['id']).map((a) => a['description'] ?? ''),
  }))
  const completing = pagesToComplete({
    factionPage,
    warscrolls,
    factionDescriptions: rules.map((r) => r['description'] ?? ''),
  })
  // The faction page is always read: its battle profiles hold the points of formations, lores and enhancements.
  const pages = factionPage && !completing.includes(factionPage) ? [factionPage, ...completing] : completing
  let profilePoints: Record<string, number> | undefined
  const fullTexts: Record<string, string> = {}
  for (const [i, page] of pages.entries()) {
    onStep?.(`Reading the faction's pages (${i + 1}/${pages.length})`)
    let blocks: Map<string, string>
    try {
      const html = await fetchThroughServer(page)
      if (page === factionPage) profilePoints = Object.fromEntries(battleProfilePoints(html))
      blocks = abilityBlocks(html)
    } catch {
      continue // The export's own text, cut short, is still better than none.
    }
    if (page === factionPage) {
      for (const r of rules) {
        const text = blocks.get(fullTextKey(r['name'] ?? ''))
        if (text && isCut(r['description'] ?? '')) fullTexts[`faction|${fullTextKey(r['name'] ?? '')}`] = text
      }
    }
    for (const w of warscrolls.filter((x) => x.link === page)) {
      for (const a of abilities.filter((x) => x['warscroll_id'] === w.id && isCut(x['description'] ?? ''))) {
        const text = blocks.get(fullTextKey(a['name'] ?? ''))
        if (text) fullTexts[`${w.id}|${fullTextKey(a['name'] ?? '')}`] = text
      }
    }
  }
  // The core rules' commands (Rally, All-out Attack…): the same for every faction, read once per install.
  let coreCommands: AosBundle['coreCommands']
  try {
    onStep?.('Reading the core rules')
    coreCommands = commandBlocks(await fetchThroughServer(`${AOS_EXPORT}/the-rules/the-core-rules/`))
  } catch {
    coreCommands = undefined
  }
  return { ...bundle, fullTexts, ...(profilePoints ? { profilePoints } : {}), ...(coreCommands?.length ? { coreCommands } : {}) }
}

/** Installs (or updates) a faction here and shares it with the account's other devices. */
export async function installAosFaction(factionId: string, onStep?: (step: string) => void): Promise<void> {
  const bundle = await downloadAosFaction(factionId, onStep)
  onStep?.('Saving')
  await setSetting(aosFactionKey(factionId), bundle)
  await applyAosFactions()
}

/** Removes a faction from every device of the account (the shared setting is emptied, not deleted). */
export async function removeAosFaction(factionId: string): Promise<void> {
  await setSetting(aosFactionKey(factionId), null)
  await applyAosFactions()
}

/** The catalogue record a bundle makes. */
function recordOf(bundle: AosBundle, installedAt: number): CatalogueRecord {
  return {
    id: aosCatalogueId(bundle.factionId),
    name: bundle.factionName,
    revision: 0,
    installedAt,
    parsed: parseAosFaction(bundle),
    aosParserVersion: AOS_PARSER_VERSION,
    raw: { catalogue: '', gameSystem: '' },
    versions: { bsdataRevision: 0, pointsVersion: bundle.version },
  }
}

let applying: Promise<number> | undefined

/**
 * Puts this device on the factions the account's settings hold: builds the
 * ones it lacks or holds at another version, and removes the emptied ones.
 * Runs at start, after every sync and after an install; one run at a time.
 */
export function applyAosFactions(): Promise<number> {
  applying ??= (async () => {
    let changed = 0
    try {
      const rows = await db.settings.where('key').startsWith(KEY_PREFIX).toArray()
      for (const row of rows) {
        const factionId = row.key.slice(KEY_PREFIX.length)
        const id = aosCatalogueId(factionId)
        const current = await db.catalogues.get(id)
        const bundle = row.value as AosBundle | null
        if (!bundle) {
          if (current) {
            await db.transaction('rw', db.catalogues, db.health, async () => {
              await db.catalogues.delete(id)
              await db.health.delete(id)
            })
            changed++
          }
          continue
        }
        if (current && current.versions.pointsVersion === bundle.version && current.aosParserVersion === AOS_PARSER_VERSION) continue
        try {
          await db.catalogues.put(recordOf(bundle, row.updatedAt ?? Date.now()))
          changed++
        } catch (error) {
          console.warn(`Could not build ${bundle.factionName}:`, error)
        }
      }
    } finally {
      applying = undefined
    }
    if (changed > 0) window.dispatchEvent(new Event(AOS_FACTIONS_CHANGED))
    return changed
  })()
  return applying
}

/** Fired on `window` when an Age of Sigmar faction arrived, changed or went. */
export const AOS_FACTIONS_CHANGED = 'wh40k:aos-factions-changed'

/** The bundle a faction was built from, for its export date. */
export const getAosBundle = (factionId: string) => getSetting<AosBundle | null>(aosFactionKey(factionId), null)
