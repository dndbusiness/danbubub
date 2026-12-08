import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

/** יחס החזר 40% / 50% / 60% מדוח האשראי (דן 8/12) — אותו קוד שרץ במסך. נתונים סינתטיים. */
const html = readFileSync('crm/harel-crm.html', 'utf8')
const a = html.indexOf('/* ══ יחס החזר 40% / 50% / 60% מדוח האשראי'), b = html.indexOf('/* ══ סוף יחס החזר ══ */')
const { dtiPlan } = new Function(html.slice(a, b) + '; return { dtiPlan };')() as any
const loans = [{ label: 'בנק א · הלוואה', balance: 100000, monthly: 3000, close: false }, { label: 'חברת אשראי', balance: 50000, monthly: 2000, close: false }, { label: 'משכנתא', balance: 600000, monthly: 4000, close: false }]

describe('יחס החזר', () => {
  it('היום: כל ההלוואות מהדוח; בלי סימון — שואל מה ייסגר', () => {
    const D = dtiPlan({ inc: 20000, loans, cash: 0, rate: 8, years: 20, newPay: 0 })
    expect(D).toMatchObject({ totalMon: 9000, totalBal: 750000, ptiNow: 45, closeBal: 0 })
    expect(D.ask).toMatch(/אילו הלוואות מהדוח ייסגרו/)
    expect(D.rows.map((r: any) => [r.t, r.maxMon, r.meetsNow])).toEqual([[40, 8000, false], [50, 10000, true], [60, 12000, true]])
  })
  it('סוגרים שתיים: הלוואה חדשה = סכום מבוקש + כיסוי; עמידה ביעדים ופער', () => {
    const L = loans.map((l, i) => ({ ...l, close: i < 2 }))
    const D = dtiPlan({ inc: 20000, loans: L, cash: 100000, rate: 0, years: 25 })
    expect(D).toMatchObject({ closeBal: 150000, closeMon: 5000, keepMon: 4000, newLoan: 250000, ask: '' })
    expect(D.newPay).toBeCloseTo(250000 / 300, 2) /* 0% ריבית — קרן בלבד */
    const t40 = D.rows[0], t50 = D.rows[1]
    expect(t40.meets).toBe(true); expect(t50.meets).toBe(true)
    expect(t40.maxLoan).toBe(1200000) /* (8,000 − 4,000) × 300 */
  })
  it('לא עומד ב-40%: פער בחודש, פער בסכום, הכנסה חסרה', () => {
    const D = dtiPlan({ inc: 10000, loans: loans.map((l, i) => ({ ...l, close: i === 0 })), cash: 200000, rate: 0, years: 25 })
    /* נשארות 6,000; הלוואה 300,000 → 1,000 בחודש; אחרי 7,000 */
    expect(D.monAfter).toBe(7000); expect(D.ptiAfter).toBe(70)
    const r40 = D.rows[0]
    expect(r40).toMatchObject({ maxMon: 4000, meets: false, gapMon: 3000, maxLoan: 0, loanGap: 300000, incNeed: 17500, incGap: 7500 })
    expect(D.rows[2]).toMatchObject({ t: 60, meets: false, gapMon: 1000 })
  })
  it('בלי הכנסות — אין עמידה, בלי חלוקה באפס; בלון — אין הלוואה מקסימלית', () => {
    const D = dtiPlan({ inc: 0, loans, cash: 0, rate: 8, years: 20, newPay: 0 })
    expect(D.ptiNow).toBeNull(); expect(D.rows[0].meets).toBeNull(); expect(D.rows[0].maxLoan).toBeNull()
  })
})
