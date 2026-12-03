import { describe, expect, it } from 'vitest'
import { abilityBlocks, isCut, pagesToComplete, fullTextKey } from './fullText'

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
