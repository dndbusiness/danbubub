import { describe, it, expect } from 'vitest'
import { payrollLink } from '@/lib/jobs/rami'

/* דן 24/12: "למה השעון של רמי לא נכנס כמו כולם" — האבחון של rami_check (דגלים בלבד) */
const hours = [{ type: 'rate', unit: 'hours', rate: 1 }]
describe('payrollLink', () => {
  it('no payroll card → none', () => {
    expect(payrollLink({ payroll: { employees: [{ key: 'e1', name: 'עובדת', components: hours }] } }, { label: 'נציג', username: 'rep' }, 'rep')).toMatchObject({ card: false, via: 'none', emps: 1 })
  })
  it('linked by first name, with an hours unit', () => {
    expect(payrollLink({ payroll: { employees: [{ key: 'e1', name: 'נציג בדיקה', components: hours }] } }, { label: 'נציג', username: 'rep' }, 'rep')).toMatchObject({ card: true, via: 'name', hoursUnit: true })
  })
  it('linked manually (attKey), monthly only → no hours unit', () => {
    expect(payrollLink({ payroll: { employees: [{ key: 'e1', name: 'שם אחר', attKey: 'rep', components: [{ type: 'fixed', amount: 1 }] }] } }, { label: 'Rep', username: 'rep' }, 'rep'))
      .toMatchObject({ card: true, via: 'key', hoursUnit: false, compTypes: ['fixed'], labelIsHebrew: false })
  })
  it('removed card is ignored', () => {
    expect(payrollLink({ payroll: { employees: [{ key: 'e1', name: 'נציג', active: false, components: hours }] } }, { label: 'נציג' }, 'rep')).toMatchObject({ card: false, emps: 0 })
  })
})
