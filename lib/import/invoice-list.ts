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
  /* לסיכום המע"מ (lib/rules/vat-calc.ts) — כשיש */
  net: ['סהכ לפני מעמ', 'סכום לפני מעמ', 'לפני מעמ', 'סכום ללא מעמ', 'ללא מעמ', 'net'],
  vat: ['סכום מעמ', 'סהכ מעמ', 'מעמ', 'vat'],
  desc: ['תיאור', 'פרטים', 'פירוט', 'description'],
  type: ['סוג מסמך', 'סוג', 'type'],
}
const find = (h: string[], keys: string[], skip: number[] = [], not?: RegExp) => {
  const ok = (x: string, i: number) => !skip.includes(i) && !(not && not.test(x))
  for (const k of keys) { const i = h.findIndex((x, j) => x === norm(k) && ok(x, j)); if (i >= 0) return i }
  for (const k of keys) { const i = h.findIndex((x, j) => x.includes(norm(k)) && ok(x, j)); if (i >= 0) return i }
  return -1
}

export function parseInvoiceList(rows: Cell[][], kind: InvoiceKind, defaultYear: number): { invoices: ClientInvoice[]; skipped: number } | { error: string } {
  let hi = -1, ix = { date: -1, number: -1, party: -1, amount: -1, allocation: -1, net: -1, vat: -1, desc: -1, type: -1 }
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const h = (rows[i] ?? []).map((c) => norm(c).toLowerCase())
    const date = find(h, COLS.date), net = find(h, COLS.net), amount = find(h, COLS.amount, [net], /לפני|ללא/)
    const vat = find(h, COLS.vat, [net, amount], /כולל|לפני|ללא|מספר|עוסק/), type = find(h, COLS.type, [], /מעמ/)
    const t = { date, number: find(h, COLS.number, [type]), party: find(h, COLS.party), amount, allocation: find(h, COLS.allocation), net, vat, desc: find(h, COLS.desc), type }
    if (t.date >= 0 && (t.amount >= 0 || t.net >= 0)) { hi = i; ix = t; break }
  }
  if (hi < 0) return { error: 'לא נמצאו בקובץ עמודות "תאריך" ו"סכום" — אפשר להדביק במקום: תאריך ; מספר ; שם ; סכום' }
  const out: ClientInvoice[] = []
  let skipped = 0
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i] ?? []
    const date = toIsoDate(r[ix.date], defaultYear)
    const net = ix.net >= 0 ? toNumber(r[ix.net] ?? null) : null, vat = ix.vat >= 0 ? toNumber(r[ix.vat] ?? null) : null
    const amount = ix.amount >= 0 ? toNumber(r[ix.amount] ?? null) : net !== null ? net + (vat ?? 0) : null
    if (!date || amount === null || amount === 0) { if (r.some((c) => c !== null && c !== undefined && c !== '')) skipped++; continue }
    if (/^סה.?כ|total/i.test(norm(r[0]))) { skipped++; continue }
    const number = ix.number >= 0 ? norm(r[ix.number]) || undefined : undefined
    const desc = ix.desc >= 0 ? norm(r[ix.desc]).slice(0, 120) || undefined : undefined
    const credit = amount < 0 || (ix.type >= 0 && /זיכוי|credit/i.test(norm(r[ix.type])))
    const c2 = (x: number) => Math.round(Math.abs(x) * 100) / 100
    out.push({ id: `${kind}:${number ?? 'r' + (i + 1)}:${date}:${Math.abs(amount)}`, kind, date, number, party: ix.party >= 0 ? norm(r[ix.party]) || undefined : undefined,
      amount: c2(amount), ...(ix.allocation >= 0 ? { allocation: norm(r[ix.allocation]) || null } : {}),
      ...(net !== null ? { net: c2(net) } : {}), ...(vat !== null ? { vat: c2(vat) } : {}), ...(desc ? { desc } : {}), ...(credit ? { credit: true as const } : {}) })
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
