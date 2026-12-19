/**
 * Wahapedia's AoS export cuts every description at 1024 characters of HTML —
 * about one ability in eight, and often the long ones that matter most (a
 * table of blessings, a list of prophecies). The site's own pages carry the
 * whole text in the same blocks: the faction page for the faction's rules, a
 * warscroll's page for its abilities. At install the app reads the few pages
 * it needs and keeps the full texts beside the export, by ability name.
 */

/** The export's limit; a description this long was cut. */
const CUT_AT = 1000

export const isCut = (description: string): boolean => description.length >= CUT_AT

/** How an ability is looked up: the name, any case, any apostrophe. */
export const fullTextKey = (name: string): string =>
  name
    .replace(/<[^>]+>/g, '')
    .replace(/[‘’ʼ]/g, "'")
    .toLowerCase()
    .replace(/[^a-z0-9']+/g, ' ')
    .trim()

/** The HTML from `start` to the end of the `<div>` that opens there. */
export function divAt(html: string, start: number): string {
  const tag = /<div\b|<\/div>/gi
  tag.lastIndex = start
  let depth = 0
  for (let m = tag.exec(html); m; m = tag.exec(html)) {
    depth += m[0].toLowerCase() === '</div>' ? -1 : 1
    if (depth === 0) return html.slice(start, m.index + m[0].length)
  }
  return html.slice(start)
}

/** One block's name and body, the body as the export would give it. */
function blockParts(html: string, start: number, openTag: string): { name: string; body: string } | undefined {
  const whole = divAt(html, start)
  const inner = whole.slice(openTag.length, -'</div>'.length)
  const name = /^\s*<b>([\s\S]*?)<span class="ShowFluff">/i.exec(inner)
  if (!name) return undefined
  let body = inner.slice(name[0].length).replace(/^\s*:?\s*<\/span>\s*<\/b>/i, '')
  body = body.replace(/^\s*<span class="ShowFluff[^"]*">[\s\S]*?<\/span>/i, '')
  body = body.replace(/^\s*(<div><br><\/div>|<br\s*\/?>)\s*/i, '').trim()
  return { name: name[1]!.replace(/<[^>]+>/g, '').trim(), body }
}

export type CommandBlock = { name: string; timing: string; cost: number; html: string }

/**
 * The commands on a rules page (the core rules' Rally, All-out Attack…): the
 * blocks whose header carries a command-point cost. The header gives the
 * timing; the first block of a name wins (the page repeats some in summaries).
 */
export function commandBlocks(html: string): CommandBlock[] {
  const out: CommandBlock[] = []
  const open = /<div[^>]*class="abBody[^"]*"[^>]*>/gi
  for (let m = open.exec(html); m; m = open.exec(html)) {
    const tableAt = html.lastIndexOf('<table', m.index)
    const header = tableAt === -1 ? '' : html.slice(tableAt, m.index)
    const cost = /class="abCommandPointsN">\s*(\d+)\s*</i.exec(header)
    const timing = /class="abHeader"[^>]*>([\s\S]*?)<\/td>/i.exec(header)
    if (!cost || !timing) continue
    const parts = blockParts(html, m.index, m[0])
    if (!parts || out.some((c) => c.name === parts.name)) continue
    out.push({
      name: parts.name,
      timing: timing[1]!.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(),
      cost: Number(cost[1]),
      html: parts.body,
    })
  }
  return out
}

/**
 * Every ability block on a page, by name: the description as the export would
 * give it (the name and the flavour text taken off, the block's own `<div>`
 * unwrapped). The first block of a name wins.
 */
export function abilityBlocks(html: string): Map<string, string> {
  const blocks = new Map<string, string>()
  const open = /<div[^>]*class="abBody[^"]*"[^>]*>/gi
  for (let m = open.exec(html); m; m = open.exec(html)) {
    const whole = divAt(html, m.index)
    const inner = whole.slice(m[0].length, -'</div>'.length)
    const name = /^\s*<b>([\s\S]*?)<span class="ShowFluff">/i.exec(inner)
    if (!name) continue
    const key = fullTextKey(name[1]!)
    if (!key || blocks.has(key)) continue
    let body = inner.slice(name[0].length).replace(/^\s*:?\s*<\/span>\s*<\/b>/i, '')
    // The flavour text is a span of its own, closed after a spacer div.
    body = body.replace(/^\s*<span class="ShowFluff[^"]*">[\s\S]*?<\/span>/i, '')
    body = body.replace(/^\s*(<div><br><\/div>|<br\s*\/?>)\s*/i, '').trim()
    blocks.set(key, body)
  }
  return blocks
}

/** The pages worth reading: the faction page if a rule was cut, a warscroll's page if one of its abilities was. */
export function pagesToComplete(o: {
  factionPage: string
  warscrolls: { link: string; descriptions: string[] }[]
  factionDescriptions: string[]
}): string[] {
  const pages = o.factionDescriptions.some(isCut) ? [o.factionPage] : []
  for (const w of o.warscrolls) if (w.link && w.descriptions.some(isCut) && !pages.includes(w.link)) pages.push(w.link)
  return pages
}

/**
 * The points a warscroll's own page prints in its battle profile ("Unit Size : 10 Points : 110").
 * The page follows the publisher's latest Battle Profiles; the export's Cost column can be a
 * release behind. `undefined` when the page prints none.
 */
export function warscrollPagePoints(html: string): number | undefined {
  const m = /BATTLE PROFILE(?:(?!BATTLE PROFILE)[\s\S]){0,1500}?Points(?:<[^>]*>|\s)*:(?:<[^>]*>|&nbsp;|\s)*(\d+)/i.exec(html)
  return m ? Number(m[1]) : undefined
}

/**
 * The points a faction page prints in its "BATTLE PROFILE" tables (name,
 * points) for what the export's CSV files carry no cost for: battle
 * formations, lores, enhancements. By name key (`fullTextKey`).
 */
export function battleProfilePoints(html: string): Map<string, number> {
  const points = new Map<string, number>()
  const open = /<div[^>]*class="[^"]*\bPitchedBattleProfile\b[^"]*"[^>]*>/gi
  for (let m = open.exec(html); m; m = open.exec(html)) {
    const block = divAt(html, m.index)
    for (const row of block.matchAll(/<tr[^>]*>\s*<td[^>]*>((?:(?!<\/td>)[\s\S])*)<\/td>\s*<td[^>]*>\s*(\d+)\s*<\/td>\s*<\/tr>/gi)) {
      const key = fullTextKey(row[1]!)
      if (key && !points.has(key)) points.set(key, Number(row[2]))
    }
  }
  return points
}
