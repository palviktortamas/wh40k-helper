/**
 * The season's matched-play battlepack, read from the site's General's
 * Handbook page: its battle tactics cards (an army picks up to 2 at army
 * composition and completes them during the game) and its battleplans (the
 * twist, its abilities and how victory points are scored).
 *
 * Nothing here names a card or a plan: every block the page labels a battle
 * tactics card or a battleplan is read, so a new season, or a card published
 * mid-season, arrives with the next read.
 */

import { htmlToMarked } from '@/stratagems/marked'
import { divAt } from './fullText'

/** One battle tactic of a card: its tier as the page writes it ("Affray"), name, text and victory points. */
export type AosBattleTactic = { tier: string; name: string; text: string; points: number }

export type AosTacticsCard = {
  /** The page's anchor for it, stable across reads: what a list stores. */
  id: string
  name: string
  /** The page's label ("Battle tactics card 2"). */
  label: string
  /** What the card sets up before the tactics (a hideout to pick), in marked text. */
  setup?: string
  /** Abilities the card grants ("You can use the following ability"). */
  abilities: AosPackAbility[]
  /** In the order they must be completed. */
  tactics: AosBattleTactic[]
}

export type AosPackAbility = { name: string; timing: string; text: string }

export type AosBattleplan = {
  id: string
  name: string
  /** The page's label ("Battleplan 1 (Table 1)"). */
  label: string
  /** The twist and the scoring, in marked text, without the abilities (those are below). */
  text: string
  abilities: AosPackAbility[]
  /** The map picture on the site (online only). */
  map?: string
}

export type AosBattlepack = {
  /** The page's own title ("General's Handbook 2026-27"). */
  title: string
  page: string
  readAt: number
  cards: AosTacticsCard[]
  battleplans: AosBattleplan[]
}

const SITE = 'https://wahapedia.ru'

const plain = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()

/** The site writes a keyword as one span per word; they become one `**KEYWORD**`. Tooltip words stay plain. */
const toMarked = (html: string) =>
  htmlToMarked(
    html
      .replace(/<p class="ShowFluff[^"]*">[\s\S]*?<\/p>/gi, '')
      .replace(/<span class="kwb[^"]*">([^<]*)<\/span>/g, '<span class="kwb">$1</span>')
      .replace(/<\/span>(\s*)<span class="kwb">/g, '$1')
      // A rules term is a div inside the sentence; it must not break the line.
      .replace(/<div class="term_[^"]*">([\s\S]*?)<\/div>/gi, '$1')
      .replace(/<\/div>/gi, '\n')
      .replace(/<\/?(?:table|tbody|tr|td)[^>]*>/gi, ' '),
  )
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n /g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

/** Takes the ability blocks out of a piece of the page: the abilities, and the HTML without them. */
function takeAbilities(html: string): { abilities: AosPackAbility[]; rest: string } {
  const abilities: AosPackAbility[] = []
  let rest = html
  const open = /<table[^>]*>(?:(?!<\/table>)[\s\S])*?class="abHeader"[^>]*>([\s\S]*?)<\/td>[\s\S]*?<\/table>\s*(<div[^>]*class="abBody[^"]*"[^>]*>)/i
  for (let m = open.exec(rest); m; m = open.exec(rest)) {
    const bodyAt = m.index + m[0].length - m[2]!.length
    const body = divAt(rest, bodyAt)
    const inner = body.slice(m[2]!.length, -'</div>'.length)
    const name = /^\s*<b>([\s\S]*?)<\/b>\s*(?:<\/?br\s*\/?>)?/i.exec(inner)
    abilities.push({
      name: name ? plain(name[1]!) : '',
      timing: plain(m[1]!),
      text: toMarked(name ? inner.slice(name[0].length) : inner),
    })
    rest = rest.slice(0, m.index) + rest.slice(bodyAt + body.length)
  }
  return { abilities, rest }
}

