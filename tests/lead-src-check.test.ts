import { describe, it, expect } from 'vitest'
import { leadSrcCounts, supBucket } from '@/lib/jobs/lead-src-check'

describe('lead_src_check', () => {
  it('buckets supplier names (no names leave the job)', () => {
    expect(supBucket('אבינועם')).toBe('avinoam'); expect(supBucket('After You')).toBe('afteru'); expect(supBucket('אפטר יו')).toBe('afteru')
    expect(supBucket('ידני')).toBe('manual'); expect(supBucket('')).toBe('none'); expect(supBucket('ספק אחר')).toBe('other')
  })
  it('counts by month × source × supplier', () => {
    const L = [{ source: 'sheet', date: '2026-12-02' }, { source: 'api', marketer: 'אבינועם', createdAt: '2026-12-10T08:00:00Z' }, { source: 'api', marketer: 'אפטר יו', date: '2026-11-30' }, { source: 'sheet', date: '2026-08-01' }]
    expect(leadSrcCounts(L, ['2026-11', '2026-12'])).toEqual({ '2026-12': { 'sheet:none': 1, 'api:avinoam': 1 }, '2026-11': { 'api:afteru': 1 } })
  })
})

import { changeSummary } from '@/lib/jobs/lead-src-check'
describe('changeSummary', () => {
  it('groups changes, hides rare values', () => {
    const rows = [...Array(5)].map((_, i) => ({ id: 'L' + i, day: '2026-12-20', nm: 'אפטר יו', ns: 'sheet', os: 'sheet', nch: null }))
      .concat([{ id: 'L9', day: '2026-12-21', nm: 'ישראל ישראלי', ns: 'manual', os: 'sheet', nch: null }])
    const live = new Map<string, Record<string, unknown>>(rows.map((r) => [r.id, { id: r.id, source: r.ns, marketer: r.nm }]))
    const s = changeSummary(rows, live, new Map())
    expect(s.leads).toBe(6); expect(s.toMarketer).toEqual({ 'אפטר יו': 5, other: 1 }); expect(s.srcMove).toEqual({ 'sheet>sheet': 5, 'sheet>manual': 1 })
    expect(s.nowState).toEqual({ 'sheet:אפטר יו': 5, 'manual:other': 1 })
  })
})

import { dateMatrix } from '@/lib/jobs/lead-src-check'
describe('dateMatrix', () => {
  it('flags leads dated before they entered', () => {
    expect(dateMatrix([{ cm: '2026-12', dm: '2026-12', dd: '20' }, { cm: '2026-12', dm: '2026-05', dd: '12' }, { cm: '2026-12', dm: '2026-11', dd: '30' }]))
      .toEqual({ matrix: { '2026-12>2026-12': 1, '2026-12>2026-05': 1, '2026-12>2026-11': 1 }, datedBeforeEntered: 2, ofThemDayUpTo12: 1 })
  })
})
