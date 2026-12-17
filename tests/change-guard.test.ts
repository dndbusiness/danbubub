import { describe, expect, it } from 'vitest'
import { guardChange } from '../lib/rules/change-guard'

/* דן 17/12: מחיקה או שינוי מעבר להוספה — רק עם קוד אישור. הוספה — תמיד */
const g = (coll: string, prev: Record<string, unknown> | null, next: Record<string, unknown> | null, op: 'set' | 'update' | 'delete' = 'update', prevRowDeleted = false) => guardChange(coll, prev, next, { op, prevRowDeleted })
describe('guardChange', () => {
  it('מסמך חדש — הוספה, בלי קוד', () => expect(g('transactions', null, { net: 100 }, 'set').needs).toBe(false))
  it('שחזור של מה שנמחק — בלי קוד', () => expect(g('clients', { name: 'א', deletedAt: 'x' }, { name: 'א', deletedAt: null }).needs).toBe(false))
  it('מחיקת לקוח / ליד / תנועה — קוד', () => {
    expect(g('clients', { name: 'א' }, null, 'delete').reasons).toEqual(['מחיקת לקוח'])
    expect(g('leads', { name: 'א' }, { name: 'א', deletedAt: '2026-12-17' }).reasons).toEqual(['מחיקת ליד'])
    expect(g('transactions', { net: 5 }, { net: 5, deletedAt: 'x' }).needs).toBe(true)
  })
  it('כספים: שינוי סכום / תאריך — קוד · 1000 מול "1000.00" — לא שינוי', () => {
    expect(g('transactions', { net: 1000, date: '2026-11-01' }, { net: 1100, date: '2026-11-01' }).reasons).toEqual(['שינוי סכום'])
    expect(g('transactions', { net: 1000 }, { net: '1000.00' }).needs).toBe(false)
    expect(g('transactions', { date: '2026-11-01' }, { date: '2026-11-02' }).reasons).toEqual(['שינוי תאריך'])
  })
  it('כספים: אישור תקבול, חשבונית, שדה חדש — בלי קוד', () => {
    expect(g('transactions', { net: 1, confirmed: false }, { net: 1, confirmed: true, invoice: '123', invoiceAt: 'x', note: 'חדש' }).needs).toBe(false)
  })
  it('כספים: שדה שהיה ריק ומולא — הוספה', () => expect(g('transactions', { net: 1, clientId: '' }, { net: 1, clientId: 'c1' }).needs).toBe(false))
  it('לקוח: שינוי שלב / סטטוס / אחראי — עבודה רגילה', () => expect(g('clients', { name: 'א', stage: 'a', status: 'open', resp: 'dan' }, { name: 'א', stage: 'b', status: 'won', resp: 'hadas' }).needs).toBe(false))
  it('לקוח: החלפת טלפון / מחיקת ת״ז / שכ״ט — קוד', () => {
    const r = g('clients', { name: 'א', phone: '050', idNumber: '1', fee: 8000 }, { name: 'א', phone: '052', idNumber: '', fee: 6000 })
    expect(r.reasons).toEqual(['שינוי טלפון', 'מחיקת ת״ז', 'שינוי שכ״ט'])
  })
  it('לקוח: עוד הגשה / עוד יומן — הוספה · הגשה שנעלמה — קוד', () => {
    expect(g('clients', { submissions: [{ bank: 'א' }], log: [1] }, { submissions: [{ bank: 'א' }, { bank: 'ב' }], log: [1, 2] }).needs).toBe(false)
    expect(g('clients', { submissions: [{ bank: 'א' }, { bank: 'ב' }] }, { submissions: [{ bank: 'א' }] }).reasons).toEqual(['הגשות: 2 ← 1'])
  })
  it('צפי / שכר — עריכה בלי קוד, מחיקה עם קוד', () => {
    expect(g('planned', { amount: 100, date: '2026-12-01' }, { amount: 200, date: '2026-12-05' }).needs).toBe(false)
    expect(g('payroll', { hours: 10 }, { hours: 12 }).needs).toBe(false)
    expect(g('planned', { amount: 100 }, { amount: 100, deletedAt: 'x' }).reasons).toEqual(['מחיקת רשומה כספית'])
  })
  it('כספים: set מחדש עם createdAt אחר / בלי קישור להתחייבות — לא שינוי תוכן', () => expect(g('transactions', { net: 5, createdAt: 'a', accrualId: 'x' }, { net: 5, createdAt: 'b' }, 'set').needs).toBe(false))
  it('אוספים אחרים (משימות, הגדרות) — בלי שומר', () => expect(g('tasks', { title: 'א' }, null, 'delete').needs).toBe(false))
})
