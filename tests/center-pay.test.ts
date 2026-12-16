import { describe, expect, it } from 'vitest'
import { centerPay, dayMinutes, dealKind, type PayDeal } from '@/lib/rules/center-pay'

const quick = (i: number, net: number, date = '2026-12-10'): PayDeal => ({ id: 'q' + i, name: 'לקוח ' + i, kind: 'quick', signedAt: '2026-12-01T10:00:00Z', income: [{ date, net }] })

describe('שעות — 45 ₪ לשעה לפי השעון', () => {
  it('כניסה → יציאה, ובלי יציאה עד הפעילות האחרונה', () => {
    expect(dayMinutes({ date: '2026-12-01', inAt: '2026-12-01T07:00:00Z', outAt: '2026-12-01T15:30:00Z' })).toBe(510)
    expect(dayMinutes({ date: '2026-12-01', inAt: '2026-12-01T07:00:00Z', lastActive: '2026-12-01T09:00:00Z' })).toBe(120)
    expect(dayMinutes({ date: '2026-12-01', inAt: '2026-12-01T07:00:00Z' })).toBe(0)
  })
  it('רק ימי החודש', () => {
    const p = centerPay('2026-12', [], [
      { date: '2026-12-01', inAt: '2026-12-01T07:00:00Z', outAt: '2026-12-01T15:00:00Z' },
      { date: '2026-11-30', inAt: '2026-11-30T07:00:00Z', outAt: '2026-11-30T15:00:00Z' },
    ])
    expect(p.hours).toBe(8); expect(p.hoursPay).toBe(360)
  })
})

describe('מהירה / רכב — רק מה שנגבה, לפני מע״מ', () => {
  it('10% מהעסקה הראשונה', () => {
    const p = centerPay('2026-12', [quick(1, 3000), quick(2, 2000)], [])
    expect(p.quickDeals).toBe(2); expect(p.quickRate).toBe(10); expect(p.quickPay).toBe(500); expect(p.toTop).toBe(18)
  })
  it('20 עסקאות בחודש → 15% רטרו על כולן', () => {
    const deals = Array.from({ length: 20 }, (_, i) => quick(i, 1000))
    const p = centerPay('2026-12', deals, [])
    expect(p.quickRate).toBe(15); expect(p.quickPay).toBe(3000); expect(p.lines.every((l) => l.rate === 15)).toBe(true); expect(p.toTop).toBe(0)
  })
  it('19 עסקאות — עדיין 10%', () => {
    expect(centerPay('2026-12', Array.from({ length: 19 }, (_, i) => quick(i, 1000)), []).quickPay).toBe(1900)
  })
  it('לא נגבה = אין עמלה; גבייה בחודש אחר לא נספרת (הספירה מתאפסת)', () => {
    const p = centerPay('2026-12', [quick(1, 0), quick(2, 4000, '2026-11-20')], [])
    expect(p.quickDeals).toBe(0); expect(p.quickPay).toBe(0)
  })
})

describe('ליד לנכס שהעביר — 300 כשנחתם, 1,500 בגבייה הראשונה', () => {
  const prop: PayDeal = { id: 'p1', name: 'נכס', kind: 'property', signedAt: '2026-12-03T09:00:00Z', income: [{ date: '2027-01-15', net: 12000 }, { date: '2027-02-01', net: 3000 }] }
  it('נחתם בדצמבר', () => {
    const p = centerPay('2026-12', [prop], [])
    expect(p.propSigned).toBe(1); expect(p.propExecuted).toBe(0); expect(p.propPay).toBe(300)
  })
  it('נגבה בינואר — 1,500 פעם אחת (לא שוב בפברואר)', () => {
    expect(centerPay('2027-01', [prop], []).propPay).toBe(1500)
    expect(centerPay('2027-02', [prop], []).propPay).toBe(0)
  })
  it('לא נספר בעמלת המהירות', () => { expect(centerPay('2027-01', [prop], []).quickDeals).toBe(0) })
})

describe('סוג העסקה', () => {
  it('רותח = נכס · פרטית / רכב = מהירה · אחר = לא בתוכנית', () => {
    expect(dealKind('nonbank_mortgage', true)).toBe('property')
    expect(dealKind('private_loan', false)).toBe('quick')
    expect(dealKind('car_loan', false)).toBe('quick')
    expect(dealKind('business_nonbank', false)).toBe('other')
  })
})

describe('סה״כ', () => {
  it('שעות + מהירות + נכס', () => {
    const p = centerPay('2026-12', [quick(1, 5000), { id: 'p', name: 'נכס', kind: 'property', signedAt: '2026-12-02T00:00:00Z', income: [] }],
      [{ date: '2026-12-01', inAt: '2026-12-01T07:00:00Z', outAt: '2026-12-01T17:00:00Z' }])
    expect(p.total).toBe(450 + 500 + 300)
  })
})
