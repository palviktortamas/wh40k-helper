import { describe, expect, it } from 'vitest'
import { needsRebuild } from './install'
import { AOS_PARSER_VERSION } from './parse'

describe('when a device builds an AoS faction again', () => {
  const built = { installedAt: 100, aosParserVersion: AOS_PARSER_VERSION, versions: { bsdataRevision: 0, pointsVersion: '2026-11-22' } }

  it('rebuilds after an Update saved the same export date with more in it', () => {
    // The owner's case: Update brought the costs, the export date unchanged.
    expect(needsRebuild(built, { version: '2026-11-22' }, 200)).toBe(true)
  })

  it('leaves a faction alone that was built from this very bundle', () => {
    expect(needsRebuild(built, { version: '2026-11-22' }, 100)).toBe(false)
  })

  it('rebuilds when it is missing, the parser changed or the export is newer', () => {
    expect(needsRebuild(undefined, { version: '2026-11-22' }, 100)).toBe(true)
    expect(needsRebuild({ ...built, aosParserVersion: 0 }, { version: '2026-11-22' }, 100)).toBe(true)
    expect(needsRebuild(built, { version: '2026-12-01' }, 100)).toBe(true)
  })
})
