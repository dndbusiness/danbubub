import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

/** חבילה חודשית לספק לידים (דן 5/12: 25,000 + מע״מ לחודש, 1,100–1,200 לידים) — אותו קוד שרץ במסך. נתונים סינתטיים. */
const html = readFileSync('crm/harel-crm.html', 'utf8')
const a = html.indexOf('/* ══ חבילה חודשית — פונקציות טהורות'), b = html.indexOf('/* ══ סוף חבילה חודשית — פונקציות טהורות ══ */')
const F = new Function(html.slice(a, b) + '; return { monthlyTermAt, monthlyCost, monthlyReview };')() as any
const T = { from: '2026-12', fee: 25000, vat: 'plus', min: 1100, max: 1200 }
const L = (id: string, lv: number, cls = 'נכס', fee = 0, collected = 0) => ({ id, lv, cls, fee, collected })

describe('התנאי לפי חודש', () => {
  it('חל מהחודש שנבחר; לפני — אין חבילה; סכום 0 = הופסקה', () => {
    expect(F.monthlyTermAt([T], '2026-11')).toBeNull()
    expect(F.monthlyTermAt([T], '2027-01')).toMatchObject({ fee: 25000 })
    expect(F.monthlyTermAt([T, { from: '2027-03', fee: 0 }], '2027-04')).toBeNull()
    expect(F.monthlyTermAt([T, { from: '2027-03', fee: 30000 }], '2027-04')).toMatchObject({ fee: 30000 })
  })
})

describe('מע״מ', () => {
  it('+ מע״מ: 25,000 בניתוח, 29,500 לתשלום', () => expect(F.monthlyCost(T, 0.18)).toEqual({ net: 25000, vat: 4500, pay: 29500 }))
  it('כולל מע״מ: הנטו מחולץ', () => expect(F.monthlyCost({ fee: 29500, vat: 'incl' }, 0.18)).toEqual({ net: 25000, vat: 4500, pay: 29500 }))
})

describe('הסקירה החודשית', () => {
  /* 1,000 לידים: 100 לזיכוי, 300 לא טופלו, 600 טופלו, מהם 60 בבדיקה ו-20 נסגרו (שכ״ט 10,000 כל אחד) */
  const leads = [
    ...Array.from({ length: 100 }, (_, i) => L('cr' + i, -1)),
    ...Array.from({ length: 300 }, (_, i) => L('id' + i, 0)),
    ...Array.from({ length: 540 }, (_, i) => L('h' + i, 1)),
    ...Array.from({ length: 40 }, (_, i) => L('ch' + i, 2)),
    ...Array.from({ length: 20 }, (_, i) => L('cl' + i, 3, i < 5 ? 'נכס + רכב' : 'נכס', 10000, 4000)),
  ]
  const R = F.monthlyReview(T, leads, { vatRate: 0.18, day: null, days: 31 })
  it('כמה עלה ליד', () => {
    expect(R).toMatchObject({ in: 1000, credit: 100, valid: 900, idle: 300, handled: 600, check: 60, closed: 20 })
    expect(R.perLead).toBe(25)
    expect(R.perValid).toBe(27.78)
    expect(R.perHandled).toBe(41.67)
    expect(R.perClosed).toBe(1250)
    expect(R.atMin).toBe(22.73); expect(R.atMax).toBe(20.83)
  })
  it('מה התועלת מכל ליד', () => {
    expect(R.fee).toBe(200000); expect(R.collected).toBe(80000)
    expect(R.feePerLead).toBe(200); expect(R.collectedPerLead).toBe(80)
    expect(R.netPerLead).toBe(175)
    expect(R.roi).toBe(8)
    expect(R.closeRate).toBe(3.3)
  })
  it('חודש שלם מתחת למינימום = חסרים', () => { expect(R.short).toBe(100); expect(R.over).toBe(0) })
  it('לפי סיווג — כל ליד נושא חלק שווה מהעלות', () => {
    const car = R.rows.find((x: any) => x.k === 'נכס + רכב')
    expect(car).toMatchObject({ in: 5, closed: 5, fee: 50000, cost: 125, roi: 400 })
    expect(R.rows.reduce((s: number, x: any) => s + x.cost, 0)).toBe(25000)
    expect(R.rows.reduce((s: number, x: any) => s + x.in, 0)).toBe(1000)
  })
  it('חודש באמצע: קצב צפוי עד סוף החודש', () => {
    const P = F.monthlyReview(T, leads.slice(0, 400), { vatRate: 0.18, day: 10, days: 31 })
    expect(P.partial).toBe(true); expect(P.pace).toBe(1240); expect(P.over).toBe(40); expect(P.short).toBe(0)
    const Q = F.monthlyReview(T, leads.slice(0, 300), { vatRate: 0.18, day: 10, days: 31 })
    expect(Q.pace).toBe(930); expect(Q.short).toBe(170)
  })
  it('אין לידים — אין חלוקה באפס', () => {
    const E = F.monthlyReview(T, [], { vatRate: 0.18, day: 1, days: 31 })
    expect(E).toMatchObject({ in: 0, perLead: null, perClosed: null, roi: null, feePerLead: null })
  })
})
