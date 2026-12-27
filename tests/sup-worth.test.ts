import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

/** 📊 כמה כל ספק שווה (דן 27/12) — אותו קוד שרץ במסך (בין SW-START ל-SW-END). נתונים סינתטיים. */
const html = readFileSync('crm/harel-crm.html', 'utf8')
const a = html.indexOf('/* SW-START'), b = html.indexOf('/* SW-END */')
const F = new Function(html.slice(a, b) + '; return { supWorthCalc };')() as { supWorthCalc: (p: unknown) => any }

/* ספק A: 160 לליד, 10 לידים בחודש 11 (2 לזיכוי), 3 נחתמו (קטנה, קטנה, נכס), 2 שילמו · ספק B: חבילה חודשית 25,000 לפני מע״מ, 4 לידים, 1 נחתם · ספק C: בלי מחיר */
const L = (id: string, sup: string, m: string, lv: number, kind = 'small', price = 0) => ({ id, sup, m, lv, kind, price })
const leads = [
  ...Array.from({ length: 8 }, (_, i) => L('a' + i, 'A', '2026-11', i < 3 ? 3 : i < 6 ? 1 : 0, i === 2 ? 'prop' : 'small', 160)),
  L('a8', 'A', '2026-11', -1, 'small', 0), L('a9', 'A', '2026-11', -1, 'small', 0),
  L('b0', 'B', '2026-12', 3, 'prop'), L('b1', 'B', '2026-12', 2, 'prop'), L('b2', 'B', '2026-12', 0, 'other'), L('b3', 'B', '2026-12', 1, 'prop'),
  L('c0', 'C', '2026-12', 1, 'other'),
]
const deals = [
  { id: 'd0', leadId: 'a0', kind: 'small', fee: 5000, collected: 5000 },
  { id: 'd1', leadId: 'a1', kind: 'small', fee: 4000, collected: 2000 },
  { id: 'd2', leadId: 'a2', kind: 'prop', fee: 20000, collected: 0 },
  { id: 'd3', leadId: 'b0', kind: 'prop', fee: 30000, collected: 30000 },
]
const R = F.supWorthCalc({ leads, deals, monthly: { B: { '2026-12': 25000 } }, comm: { d0: 500, d1: 200 }, priced: ['A', 'B'] })
const A = R.rows.find((r: any) => r.k === 'A'), B = R.rows.find((r: any) => r.k === 'B'), C = R.rows.find((r: any) => r.k === 'C')

describe('כמה כל ספק שווה', () => {
  it('לידים, לזיכוי, מענה, המרה, שילמו', () => {
    expect([A.leads, A.credit, A.valid, A.answered, A.signed, A.paying]).toEqual([10, 2, 8, 6, 3, 2])
    expect([A.answerRate, A.signRate, A.payRate]).toEqual([75, 37.5, 25])
  })
  it('עלות לליד / ללקוח שחתם / ללקוח משלם — לזיכוי לא עלה', () => {
    expect(A.cost).toBe(1280) /* 8 × 160 */
    expect([A.perLead, A.perValid, A.perSigned, A.perPaying]).toEqual([128, 160, 426.67, 640])
  })
  it('שווי שנחתם מול נגבה, עמלות, נטו ומכפיל', () => {
    expect([A.fee, A.collected, A.open, A.cashRate, A.comm]).toEqual([29000, 7000, 22000, 24.1, 700])
    expect(A.all).toBe(1980) /* לידים 1,280 + עמלות 700 */
    expect(A.net).toBe(5020) /* 7,000 − 1,980 */
    expect(A.netPot).toBe(27020) /* שווי 29,000 − 1,980 */
    expect([A.multiple, A.feeMultiple, A.leadMultiple]).toEqual([3.54, 14.65, 5.47])
  })
  it('קטנות / נכס — הסוג מהתיק שנחתם', () => {
    const s = A.kinds.find((x: any) => x.k === 'small'), p = A.kinds.find((x: any) => x.k === 'prop')
    expect([s.leads, s.signed, s.fee, s.comm]).toEqual([9, 2, 9000, 700])
    expect([p.leads, p.signed, p.fee]).toEqual([1, 1, 20000])
  })
  it('חבילה חודשית: העלות פעם בחודש, מתחלקת לסוגים לפי מספר הלידים', () => {
    expect([B.cost, B.monthly, B.perLead, B.perSigned]).toEqual([25000, 25000, 6250, 25000])
    const p = B.kinds.find((x: any) => x.k === 'prop'); expect(p.cost).toBe(18750) /* 3 מתוך 4 */
    expect(B.months.map((m: any) => [m.k, m.cost])).toEqual([['2026-12', 25000]])
  })
  it('ספק בלי מחיר — העלות "לא ידוע", לא אפס', () => {
    expect([C.cost, C.perLead, C.net, C.netPot, C.multiple, C.all]).toEqual([null, null, null, null, null, null])
    expect(R.unpriced).toEqual(['C'])
  })
  it('הסה״כ = סכום הספקים, כל ליד ועסקה פעם אחת', () => {
    expect(R.tot.leads).toBe(15); expect(R.tot.signed).toBe(4); expect(R.tot.collected).toBe(37000)
    expect(R.tot.cost).toBe(26280); expect(new Set(R.tot.ids.leads).size).toBe(15); expect(new Set(R.tot.dealIds).size).toBe(4)
  })
  it('שעות הנציג: לספק שהוא עובד עליו, נכנסות להוצאה הכוללת, לחודש ולסוגים לפי מספר הלידים', () => {
    const H = F.supWorthCalc({ leads, deals, monthly: { B: { '2026-12': 25000 } }, comm: { d0: 500, d1: 200 }, priced: ['A', 'B'], hours: { B: { '2026-12': 4000 } } })
    const b = H.rows.find((r: any) => r.k === 'B')
    expect([b.hours, b.all, b.net, b.netPot]).toEqual([4000, 29000, 1000, 1000]) /* 25,000 + 4,000 · נגבה 30,000 · שווי 30,000 */
    expect(b.kinds.find((x: any) => x.k === 'prop').hours).toBe(3000)
    expect(b.months[0].hours).toBe(4000); expect(H.tot.hours).toBe(4000)
    expect(b.perLead).toBe(6250) /* עלות לליד — רק עלות הלידים */
  })
  it('ליד שמסומן לזיכוי אבל נחתם — נספר כעסקה, לא כזיכוי', () => {
    const X = F.supWorthCalc({ leads: [L('x', 'A', '2026-11', -1)], deals: [{ id: 'dx', leadId: 'x', kind: 'small', fee: 100, collected: 0 }], priced: ['A'] })
    expect([X.rows[0].credit, X.rows[0].signed]).toEqual([0, 1])
  })
})
