import { describe, it, expect } from 'vitest'
import { salaryNet, selfEmployedNet, vatPeriod, monthlyPayment, principalFor, mixCheck, recognizedIncome, capacity, incomeTaxAnnual } from '@/lib/rules/fin-calc'

describe('fin-calc', () => {
  it('income tax by bracket', () => {
    const t = incomeTaxAnnual(120000)
    expect(t.tax).toBe(13435.2)
    expect(t.lines.map((l) => l.rate)).toEqual([0.1, 0.14])
    expect(t.marginal).toBe(0.14)
  })
  it('salary 10,000 gross, 2.25 points, 6% pension (hand-calculated)', () => {
    const s = salaryNet({ gross: 10000 })
    expect(s.taxBeforeCredits).toBe(1119.6)
    expect(s.pointsCredit).toBe(544.5)
    expect(s.pensionCredit).toBe(210)
    expect(s.incomeTax).toBe(365.1)
    expect(s.bl).toBe(251.69)
    expect(s.health).toBe(371.07)
    expect(s.net).toBe(8412.14)
  })
  it('low salary pays no income tax, never negative', () => {
    expect(salaryNet({ gross: 5000 }).incomeTax).toBe(0)
  })
  it('self-employed 120,000 profit (hand-calculated)', () => {
    const s = selfEmployedNet(120000)
    expect(s.bl).toBe(7849.92)
    expect(s.health).toBe(4452.84)
    expect(s.taxable).toBe(115918.04)
    expect(s.incomeTax).toBe(6329.73)
    expect(s.net).toBe(101367.51)
  })
  it('vat — excl and incl', () => {
    expect(vatPeriod({ sales: 100000, purchases: 50000 }).payable).toBe(9000)
    expect(vatPeriod({ sales: 118000, purchases: 59000, incl: true }).payable).toBe(9000)
  })
  it('spitzer payment and inverse', () => {
    expect(monthlyPayment(1000000, 5, 30)).toBe(5368.22)
    expect(Math.abs(principalFor(5368.22, 5, 30) - 1000000)).toBeLessThan(5)
    expect(monthlyPayment(120000, 0, 10)).toBe(1000)
  })
  it('mix: BoI checks', () => {
    const ok = mixCheck([{ kind: 'prime', amount: 400000, ratePct: 5.5, years: 30 }, { kind: 'fixed_unlinked', amount: 400000, ratePct: 5, years: 30 }, { kind: 'var5_linked', amount: 200000, ratePct: 4, years: 25 }],
      { propertyValue: 1500000, buyer: 'single', netIncome: 20000 })
    expect(ok.checks.every((c) => c.ok === true)).toBe(true)
    expect(ok.shares.fixed).toBeCloseTo(0.4)
    const bad = mixCheck([{ kind: 'prime', amount: 900000, ratePct: 5.5, years: 32 }, { kind: 'fixed_linked', amount: 100000, ratePct: 4, years: 30 }], { propertyValue: 1200000, buyer: 'investor', netIncome: 9000 })
    expect(bad.checks.filter((c) => c.ok === false).length).toBe(5)
  })
  it('recognized income and capacity', () => {
    const r = recognizedIncome([{ label: 'שכר', monthly: 15000, pct: 1 }, { label: 'שכירות', monthly: 4000, pct: 0.8 }])
    expect(r.total).toBe(18200)
    const c = capacity({ income: 18200, otherMonthly: 1280, ptiPct: 0.4, ratePct: 5, years: 30, propertyValue: 1000000 })
    expect(c.payment).toBe(6000)
    expect(c.limitedBy).toBe('ltv')
    expect(c.max).toBe(750000)
  })
})
