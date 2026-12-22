import { describe, it, expect } from 'vitest'
import { vatReport, vatProblems, vatHtml, payslipCalc, payslipProblems, payslipHtml, payslipYtdFrom, seniority, cpaList, cpaOf, reportSignFields, pnlHtml, type PayslipInput } from '@/lib/rules/cpa-reports'
import { guardPerms } from '@/lib/crm/auth'

const cpa = { name: 'רו"ח לדוגמה', license: '12345' }
const meta = { reportId: 'r1', preparedBy: 'דן', createdAt: '2026-12-22T10:00:00Z' }

describe('vat summary', () => {
  const v = { businessName: 'עסק', idNumber: '000000018', year: 2026, freq: 'bimonthly' as const, rows: [{ period: '04/2026', taxable: 162455, inputOther: 6105 }, { period: '02/2026', taxable: 152352, inputOther: 7483 }] }
  it('output vat per period, rounded; payable; totals', () => {
    const r = vatReport(v)
    expect(r.rows.map((x) => x.period)).toEqual(['02/2026', '04/2026'])
    expect(r.rows[0]).toMatchObject({ vatOut: 27423, inputTotal: 7483, payable: 19940, salesIncl: 179775 })
    expect(r.total).toMatchObject({ taxable: 314807, vatOut: 56665, inputTotal: 13588, payable: 43077 })
  })
  it('problems: other year, duplicate period', () => {
    expect(vatProblems(v, cpa)).toEqual([])
    expect(vatProblems({ ...v, rows: [...v.rows, { period: '02/2025', taxable: 1 }] }, cpa)).toContain('יש תקופה משנה אחרת')
    expect(vatProblems({ ...v, rows: [...v.rows, { period: '02/2026', taxable: 1 }] }, cpa)).toContain('תקופה מופיעה פעמיים')
  })
  it('html: 12 months, landscape, letterhead', () => {
    const h = vatHtml(v, cpa, meta)
    expect(h).toContain('A4 landscape'); expect(h).toContain('12/2026'); expect(h).toContain('מ.ר. 12345'); expect(h).not.toMatch(/<img/i)
  })
})

