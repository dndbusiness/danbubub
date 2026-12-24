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
