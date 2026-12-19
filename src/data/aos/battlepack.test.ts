import { describe, expect, it } from 'vitest'
import { latestHandbookPage, parseBattlepack } from './battlepack'

// Invented markup in the site's shape — no game data.
const frame = (inner: string) =>
  `<div class="BreakInsideAvoid Corner22" style="padding:0px;"><table><tbody><tr><td class="Corner22_9">${inner}</td></tr></tbody></table></div>`
const ability = (timing: string, name: string, body: string) =>
  `<div class="BreakInsideAvoid"><table width="100%"><tbody><tr><td class="abHeader" bgcolor="#000"><img class="abLogo" src="x.png">${timing}</td></tr></tbody></table><div  class="abBody abNoReaction"><b>${name}</b></br>${body}</div><div><br></div></div>`
const tactic = (tier: string, name: string, text: string, vp: number) =>
  `<tr><td style="x"><span class="redfont"><span style="color:red">${tier}:</span></span> <b>${name}</b><br><p class="ShowFluff legend2">Flavour.</p>${text}</td><td style="y"><div style="z"><div class="cruName cruHonourNumberAoS">${vp}</div></div>VICTORY<br>POINTS</td></tr><tr><td></td><td></td></tr>`
const card = (n: number | '', id: string, name: string, before: string) =>
  frame(
    `<a name="${id}"></a><div class="h2_ArmyOfRenown">BATTLE TACTICS CARD ${n}</div><h3 id="${id}" class="outline_header">${name}</h3><p class="ShowFluff legend2">Story.</p>${before}` +
      `<div class="BreakInsideAvoid"  style="""><table><tbody><tr><td><table class=" customTable"><tbody>` +
      tactic('AFFRAY', 'FIRST STEP', 'You complete this at the end of your turn if one <span class="kwb">HERO</span> stands.', 5) +
      tactic('STRIKE', 'SECOND STEP', 'You complete this if:<br><ul><li>one</li><li>two</li></ul>', 5) +
      tactic('DOMINATION', 'THIRD STEP', 'You complete this if you hold the <b>den</b>.', 6) +
      `</tbody></table></td></tr></tbody></table></div>`,
  )
const page =
  `<h1>Handbook 2099-00</h1><div class="h2_ArmyOfRenown">Section title</div><p>Rules overview.</p>` +
  card(1, 'Card-A', 'Card A', 'At the start of the battle, after all <div class="term_bla">Deployment Phase</div> abilities, pick the <b>den</b>.<br>') +
  card('', 'Card-B', 'Card B', `You can use the following ability:${ability('End of Your Turn', 'LIGHT IT', '<b>Effect:</b> It burns.')}`) +
  frame(
    `<div class="h2_ArmyOfRenown">Battleplan 1 (Table 1)</div><h3 id="Plan-A" class="outline_header">Plan A</h3><div class="Columns2"><div class="BreakInsideAvoid"><b>TWIST:</b> Both players can use this.<br><br>${ability('Passive', 'HOLD FAST', '<b>Effect:</b> Add 1.')}</div>Each player scores victory points as follows:<br><ul><li>Score 3 victory points if you control 1 objective.</li></ul></div>` +
      frame('<table><tr><td>legend</td></tr></table>') +
      `<div><div class=" img-opa"><img border="0" src="/aos4/img/battleplans/Plan_A.png"></div></div>`,
  )

describe('the season\'s battlepack', () => {
  const pack = parseBattlepack(page, 'https://example/page/', 1)

  it('reads the battle tactics cards, their set-up and their tiers in order', () => {
    expect(pack.title).toBe('Handbook 2099-00')
    expect(pack.cards.map((c) => c.name)).toEqual(['Card A', 'Card B'])
    const [a, b] = pack.cards
    expect(a!.id).toBe('Card-A')
    expect(a!.label).toBe('Battle tactics card 1')
    expect(a!.setup).toBe('At the start of the battle, after all Deployment Phase abilities, pick the __den__.')
    expect(a!.tactics.map((t) => [t.tier, t.name, t.points])).toEqual([
      ['Affray', 'FIRST STEP', 5],
      ['Strike', 'SECOND STEP', 5],
      ['Domination', 'THIRD STEP', 6],
    ])
    expect(a!.tactics[0]!.text).toBe('You complete this at the end of your turn if one **HERO** stands.')
    expect(a!.tactics[1]!.text).toContain('• one')
    expect(b!.setup).toBeUndefined()
    expect(b!.abilities).toEqual([{ name: 'LIGHT IT', timing: 'End of Your Turn', text: '__Effect:__ It burns.' }])
  })

  it('reads a battleplan: twist and scoring, its abilities apart, the map', () => {
    expect(pack.battleplans).toHaveLength(1)
    const plan = pack.battleplans[0]!
    expect(plan).toMatchObject({ id: 'Plan-A', name: 'Plan A', label: 'Battleplan 1 (Table 1)', map: 'https://wahapedia.ru/aos4/img/battleplans/Plan_A.png' })
    expect(plan.abilities).toEqual([{ name: 'HOLD FAST', timing: 'Passive', text: '__Effect:__ Add 1.' }])
    expect(plan.text).toContain('__TWIST:__ Both players can use this.')
    expect(plan.text).toContain('• Score 3 victory points if you control 1 objective.')
    expect(plan.text).not.toContain('legend')
  })

  it('finds the newest handbook a page links to', () => {
    const html = '<a href="/aos4/the-rules/general-s-handbook-2098-99/">a</a><a href="/aos4/the-rules/general-s-handbook-2099-00">b</a>'
    expect(latestHandbookPage(html)).toBe('https://wahapedia.ru/aos4/the-rules/general-s-handbook-2099-00/')
    expect(latestHandbookPage('<a href="/elsewhere">x</a>')).toBeUndefined()
  })
})