describe('payslip', () => {
  const p: PayslipInput = { month: '08/2026', employer: { name: 'חברה', companyId: '510000000', deductionsFile: '910000000' }, employee: { name: 'עובד', idNumber: '000000018' },
    payments: [{ label: 'משכורת', amount: 21000 }, { label: 'פרמיה', amount: 14000 }, { label: 'שווי רכב', amount: 0, taxValue: 4800 }, { label: 'בונוס', amount: 18000 }],
    pensionFunds: [{ label: 'פנסיה', amount: 3000 }, { label: 'השתלמות', amount: 400 }] } /* נתונים סינתטיים */
  it('hand-calculated: tax by brackets, BL to ceiling, pension credit', () => {
    const c = payslipCalc(p)
    expect(c).toMatchObject({ gross: 53000, taxValues: 4800, taxable: 57800, blBase: 51910, bl: 3185.39, health: 2537.82, incomeTax: 17222.95, pension: 3400, marginal: 0.47 })
    expect(c.net).toBe(Math.round((53000 - 17222.95 - 3185.39 - 2537.82 - 3400) * 100) / 100)
  })
  it('problems', () => {
    expect(payslipProblems(p, cpa)).toEqual([])
    expect(payslipProblems({ ...p, month: '13/2026' }, cpa)).toContain('חודש לא תקין (MM/YYYY)')
    expect(payslipProblems({ ...p, employer: { ...p.employer, deductionsFile: '12' } }, cpa)).toContain('תיק ניכויים לא תקין')
  })
  it('html: sections and net', () => {
    const h = payslipHtml(p, cpa, meta)
    for (const t of ['תלוש שכר', 'לחודש אוגוסט 2026', 'ניכויי חובה', 'ניכויי רשות', 'נתונים נוספים', 'הפרשות מעסיק', 'מצטבר ינואר–אוגוסט 2026', 'חופשה (ימים)', 'שכר נטו', 'נטו לתשלום', 'כמות', 'תעריף', 'ותק']) expect(h).toContain(t)
    expect(h).not.toContain('class="lh"><div><b>') /* בראש התלוש המעסיק, לא נייר המכתבים של רואה החשבון */
    expect(h).toContain('הופק ע"י')
  })
  it('cumulative tax: same salary every month = the monthly tax; a bonus month pays by the cumulative brackets', () => {
    const base: PayslipInput = { ...p, payments: [{ label: 'משכורת', amount: 15000 }], pensionFunds: [{ label: 'פנסיה', amount: 900 }] }
    const m = payslipCalc(base)
    const prev = { months: 7, gross: 7 * 15000, taxValues: 0, incomeTax: 7 * m.incomeTax, bl: 0, health: 0, pension: 7 * 900, net: 0 }
    const c = payslipCalc({ ...base, ytdPrev: prev })
    expect(c.cumulative).toBe(true)
    expect(Math.abs(c.incomeTax - m.incomeTax)).toBeLessThan(0.05)
    expect(m.cumulative).toBe(false)
    /* חודש עם בונוס: המצטבר מפזר אותו על המדרגות של 8 חודשים — פחות מס מהחישוב החודשי */
    const bonus = { ...base, payments: [...base.payments, { label: 'בונוס', amount: 30000 }] }
    expect(payslipCalc({ ...bonus, ytdPrev: prev }).incomeTax).toBeLessThan(payslipCalc(bonus).incomeTax)
    const h = payslipHtml({ ...bonus, ytdPrev: { ...prev, funds: { 'פנסיה': 6300 } } }, cpa, meta)
    for (const t of ['גילום', 'חישוב מצטבר', 'שכר מינימום לחודש', 'לא חויב מס', 'בעל שליטה', 'בסיס השכר', 'שכר מבוטח', '7,200.00']) expect(h).toContain(t)
  })
  it('seniority to the end of the payslip month', () => {
    expect(seniority('2022-03-01', '11/2026')).toBe('4 שנים ו-9 חודשים')
    expect(seniority('2026-08-15', '08/2026')).toBe('חודש')
    expect(seniority('2025-09-01', '08/2026')).toBe('שנה')
    expect(seniority('', '08/2026')).toBe('')
  })
  it('year-to-date from earlier payslips of the same employee (one per month, same year)', () => {
    const jan = { ...p, month: '01/2026' }, feb = { ...p, month: '02/2026' }, other = { ...p, month: '01/2026', employee: { name: 'x', idNumber: '999999998' } }
    const y = payslipYtdFrom([{ kind: 'payslip', input: feb }, { kind: 'payslip', input: jan }, { kind: 'payslip', input: jan }, { kind: 'payslip', input: other }, { kind: 'payslip', input: { ...p, month: '09/2026' } }, { kind: 'pnl', input: {} }], p)!
    expect(y.months).toBe(2)
    expect(y.gross).toBe(106000)
    expect(payslipYtdFrom([], p)).toBeUndefined()
    const h = payslipHtml({ ...p, ytdPrev: y }, cpa, meta)
    expect(h).toContain('159,000.00') /* ברוטו מצטבר = 3 חודשים */
  })
})

describe('several CPAs', () => {
  it('list from cpas; legacy single cpa = first; pick by id', () => {
    expect(cpaList({ cpa: { name: 'א', license: '1' } })).toEqual([{ name: 'א', license: '1', id: 'cpa1' }])
    const st = { cpa: { name: 'ישן', license: '1' }, cpas: [{ id: 'y', name: 'יוסי', license: '2' }, { name: 'שאדי', license: '3' }] }
    expect(cpaList(st).map((c) => c.id)).toEqual(['y', 'cpa2'])
    expect(cpaOf(st, 'cpa2')?.name).toBe('שאדי')
    expect(cpaOf(st, 'nope')?.name).toBe('יוסי')
    expect(cpaOf({}, null)).toBeNull()
  })
  it('only Dan changes settings.cpas', () => {
    const out = guardPerms({ cpas: [{ name: 'x', phone: '2' }], y: 1 }, { cpas: [{ name: 'x', phone: '1' }] } as never, { k: 'hadas', r: 'admin' } as never)
    expect(out).toEqual({ y: 1, cpas: [{ name: 'x', phone: '1' }] })
  })
  it('sign fields per kind stay on the page', () => {
    for (const k of ['pnl', 'vat', 'payslip'] as const) expect(reportSignFields(k).every((f) => f.y + f.h < 0.97 && f.x + f.w < 1)).toBe(true)
  })
  it('pnl: expense lines positive %, group total negative in parentheses', () => {
    const h = pnlHtml({ businessName: 'ע', ownerName: 'ב', idNumber: '000000018', from: '2026-01-01', to: '2026-12-31', revenue: [{ label: 'הכנסות', amount: 1000 }], openingInv: 0, purchases: [], closingInv: 0, expenses: [{ label: 'א', amount: 100 }, { label: 'ב', amount: 50 }] }, cpa, meta)
    expect(h).toContain('10.00 %'); expect(h).toContain('(150)'); expect(h).toContain('-15.00 %'); expect(h).toContain('לשנה שנסתיימה ב')
  })
})

