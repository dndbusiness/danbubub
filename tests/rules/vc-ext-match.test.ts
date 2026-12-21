import { describe, it, expect } from 'vitest'
import { matchExtensions } from '@/lib/rules/voicenter'

describe('matchExtensions', () => {
  const pbx = [{ ext: 'A1', name: 'שלוחה דן' }, { ext: 'B2', name: 'רמי מוקד' }, { ext: 'C3', name: 'דניאל' }, { ext: 'D4', name: 'משרד' }]
  it('whole-word, unique match only, never overwrites', () => {
    const r = matchExtensions(pbx, [
      { key: 'dan', names: ['דן', 'dan'] },
      { key: 'rami', names: ['רמי כהן', 'rami'] },
      { key: 'hadas', names: ['הדס'] },
      { key: 'nissim', names: ['ניסים'], ext: 'X9' },
    ])
    expect(r).toEqual({ dan: 'A1', rami: 'B2' })
  })
  it('ambiguous name → nothing', () => {
    expect(matchExtensions([{ ext: 'A', name: 'רמי' }, { ext: 'B', name: 'רמי 2' }], [{ key: 'rami', names: ['רמי'] }])).toEqual({})
    expect(matchExtensions([{ ext: 'A', name: 'רמי / דן' }], [{ key: 'rami', names: ['רמי'] }, { key: 'dan', names: ['דן'] }])).toEqual({})
  })
  it('extension already used by someone is skipped', () => {
    expect(matchExtensions([{ ext: 'A', name: 'רמי' }], [{ key: 'rami', names: ['רמי'] }, { key: 'x', names: ['y'], ext: 'A' }])).toEqual({})
  })
})
