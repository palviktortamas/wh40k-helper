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
import type { Ability } from '../model'
import { fetchThroughServer } from '@/sync/server'
import { abilityBlocks, battleProfilePoints, commandBlocks, fullTextKey, isCut, pagesToComplete, warscrollPagePoints } from './fullText'
import {
  AOS_EXPORT,
  AOS_FILES,
  AOS_PARSER_VERSION,
  aosCatalogueId,
  commandsFrom,
  cutBundle,
  listAosFactions,
  parseAosFaction,
  type AosBundle,
  type AosExport,
} from './parse'
import { parsePipeCsv } from '@/stratagems/parseCsv'
import { latestHandbookPage, parseBattlepack, type AosBattlepack } from './battlepack'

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
  // Points as each warscroll's page prints them: the export's Cost column can lag the site's Battle Profiles.
  const pagePoints: Record<string, number> = {}
  const priced = parsePipeCsv(bundle.files.warscrolls).filter(
    (w) => w['virtual'] !== 'true' && w['link'] && w['Cost'] !== '' && !/regiment of renown/i.test(w['role'] ?? ''),
  )
  let read = 0
  const queue = [...priced]
  const worker = async () => {
    for (let w = queue.shift(); w; w = queue.shift()) {
      onStep?.(`Reading the warscrolls' points (${++read}/${priced.length})`)
      try {
        const points = warscrollPagePoints(await fetchThroughServer(w['link']!))
        if (points !== undefined) pagePoints[w['id'] ?? ''] = points
      } catch {
        // The export's cost stays for this one.
      }
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
  // The core rules' commands (Rally, All-out Attack…): the same for every faction, read once per install.
  let coreCommands: AosBundle['coreCommands']
  let coreHtml: string | undefined
  try {
    onStep?.('Reading the core rules')
    coreHtml = await fetchThroughServer(CORE_RULES_PAGE)
    coreCommands = commandBlocks(coreHtml)
    // Kept for the account too, so a faction installed before the commands were read has them.
    if (coreCommands.length > 0) await setSetting(CORE_COMMANDS_KEY, coreCommands)
  } catch {
    coreCommands = undefined
  }
  // The season's battle tactics cards and battleplans: the same for every faction, kept for the account.
  if (coreHtml) {
    try {
      onStep?.("Reading the season's battlepack")
      await readBattlepack(coreHtml)
    } catch {
      // The faction installs without it; the list builder and the game offer to read it.
    }
  }
  return { ...bundle, fullTexts, ...(Object.keys(pagePoints).length ? { pagePoints } : {}), ...(profilePoints ? { profilePoints } : {}), ...(coreCommands?.length ? { coreCommands } : {}) }
}

const CORE_RULES_PAGE = `${AOS_EXPORT}/the-rules/the-core-rules/`
/** The core rules' commands, the same for every faction, kept for the account (synced). */
export const CORE_COMMANDS_KEY = 'aos.coreCommands'

/** The commands kept for the account, as abilities; none until a faction install or `loadCoreCommands` read them. */
export async function getCoreCommands(): Promise<Ability[]> {
  const blocks = await getSetting<AosBundle['coreCommands'] | null>(CORE_COMMANDS_KEY, null)
  return blocks ? commandsFrom(blocks) : []
}

/** Reads the core rules page through the server for its commands, and keeps them for the account. */
export async function loadCoreCommands(): Promise<Ability[]> {
  const blocks = commandBlocks(await fetchThroughServer(CORE_RULES_PAGE))
  if (blocks.length === 0) throw new Error('The core rules page held no commands.')
  await setSetting(CORE_COMMANDS_KEY, blocks)
  return commandsFrom(blocks)
}

/** The season's battlepack (battle tactics cards, battleplans), kept for the account (synced). */
export const BATTLEPACK_KEY = 'aos.battlepack'

/** The battlepack kept for the account; null until a faction install or `loadBattlepack` read it. */
export const getBattlepack = () => getSetting<AosBattlepack | null>(BATTLEPACK_KEY, null)

/** Reads the newest General's Handbook the core rules page links to, and keeps its battlepack for the account. */
async function readBattlepack(coreHtml: string): Promise<AosBattlepack> {
  const page = latestHandbookPage(coreHtml)
  if (!page) throw new Error('The core rules page links to no General’s Handbook.')
  const pack = parseBattlepack(await fetchThroughServer(page), page)
  if (pack.cards.length === 0 && pack.battleplans.length === 0) throw new Error('The General’s Handbook page held no battle tactics or battleplans.')
  await setSetting(BATTLEPACK_KEY, pack)
  window.dispatchEvent(new Event(AOS_BATTLEPACK_CHANGED))
  return pack
}

/** Reads the season's battlepack through the server now (the builder's and the game's "Read" button). */
export async function loadBattlepack(): Promise<AosBattlepack> {
  return readBattlepack(await fetchThroughServer(CORE_RULES_PAGE))
}

/** Fired on `window` when the battlepack was read again. */
export const AOS_BATTLEPACK_CHANGED = 'wh40k:aos-battlepack-changed'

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

/**
 * Whether this device must build a faction again from the account's bundle: it
 * lacks it, the parser changed, or the bundle was saved after this device
 * built it. An Update often brings the same export date with more read from
 * the site (costs, commands), so the date alone does not tell.
 */
export function needsRebuild(
  current: Pick<CatalogueRecord, 'installedAt' | 'aosParserVersion' | 'versions'> | undefined,
  bundle: Pick<AosBundle, 'version'>,
  savedAt: number | undefined,
): boolean {
  if (!current) return true
  if (current.aosParserVersion !== AOS_PARSER_VERSION) return true
  if (current.versions.pointsVersion !== bundle.version) return true
  return savedAt !== undefined && savedAt !== current.installedAt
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
        if (!needsRebuild(current, bundle, row.updatedAt)) continue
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