import { balanceTotals, balanceProblems, balanceHtml, letterProblems, letterHtml, crossCheck, type BalanceInput, type LetterInput } from '@/lib/rules/cpa-reports'
describe('balance sheet + CPA letter + cross-check (22/12)', () => {
  const bal: BalanceInput = { businessName: 'עסק', idNumber: '000000018', date: '2025-12-31', audited: false,
    currentAssets: [{ label: 'מזומנים', amount: 120000 }, { label: 'לקוחות', amount: 85000 }], fixedAssets: [{ label: 'ציוד, נטו', amount: 40000 }],
    currentLiabilities: [{ label: 'ספקים', amount: 30000 }, { label: 'אשראי', amount: 20000 }], longTermLiabilities: [{ label: 'הלוואות', amount: 60000 }], equity: [{ label: 'הון בעלים', amount: 135000 }] }
  it('balances to the shekel; unbalanced = explained', () => {
    expect(balanceTotals(bal)).toMatchObject({ assets: 245000, liabEq: 245000, diff: 0 })
    expect(balanceProblems(bal, cpa)).toEqual([])
    expect(balanceProblems({ ...bal, equity: [{ label: 'הון', amount: 100000 }] }, cpa)[0]).toMatch(/לא מאוזן.*35,000/)
  })
  it('unaudited is marked; audited = opinion page first, with the signature', () => {
    const u = balanceHtml(bal, cpa, meta)
    expect(u).toContain('מאזן (לא מבוקר) ליום 31/12/2025'); expect(u).toContain('לא בוקר ולא נסקר'); expect(u).not.toContain('דוח רואה החשבון המבקר')
    const a = balanceHtml({ ...bal, audited: true }, cpa, meta)
    expect(a.indexOf('דוח רואה החשבון המבקר')).toBeLessThan(a.indexOf('נכסים שוטפים'))
    expect(a.match(/class="sig"/g)?.length).toBe(1); expect(a).toContain('עמוד 2 מתוך 2'); expect(a).not.toMatch(/<img/i)
  })
  const let_: LetterInput = { to: 'בנק לדוגמה', businessName: 'עסק', idNumber: '000000018', basis: 'filed', date: '2026-12-22', years: [{ year: 2025, turnover: 374050, profit: 359699 }] }
  it('letter: fields + text', () => {
    expect(letterProblems(let_, cpa)).toEqual([])
    expect(letterProblems({ ...let_, to: '', years: [] }, cpa)).toEqual(expect.arrayContaining(['חסר למי האישור (לכבוד)', 'בין שנה אחת לחמש שנים']))
    const h = letterHtml(let_, cpa, meta); expect(h).toContain('הדוחות שהוגשו למס הכנסה'); expect(h).toContain('374,050'); expect(h).toContain('לכבוד<br><b>בנק לדוגמה')
  })
  it('cross-check: P&L vs VAT vs letter, same client and year', () => {
    const pnl = { kind: 'pnl' as const, input: { businessName: 'ע', ownerName: 'ב', idNumber: '1', from: '2025-01-01', to: '2025-12-31', revenue: [{ label: 'הכנסות', amount: 374050 }], openingInv: 0, purchases: [], closingInv: 0, expenses: [{ label: 'א', amount: 14351 }] } }
    const vat = { kind: 'vat' as const, input: { businessName: 'ע', idNumber: '1', year: 2025, freq: 'bimonthly', rows: [{ period: '02/2025', taxable: 200000 }, { period: '04/2025', taxable: 174050 }] } }
    expect(crossCheck('letter', let_, [pnl, vat])).toEqual([])
    expect(crossCheck('letter', { ...let_, years: [{ year: 2025, turnover: 500000, profit: 359699 }] }, [pnl, vat])).toHaveLength(2)
    expect(crossCheck('pnl', pnl.input, [{ ...vat, input: { ...vat.input, rows: [{ period: '02/2025', taxable: 100000 }] } }])[0]).toMatch(/שונות מסה"כ העסקאות/)
    expect(crossCheck('pnl', pnl.input, [])).toEqual([])
  })
})
