import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { monthlyPayment, quickLoanQuote, QUICK_LOAN_DEFAULTS, type QuickLoanInput } from '@/lib/rules/quick-loan'

const ex: QuickLoanInput = { loan: 50000, ...QUICK_LOAN_DEFAULTS, vatRate: 0.18 }

describe('סימולטור הלוואה מהירה — הדוגמה של דן (26/12)', () => {
  it('50,000 · 96 חודשים · 9% · עמלת הקמה 8% + מע״מ', () => {
    const q = quickLoanQuote(ex)
    expect(q.btbFee).toBe(4720); expect(q.gross).toBe(54720); expect(q.monthly).toBe(801.66)
  })
  it('שכר הטרחה שלנו 10% + מע״מ מהסכום בלי ה-BTB — לא משנה את ההחזר, רק מה שנשאר ביד', () => {
    const q = quickLoanQuote(ex)
    expect(q.feeBase).toBe(5000); expect(q.ours).toBe(5900); expect(q.hand).toBe(44100)
    expect(quickLoanQuote({ ...ex, feePct: 15 }).monthly).toBe(q.monthly)
    expect(quickLoanQuote({ ...ex, feePct: 15 }).gross).toBe(q.gross)
  })
  it('סה״כ החזר = החזר חודשי × חודשים', () => { const q = quickLoanQuote(ex); expect(q.total).toBe(801.66 * 96) })
})

describe('גבולות', () => {
  it('עד 96 חודשים, לפחות 1', () => {
    expect(quickLoanQuote({ ...ex, months: 120 }).months).toBe(96)
    expect(quickLoanQuote({ ...ex, months: 0 }).months).toBe(1)
  })
  it('ריבית 0 = קרן ÷ חודשים', () => { expect(monthlyPayment(54720, 0, 96)).toBe(570) })
  it('פחות חודשים = החזר גבוה יותר', () => { expect(quickLoanQuote({ ...ex, months: 24 }).monthly).toBeGreaterThan(quickLoanQuote({ ...ex, months: 96 }).monthly) })
  it('שכר טרחה מעל הסכום — מסומן', () => { expect(quickLoanQuote({ ...ex, feePct: 90 }).feeTooHigh).toBe(true); expect(quickLoanQuote(ex).feeTooHigh).toBe(false) })
  it('סכום 0 — אפסים, בלי NaN', () => { const q = quickLoanQuote({ ...ex, loan: 0 }); expect(q.monthly).toBe(0); expect(q.hand).toBe(0) })
})

describe('הדף מחשב אותו דבר (qlQuote ב-crm/harel-crm.html)', () => {
  const src = readFileSync('crm/harel-crm.html', 'utf8')
  const m = src.match(/\/\* QL-START \*\/([\s\S]*?)\/\* QL-END \*\//)
  it('הקטע קיים', () => { expect(m).toBeTruthy() })
  const qlQuote = new Function(m![1] + '; return qlQuote;')() as (x: QuickLoanInput) => ReturnType<typeof quickLoanQuote>
  for (const v of [ex, { ...ex, loan: 80000, months: 36, feePct: 12 }, { ...ex, ratePct: 0 }, { ...ex, loan: 12345, months: 61, ratePct: 11.5, btbPct: 6 }, { ...ex, months: 200 }])
    it(JSON.stringify([v.loan, v.months, v.ratePct, v.btbPct, v.feePct]), () => { expect(qlQuote(v)).toEqual(quickLoanQuote(v)) })
})
