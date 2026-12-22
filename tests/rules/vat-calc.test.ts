import { describe, expect, it } from 'vitest'
import { classifyInvoice, learnVat, periodOf, vatFromInvoices, type VatRules } from '@/lib/rules/vat-calc'
import type { ClientInvoice } from '@/lib/rules/client-recon'
import { parseInvoiceList } from '@/lib/import/invoice-list'

/* נתונים סינתטיים בלבד */
const inv: ClientInvoice[] = [
  { id: 's1', kind: 'sale', date: '2026-01-10', party: 'לקוח מקומי', amount: 11800, net: 10000, vat: 1800 },
  { id: 's2', kind: 'sale', date: '2026-02-03', party: 'Globex Inc', amount: 5000, net: 5000, vat: 0 },
  { id: 's3', kind: 'sale', date: '2026-02-20', party: 'דירת מגורים', amount: 4000, net: 4000, vat: 0 },
  { id: 's4', kind: 'sale', date: '2026-03-01', party: 'לקוח בלי עמודה', amount: 1180 },
  { id: 's5', kind: 'sale', date: '2026-01-25', party: 'לקוח מקומי', amount: 1180, net: 1000, vat: 180, credit: true },
  { id: 'p1', kind: 'purchase', date: '2026-01-15', party: 'KSP', desc: 'מחשב נייד', amount: 5900, net: 5000, vat: 900 },
  { id: 'p2', kind: 'purchase', date: '2026-02-11', party: 'משרד רו"ח', amount: 2360, net: 2000, vat: 360 },
  { id: 'p3', kind: 'purchase', date: '2026-02-12', party: 'עוסק פטור', amount: 700, net: 700, vat: 0 },
  { id: 'p4', kind: 'purchase', date: '2026-02-14', party: 'ספק ציוד משרדי', amount: 118 },
  { id: 'p5', kind: 'purchase', date: '2026-02-15', party: 'סונול', desc: 'דלק', amount: 590, net: 500, vat: 90 },
  { id: 'old', kind: 'sale', date: '2025-12-30', party: 'x', amount: 100 },
]

describe('ESNA from invoices (22/12)', () => {
  it('periods: bimonthly ends on the even month', () => {
    expect(periodOf('2026-01-10', 'bimonthly')).toBe('02/2026')
    expect(periodOf('2026-02-28', 'bimonthly')).toBe('02/2026')
    expect(periodOf('2026-03-01', 'bimonthly')).toBe('04/2026')
    expect(periodOf('2026-03-01', 'monthly')).toBe('03/2026')
  })
  it('classifies sales: taxable / zero (abroad) / exempt; purchases: equipment / other / no VAT', () => {
    const c = Object.fromEntries(inv.map((i) => [i.id, classifyInvoice(i)]))
    expect(c.s1).toMatchObject({ cls: 'taxable', source: 'vatcol', net: 10000, vat: 1800 })
    expect(c.s2).toMatchObject({ cls: 'zero', net: 5000, vat: 0 })
    expect(c.s3).toMatchObject({ cls: 'exempt', net: 4000, vat: 0 })
    expect(c.s4).toMatchObject({ cls: 'taxable', source: 'default', net: 1000, vat: 180 })
    expect(c.s5).toMatchObject({ cls: 'taxable', net: -1000, vat: -180 })
    expect(c.p1).toMatchObject({ cls: 'equip', vat: 900 })
    expect(c.p2).toMatchObject({ cls: 'other', vat: 360 })
    expect(c.p3).toMatchObject({ cls: 'none', vat: 0 })
    expect(c.p4).toMatchObject({ cls: 'other', vat: 18 })
    expect(c.p5!.check).toMatch(/רכב/)
  })
  it('sums each period for the form, skips other years', () => {
    const r = vatFromInvoices(inv, {}, 2026, 'bimonthly')
    expect(r.outside).toBe(1)
    expect(r.periods.find((p) => p.period === '02/2026')).toMatchObject({ taxable: 9000, exempt: 4000, zero: 5000, inputEquip: 900, inputOther: 468, vatOut: 1620 })
    expect(r.periods.find((p) => p.period === '04/2026')).toMatchObject({ taxable: 1000, vatOut: 180 })
    expect(r.periods).toHaveLength(6)
  })
  it('learns: a correction for a party applies to all its invoices, overrides the guess', () => {
    let rules: VatRules = {}
    rules = learnVat(rules, inv[2]!, 'zero', '2026-12-22T10:00:00Z', 'dan')
    const again: ClientInvoice = { id: 's9', kind: 'sale', date: '2026-05-01', party: 'דירת  מגורים', amount: 4000, net: 4000, vat: 0 }
    expect(classifyInvoice(again, rules)).toMatchObject({ cls: 'zero', source: 'learned' })
    rules = learnVat(rules, inv[1]!, 'exempt', '2026-12-22T10:00:00Z', 'dan', true)
    expect(classifyInvoice(inv[1]!, rules)).toMatchObject({ cls: 'exempt', source: 'invoice' })
    expect(learnVat(rules, inv[0]!, 'equip', 'x')).toBe(rules) /* סיווג של ספק לא חל על מכירה */
    expect(vatFromInvoices(inv, rules, 2026, 'bimonthly').sum.learned).toBe(2)
  })
  it('reads net / VAT / description / credit note columns from an export', () => {
    const p = parseInvoiceList([
      ['תאריך', 'מספר מסמך', 'סוג מסמך', 'שם לקוח', 'תיאור', 'סכום לפני מע"מ', 'מע"מ', 'סה"כ כולל מע"מ'],
      ['05/01/2026', '1001', 'חשבונית מס', 'לקוח א', 'ייעוץ', '1,000', '180', '1,180'],
      ['06/01/2026', '1002', 'חשבונית זיכוי', 'לקוח א', '', '-500', '-90', '-590'],
      ['07/01/2026', '1003', 'חשבונית מס', 'Initech Ltd', 'export', '2,000', '0', '2,000'],
    ], 'sale', 2026)
    if ('error' in p) throw new Error(p.error)
    expect(p.invoices[0]).toMatchObject({ net: 1000, vat: 180, amount: 1180, desc: 'ייעוץ' })
    expect(p.invoices[1]).toMatchObject({ credit: true, amount: 590, vat: 90 })
    expect(vatFromInvoices(p.invoices, {}, 2026, 'monthly').periods[0]).toMatchObject({ taxable: 500, zero: 2000, vatOut: 90 })
  })
})
