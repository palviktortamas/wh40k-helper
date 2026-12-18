import { describe, expect, it } from 'vitest'
import { abilityBlocks, battleProfilePoints, commandBlocks, isCut, pagesToComplete, fullTextKey, warscrollPagePoints } from './fullText'

// Invented markup in the site's shape — no game data.
const block = (name: string, body: string) =>
  `<table><tr><td class="abHeader">Passive</td></tr></table><div style="border-color:#123" class="abBody abNoReaction"><b>${name}<span class="ShowFluff">:</span></b> <span class="ShowFluff legend4">Some flavour.<br><div class="spc"></div></span><div><br></div>${body}</div>`

const page = `<html><body>${block('GREAT FERVOUR', '<b>Effect:</b> One.<ul><li><b><i>A:</i></b> first.</li><li><b><i>B:</i></b> second <div>nested</div>.</li></ul><div><br></div>')}<div class="x">between</div>${block('Quick Feet', '<b>Effect:</b> Run.')}</body></html>`

describe('ability text from a rules page', () => {
  const blocks = abilityBlocks(page)

  it('finds each ability block by name, without its flavour text', () => {
    expect([...blocks.keys()]).toEqual([fullTextKey('Great Fervour'), fullTextKey('QUICK FEET')])
    const text = blocks.get(fullTextKey('great fervour'))!
    expect(text).toContain('<b>Effect:</b> One.')
    expect(text).toContain('second <div>nested</div>.')
    expect(text).not.toContain('flavour')
    expect(text).not.toContain('between')
  })
})

describe('which texts the export cut short', () => {
  it('is a description at the export limit', () => {
    expect(isCut('x'.repeat(1024))).toBe(true)
    expect(isCut('x'.repeat(1023))).toBe(true)
    expect(isCut('x'.repeat(400))).toBe(false)
  })

  it('names the pages to read: the faction page for its rules, a warscroll page for its abilities', () => {
    const pages = pagesToComplete({
      factionPage: 'https://example.test/faction/',
      warscrolls: [
        { link: 'https://example.test/faction/One', descriptions: ['short', 'x'.repeat(1024)] },
        { link: 'https://example.test/faction/Two', descriptions: ['short'] },
      ],
      factionDescriptions: ['x'.repeat(1024)],
    })
    expect(pages).toEqual(['https://example.test/faction/', 'https://example.test/faction/One'])
  })
})

describe('points from the battle profiles on a faction page', () => {
  // Invented markup in the site's shape — no game data.
  const profile = (rows: [string, string][]) =>
    `<div class="BreakInsideAvoid PitchedBattleProfile ShowPitchedBattleProfile pbpBattleFormation"><div class="wsAbilityHeader">BATTLE PROFILE</div><table><tr><td class="wsBaseSizeHeader"><span class="redfont">Name</span></td><td class="wsBaseSizeHeader"><span class="redfont">Points</span></td></tr>${rows.map(([n, p]) => `<tr class="clFl sRarelyUsed"><td>${n}</td><td style="text-align:center">${p}</td></tr>`).join('')}</table></div>`
  const page = `${profile([['Swift Coven', '20'], ['Slow Coven', '0']])}<p>text</p>${profile([['SHINY BLADE', '10'], ['Hymns of Blood', '15']])}`

  it('reads every name and its points, by name key', () => {
    const points = battleProfilePoints(page)
    expect(points.get(fullTextKey('Swift Coven'))).toBe(20)
    expect(points.get(fullTextKey('Slow Coven'))).toBe(0)
    expect(points.get(fullTextKey('Shiny Blade'))).toBe(10)
    expect(points.get(fullTextKey('hymns of blood'))).toBe(15)
    expect(points.size).toBe(4)
  })
})

describe('commands from the core rules page', () => {
  // Invented markup in the site's shape — no game data.
  const command = (timing: string, cost: string | null, name: string, body: string) =>
    `<table><tbody><tr><td class="abHeader" bgcolor="#123"><img class="abLogo" src="/x.png">${timing}</td><td></td>${cost ? `<td><div class="abCommandPoints"><div class="abCommandPointsN">${cost}</div></div></td>` : ''}</tr></tbody></table><div style="border-color:#123" class="abBody abNoReaction"><b>${name}<span class="ShowFluff">:</span></b> <span class="ShowFluff legend4">Flavour.<br><div class="spc"></div></span><div><br></div>${body}</div>`
  const page = [
    command('Any Hero Phase', '1', 'RALLY UP', '<b>Effect:</b> Heal.'),
    command('Passive', null, 'NOT A COMMAND', '<b>Effect:</b> Nothing.'),
    command('Reaction: You declared an <span class="kwb">ATTACK</span> ability', '1', 'ALL IN', '<b>Effect:</b> Add 1 to hit rolls.'),
    command('Any Hero Phase', '1', 'RALLY UP', '<b>Effect:</b> Heal again.'),
  ].join('<p>x</p>')

  it('reads each command once, with its timing and cost, leaving other rules out', () => {
    expect(commandBlocks(page)).toEqual([
      { name: 'RALLY UP', timing: 'Any Hero Phase', cost: 1, html: '<b>Effect:</b> Heal.' },
      { name: 'ALL IN', timing: 'Reaction: You declared an ATTACK ability', cost: 1, html: '<b>Effect:</b> Add 1 to hit rolls.' },
    ])
  })
})

describe('a warscroll page\'s points', () => {
  it('reads the points of the battle profile', () => {
    const html = '<div>BATTLE PROFILE</div><table><tr><td>Unit Size : 10&nbsp;&nbsp;&nbsp; <b>Points</b> : 110 Base size : 25mm</td></tr></table>'
    expect(warscrollPagePoints(html)).toBe(110)
  })
  it('takes none from a page whose profile prints no points', () => {
    expect(warscrollPagePoints('<div>BATTLE PROFILE</div> Base size : 25mm <div>BATTLE PROFILE</div> Points : 40')).toBe(40)
    expect(warscrollPagePoints('<p>Points : 5</p> no profile')).toBeUndefined()
  })
})
