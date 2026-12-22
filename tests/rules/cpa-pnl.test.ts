import { describe, it, expect } from 'vitest'
import { pnlTotals, pnlProblems, pnlHtml, fmtIls, cpaSignFields, type PnlInput } from '@/lib/rules/cpa-pnl'

const base: PnlInput = {
  businessName: 'עסק לדוגמה', ownerName: 'ישראל ישראלי', idNumber: '000000018', from: '2026-01-01', to: '2026-04-30',
  revenue: [{ label: 'מכירות', amount: 1000 }], openingInv: 100, purchases: [{ label: 'קניות', amount: 600 }], closingInv: 200,
  expenses: [{ label: 'שכר', amount: 150 }, { label: 'דלק', amount: 50.4 }],
}
const cpa = { name: 'רו"ח לדוגמה', license: '12345' }

describe('cpa pnl', () => {
  it('totals: cogs = opening + purchases − closing; net = gross − expenses', () => {
    expect(pnlTotals(base)).toEqual({ revenue: 1000, purchases: 600, cogs: 500, gross: 500, expenses: 200, net: 300 })
  })
  it('loss and negative format', () => {
    const t = pnlTotals({ ...base, expenses: [{ label: 'x', amount: 900 }] })
    expect(t.net).toBe(-400)
    expect(fmtIls(-1234567)).toBe('(1,234,567)')
    expect(fmtIls(2541377)).toBe('2,541,377')
  })
  it('problems: missing cpa, bad id, bad period', () => {
    expect(pnlProblems(base, cpa)).toEqual([])
    expect(pnlProblems(base, null)[0]).toMatch(/רואה החשבון/)
    expect(pnlProblems({ ...base, idNumber: '12' }, cpa)).toContain('מספר זהות / ח"פ לא תקין')
    expect(pnlProblems({ ...base, from: '2026-05-01' }, cpa)).toContain('התקופה לא תקינה')
  })
  it('html: cpa letterhead, escaped, no stamp image, validity note', () => {
    const h = pnlHtml({ ...base, businessName: '<b>x</b> Ltd' }, cpa, { reportId: 'r1', preparedBy: 'דן', createdAt: '2026-12-22T10:00:00Z' })
    expect(h).toContain('מ.ר. 12345')
    expect(h).toContain('&#60;b&#62;x&#60;/b&#62; Ltd')
    expect(h).not.toMatch(/<img/i)
    expect(h).toContain('תקף רק עם חתימת רואה החשבון')
    expect(h).toContain('>300<')
  })
  it('sign fields: one signer, signature + name + date on page 1', () => {
    const f = cpaSignFields()
    expect(f.map((x) => x.kind)).toEqual(['signature', 'name', 'date'])
    expect(f.every((x) => x.signer === 1 && x.page === 0 && x.y + x.h < 0.97)).toBe(true)
  })
})

import { guardPerms } from '@/lib/crm/auth'
describe('settings.cpa — only Dan changes it', () => {
  const stored = { cpa: { name: 'א', phone: '0500000001' } } as never
  it('non-owner write keeps the stored cpa', () => {
    const out = guardPerms({ cpa: { name: 'א', phone: '0500000002' }, x: 1 }, stored, { k: 'hadas', r: 'admin' } as never)
    expect(out).toEqual({ x: 1, cpa: { name: 'א', phone: '0500000001' } })
  })
  it('owner can change it', () => {
    expect(guardPerms({ cpa: { phone: '2' } }, stored, { k: 'dan', r: 'owner' } as never)).toEqual({ cpa: { phone: '2' } })
  })
})
