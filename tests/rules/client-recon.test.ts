import { describe, expect, it } from 'vitest'
import { allocationThreshold, autoExempt, missingRequestText, reconcile, type ClientInvoice, type ReconBankRow } from '@/lib/rules/client-recon'
import { parseInvoiceList, parseInvoiceText } from '@/lib/import/invoice-list'

const bank: ReconBankRow[] = [
  { ref: 'b1', date: '2026-03-05', description: 'העברה מ-Acme Tech', amount: 11800 },
  { ref: 'b2', date: '2026-03-08', description: 'ספק משרדי', amount: -2360 },
  { ref: 'b3', date: '2026-03-10', description: 'עמלת פעולה', amount: -12.5 },
  { ref: 'b4', date: '2026-03-12', description: 'תשלום לספק לא מוכר', amount: -5900 },
  { ref: 'b5', date: '2026-03-15', description: 'הפקדה', amount: 3000 },
  { ref: 'b6', date: '2026-03-16', description: 'ישראכרט', amount: -4100 },
]
const inv: ClientInvoice[] = [
  { id: 's1', kind: 'sale', date: '2026-02-20', number: '1001', party: 'Acme Tech', amount: 11800 },
  { id: 'p1', kind: 'purchase', date: '2026-03-01', number: '77', party: 'ספק משרדי', amount: 2360 },
  { id: 'p2', kind: 'purchase', date: '2026-03-20', number: '78', party: 'אחר', amount: 900 },
]

describe('client bank reconciliation (22/12)', () => {
  it('matches, exempts by description, flags missing both ways', () => {
    const r = reconcile(bank, inv)
    const st = Object.fromEntries(r.rows.map((x) => [x.ref, x.status]))
    expect(st).toEqual({ b1: 'matched', b2: 'matched', b3: 'exempt', b4: 'missing', b5: 'missing', b6: 'exempt' })
    expect(r.rows.find((x) => x.ref === 'b1')!.reasons).toContain('השם מופיע בתיאור')
    expect(r.sum).toMatchObject({ matched: 2, exempt: 2, missing: 2, missingOut: 5900, missingOutCount: 1, missingIn: 3000, missingInCount: 1, vatAtRisk: 900, openPurchases: 1, openSales: 0 })
    expect(r.openInvoices.map((i) => i.id)).toEqual(['p2'])
  })
  it('direction, amount ±1 and date window are hard rules', () => {
    expect(reconcile([{ ref: 'x', date: '2026-03-05', description: 'x', amount: -11800 }], [inv[0]!]).rows[0]!.status).toBe('missing')
    expect(reconcile([{ ref: 'x', date: '2026-03-05', description: 'x', amount: 11801.5 }], [inv[0]!]).rows[0]!.status).toBe('missing')
    expect(reconcile([{ ref: 'x', date: '2026-08-05', description: 'x', amount: 11800 }], [inv[0]!]).rows[0]!.status).toBe('missing')
  })
  it('one invoice per row; name decides between equal amounts', () => {
    const two: ReconBankRow[] = [{ ref: 'a', date: '2026-03-02', description: 'אחר', amount: -1000 }, { ref: 'b', date: '2026-03-02', description: 'דלק ישיר', amount: -1000 }]
    const r = reconcile(two, [{ id: 'q', kind: 'purchase', date: '2026-03-01', party: 'דלק ישיר', amount: 1000 }])
    expect(r.rows.find((x) => x.ref === 'b')!.invoiceId).toBe('q'); expect(r.rows.find((x) => x.ref === 'a')!.status).toBe('missing')
  })
  it('manual decisions win: exempt, unexempt, link', () => {
    const r = reconcile(bank, inv, { exempt: { b5: 'הלוואת בעלים' }, unexempt: { b3: true }, links: { b4: 'p2' } })
    const m = Object.fromEntries(r.rows.map((x) => [x.ref, x]))
    expect(m.b5!.status).toBe('exempt'); expect(m.b5!.exemptReason).toBe('הלוואת בעלים')
    expect(m.b3!.status).toBe('missing'); expect(m.b4!.invoiceId).toBe('p2'); expect(m.b4!.manual).toBe(true)
  })
  it('auto-exempt patterns + allocation thresholds', () => {
    expect(autoExempt('ביטוח לאומי מעסיקים')).toBe('ביטוח לאומי'); expect(autoExempt('תשלום מע"מ')).toBe('תשלום מע"מ'); expect(autoExempt('כאלה ואחרים')).toBeNull()
    expect([allocationThreshold('2024-06-01'), allocationThreshold('2025-06-01'), allocationThreshold('2026-03-01'), allocationThreshold('2026-07-01')]).toEqual([25000, 20000, 10000, 5000])
    const r = reconcile([], [{ id: 'a', kind: 'purchase', date: '2026-07-01', amount: 7080, allocation: '' }, { id: 'b', kind: 'purchase', date: '2026-07-01', amount: 7080, allocation: '123456789' }, { id: 'c', kind: 'purchase', date: '2026-03-01', amount: 7080, allocation: '' }])
    expect(r.noAllocation.map((i) => i.id)).toEqual(['a'])
  })
  it('request text lists missing rows, nothing when complete', () => {
    const t = missingRequestText(reconcile(bank, inv), 'ישראל')
    expect(t).toContain('שלום ישראל'); expect(t).toContain('12/03 — תשלום לספק לא מוכר — 5,900 ₪'); expect(t).toContain('15/03 — הפקדה — 3,000 ₪')
    expect(missingRequestText(reconcile([], []))).toBe('')
  })
  it('invoice list: file headers + pasted text', () => {
    const p = parseInvoiceList([['דוח חשבוניות'], ['תאריך מסמך', 'מספר מסמך', 'שם לקוח', 'סה"כ כולל מע"מ'], ['05/03/2026', '1001', 'Acme', '11,800'], ['סה"כ', '', '', '11800']], 'sale', 2026)
    expect('invoices' in p && p.invoices).toEqual([{ id: 'sale:1001:2026-03-05:11800', kind: 'sale', date: '2026-03-05', number: '1001', party: 'Acme', amount: 11800 }])
    const t = parseInvoiceText('01/03/2026 ; 77 ; ספק ; 2,360\nשורה שבורה\n2026-03-20;78;אחר;900;', 'purchase', 2026)
    expect(t.invoices).toHaveLength(2); expect(t.bad).toEqual([2]); expect(t.invoices[1]!.allocation).toBeNull()
    expect('error' in parseInvoiceList([['a', 'b']], 'sale', 2026)).toBe(true)
  })
})
