import { describe, expect, it } from 'vitest'
import { buildPayslip, payrollRun, report102, ytdFromSlips, type ClientEmployee, type StoredSlip } from '@/lib/rules/client-payroll'
import { payslipCalc } from '@/lib/rules/cpa-reports'

/* נתונים סינתטיים בלבד */
const er = { name: 'חברה לדוגמה בע"מ', companyId: '510000000', deductionsFile: '910000000' }
const e1: ClientEmployee = { id: 'e1', active: true, name: 'עובד א', idNumber: '000000018', startDate: '2024-03-01', creditPoints: 2.25, fixed: [{ code: '001', label: 'משכורת', amount: 12000 }], pensionFunds: [{ label: 'קרן פנסיה', amount: 720 }], voluntary: [], vacationAccrual: 1.25, vacationOpening: 6, sickOpening: 10 }
const e2: ClientEmployee = { id: 'e2', active: true, name: 'עובד ב', idNumber: '000000026', fixed: [{ label: 'משכורת', amount: 8000 }], pensionFunds: [], voluntary: [] }
const off: ClientEmployee = { ...e2, id: 'e3', active: false, name: 'עובד ג', idNumber: '000000034' }

describe('client payroll run', () => {
  it('runs active employees only, skip respected, extra components added', () => {
    const R = payrollRun(er, [e1, e2, off], '01/2026', { e2: { skip: true }, e1: { extra: [{ label: 'בונוס', amount: 1000 }], workDays: 21 } }, [])
    expect(R.slips.map((s) => s.empId)).toEqual(['e1'])
    expect(R.skipped).toEqual(['עובד ב'])
    expect(R.slips[0]!.calc.gross).toBe(13000)
    expect(R.slips[0]!.input.workDays).toBe(21)
    expect(R.r102.employees).toBe(1)
    expect(R.r102.incomeTax).toBe(R.slips[0]!.calc.incomeTax)
  })
  it('year-to-date and leave balances come from the previous slips; another year is ignored', () => {
    const jan = buildPayslip(er, e1, '01/2026', { vacationUsed: 2 }, [])
    expect(jan.ytdPrev).toBeUndefined()
    expect(jan.vacation).toEqual({ prev: 6, accrued: 1.25, used: 2 })
    const prior: StoredSlip[] = [{ empId: 'e1', month: '01/2026', input: jan, calc: payslipCalc(jan), status: 'approved' },
      { empId: 'e1', month: '12/2025', input: jan, calc: payslipCalc(jan), status: 'approved' }]
    const feb = buildPayslip(er, e1, '02/2026', {}, prior)
    expect(feb.ytdPrev?.months).toBe(1)
    expect(feb.ytdPrev?.gross).toBe(12000)
    expect(feb.ytdPrev?.funds).toEqual({ 'קרן פנסיה': 720 })
    expect(feb.vacation?.prev).toBe(5.25)
    expect(feb.sick?.prev).toBe(11.5)
    expect(payslipCalc(feb).cumulative).toBe(true)
    expect(ytdFromSlips(prior, 'e1', '01/2026')).toBeUndefined()
  })
  it('flags a bad id and an employee with no components', () => {
    const R = payrollRun(er, [{ ...e2, idNumber: '12', fixed: [] }], '03/2026', {}, [])
    expect(R.slips[0]!.problems).toEqual(['אין רכיבי שכר', 'מספר זהות לא תקין'])
  })
  it('102 sums employee and employer national insurance', () => {
    const a = payslipCalc(buildPayslip(er, e1, '01/2026', {}, [])), b = payslipCalc(buildPayslip(er, e2, '01/2026', {}, []))
    const r = report102([a, b])
    expect(r.blTotal).toBeCloseTo(a.bl + a.health + a.employerBl + b.bl + b.health + b.employerBl, 2)
    expect(r.taxable).toBe(20000)
  })
})
