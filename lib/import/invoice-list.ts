/**
 * רשימת חשבוניות של לקוח (דן 22/12, התאמה לבנק ללקוח) — מייצוא של תוכנת החשבוניות שלו (Excel / CSV)
 * או מהדבקה: "תאריך ; מספר ; שם ; סכום כולל מע״מ ; מספר הקצאה". טהור.
 * הכותרות מזוהות לפי מילים נפוצות (תאריך / מספר מסמך / לקוח או ספק / סה"כ כולל מע"מ / מספר הקצאה).
 */
import type { Cell } from './workbook.js'
import { toIsoDate, toNumber } from './workbook.js'
import type { ClientInvoice, InvoiceKind } from '../rules/client-recon.js'

const norm = (s: unknown) => String(s ?? '').replace(/[׳״'"]+/g, '').replace(/\s+/g, ' ').trim()
const COLS = {
  date: ['תאריך מסמך', 'תאריך חשבונית', 'תאריך הפקה', 'תאריך', 'date'],
  number: ['מספר מסמך', 'מספר חשבונית', 'מס מסמך', 'מס חשבונית', 'מספר', 'number'],
  party: ['שם לקוח', 'שם ספק', 'לקוח', 'ספק', 'שם', 'name', 'customer', 'supplier'],
  amount: ['סהכ כולל מעמ', 'סכום כולל מעמ', 'כולל מעמ', 'סהכ לתשלום', 'סהכ', 'סכום', 'total', 'amount'],
  allocation: ['מספר הקצאה', 'מס הקצאה', 'הקצאה', 'allocation'],
}
const find = (h: string[], keys: string[]) => { for (const k of keys) { const i = h.findIndex((x) => x === norm(k)); if (i >= 0) return i } for (const k of keys) { const i = h.findIndex((x) => x.includes(norm(k))); if (i >= 0) return i } return -1 }

export function parseInvoiceList(rows: Cell[][], kind: InvoiceKind, defaultYear: number): { invoices: ClientInvoice[]; skipped: number } | { error: string } {
  let hi = -1, ix = { date: -1, number: -1, party: -1, amount: -1, allocation: -1 }
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const h = (rows[i] ?? []).map((c) => norm(c).toLowerCase())
    const t = { date: find(h, COLS.date), number: find(h, COLS.number), party: find(h, COLS.party), amount: find(h, COLS.amount), allocation: find(h, COLS.allocation) }
    if (t.date >= 0 && t.amount >= 0) { hi = i; ix = t; break }
  }
  if (hi < 0) return { error: 'לא נמצאו בקובץ עמודות "תאריך" ו"סכום" — אפשר להדביק במקום: תאריך ; מספר ; שם ; סכום' }
  const out: ClientInvoice[] = []
  let skipped = 0
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i] ?? []
    const date = toIsoDate(r[ix.date], defaultYear), amount = toNumber(r[ix.amount] ?? null)
    if (!date || amount === null || amount === 0) { if (r.some((c) => c !== null && c !== undefined && c !== '')) skipped++; continue }
    if (/^סה.?כ|total/i.test(norm(r[0]))) { skipped++; continue }
    const number = ix.number >= 0 ? norm(r[ix.number]) || undefined : undefined
    out.push({ id: `${kind}:${number ?? 'r' + (i + 1)}:${date}:${Math.abs(amount)}`, kind, date, number, party: ix.party >= 0 ? norm(r[ix.party]) || undefined : undefined,
      amount: Math.round(Math.abs(amount) * 100) / 100, ...(ix.allocation >= 0 ? { allocation: norm(r[ix.allocation]) || null } : {}) })
  }
  if (!out.length) return { error: 'לא נמצאו חשבוניות ברשימה' }
  return { invoices: dedup(out), skipped }
}

/** הדבקה: שורה לכל חשבונית — תאריך ; מספר ; שם ; סכום [; מספר הקצאה]. גם טאב / פסיק כמפריד. */
export function parseInvoiceText(text: string, kind: InvoiceKind, defaultYear: number): { invoices: ClientInvoice[]; bad: number[] } {
  const out: ClientInvoice[] = [], bad: number[] = []
  String(text ?? '').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return
    const p = line.split(/\s*[;\t]\s*/).map((s) => s.trim())
    const date = toIsoDate(p[0] ?? null, defaultYear), amount = toNumber(p[3] ?? null)
    if (!date || amount === null || amount === 0) { bad.push(i + 1); return }
    out.push({ id: `${kind}:${p[1] || 'l' + (i + 1)}:${date}:${Math.abs(amount)}`, kind, date, number: p[1] || undefined, party: p[2] || undefined,
      amount: Math.round(Math.abs(amount) * 100) / 100, ...(p.length > 4 ? { allocation: p[4] || null } : {}) })
  })
  return { invoices: dedup(out), bad }
}

function dedup(a: ClientInvoice[]): ClientInvoice[] {
  const seen = new Set<string>()
  return a.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)))
}