/** One battle tactic row: "<span>AFFRAY:</span> <b>NAME</b> … text", the points in the next cell. */
function tacticsOf(html: string): AosBattleTactic[] {
  const out: AosBattleTactic[] = []
  const row = /<td[^>]*>\s*<span class="redfont">([\s\S]*?)<\/span>\s*(?:<\/span>)?\s*<b>([\s\S]*?)<\/b>([\s\S]*?)<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/gi
  for (const m of html.matchAll(row)) {
    const tier = plain(m[1]!).replace(/:$/, '')
    const points = /cruHonourNumberAoS">\s*(\d+)/i.exec(m[4]!)
    out.push({
      tier: tier.charAt(0) + tier.slice(1).toLowerCase(),
      name: plain(m[2]!),
      text: toMarked(m[3]!.replace(/^\s*<br\s*\/?>/i, '')),
      points: points ? Number(points[1]) : 0,
    })
  }
  return out
}

/** The battle tactics cards and battleplans on a General's Handbook page. */
export function parseBattlepack(html: string, page: string, readAt = Date.now()): AosBattlepack {
  const cards: AosTacticsCard[] = []
  const battleplans: AosBattleplan[] = []
  // The label holds no markup; a label without a heading after it (a section title) must not run on into the next.
  const head = /<div class="h2_ArmyOfRenown">([^<]*)<\/div>\s*<h3 id="([^"]+)"[^>]*>([\s\S]*?)<\/h3>/gi
  for (const m of html.matchAll(head)) {
    const label = plain(m[1]!)
    const id = m[2]!
    const name = plain(m[3]!)
    const blockAt = html.lastIndexOf('<div class="BreakInsideAvoid Corner22"', m.index)
    const block = blockAt === -1 ? html.slice(m.index, m.index + 20000) : divAt(html, blockAt)
    const after = block.slice(block.indexOf(m[0]) + m[0].length)
    if (/battle tactics card/i.test(label)) {
      // The tactics are the rows of the framed table that holds the first tier mark; what comes before sets the card up.
      const tierAt = after.search(/class="redfont"/i)
      const tableAt = tierAt === -1 ? -1 : after.lastIndexOf('<div class="BreakInsideAvoid"', tierAt)
      const intro = tableAt === -1 ? '' : after.slice(0, tableAt)
      const { abilities, rest } = takeAbilities(intro)
      const setup = toMarked(rest.replace(/You can use the following abilit(?:y|ies):?/i, ''))
      const tactics = tacticsOf(tableAt === -1 ? after : after.slice(tableAt))
      if (tactics.length === 0) continue
      cards.push({ id, name, label: label.charAt(0) + label.slice(1).toLowerCase(), ...(setup ? { setup } : {}), abilities, tactics })
    } else if (/^battleplan\b/i.test(label)) {
      // The terrain legend (a framed table of its own) and the map end the rules.
      const legendAt = after.indexOf('<div class="BreakInsideAvoid Corner22"')
      const rules = legendAt === -1 ? after : after.slice(0, legendAt)
      const map = /<img[^>]*src="(\/[^"]*\/battleplans\/[^"]+)"/i.exec(after)
      const { abilities, rest } = takeAbilities(rules)
      battleplans.push({ id, name, label, text: toMarked(rest), abilities, ...(map ? { map: `${SITE}${map[1]}` } : {}) })
    }
  }
  const title = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)
  return { title: title ? plain(title[1]!) : '', page, readAt, cards, battleplans }
}

/** The newest General's Handbook page a rules page links to (the season's battlepack). */
export function latestHandbookPage(html: string): string | undefined {
  let best: { url: string; year: number } | undefined
  for (const m of html.matchAll(/href="((?:https:\/\/wahapedia\.ru)?\/aos4\/the-rules\/general-s-handbook-(\d{4})-\d{2})\/?"/gi)) {
    const year = Number(m[2])
    if (!best || year > best.year) best = { url: `${m[1]!.startsWith('http') ? '' : SITE}${m[1]}/`, year }
  }
  return best?.url
}
