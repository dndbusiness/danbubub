import { NextResponse } from 'next/server'
import { effectiveSession } from '@/lib/crm/auth'
import { writeDoc } from '@/lib/crm/store'
import { sql } from '@/lib/db'
import { rowsFromBuffer } from '@/lib/import/rows'
import { parseInvoiceList, parseInvoiceText } from '@/lib/import/invoice-list'
import type { ClientInvoice, InvoiceKind } from '@/lib/rules/client-recon'
import { classFits, learnVat, vatFromInvoices, type VatRules } from '@/lib/rules/vat-calc'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * סיכום מע"מ מהחשבוניות (דן 22/12: "שהמערכת תלמד לחשב … פטורות · אפס · מס תשומות ציוד · מס תשומות אחרות"). רק דן (כלי רו"ח).
 * החשבוניות: מכל ההתאמות לבנק של הלקוח (clientRecon) + מה שהועלה כאן (vatBooks/<clientId>.extra). מה שנלמד: vatBooks/<clientId>.rules.
 *   GET   ?client=&year=&freq=monthly|bimonthly — החישוב לכל תקופה + כל חשבונית עם הסיווג והסיבה
 *   POST  multipart: clientId, sales / purchases (Excel / CSV) או salesText / purchasesText — הוספת חשבוניות (בלי כפילויות)
 *   PATCH { clientId, invoiceId, cls, only? } — תיקון סיווג; נלמד לשם הצד (only = רק לחשבונית הזו)
 * SERVER_ONLY — לא נשלח בסנכרון לדפדפנים.
 */
interface VatBook { clientId: string; rules: VatRules; extra: ClientInvoice[]; updatedAt?: string }
const MAX_FILE = 6 * 1024 * 1024
const idOk = (s: unknown): s is string => typeof s === 'string' && /^[^/]{1,200}$/.test(s)
const bad = (message: string, status = 400) => NextResponse.json({ code: status === 404 ? 'not_found' : 'invalid_argument', message }, { status })

async function gate(req: Request) {
  const s = await effectiveSession(req)
  if (!s) return { err: NextResponse.json({ code: 'unauthenticated', message: 'צריך להיכנס' }, { status: 401 }) }
  if (s.r !== 'owner') return { err: NextResponse.json({ code: 'permission_denied', message: 'כלי רו״ח — רק דן' }, { status: 403 }) }
  return { s }
}
async function book(clientId: string): Promise<VatBook> {
  const [r] = await sql<{ data: VatBook }[]>`select data from crm_docs where coll = 'vatBooks' and doc_id = ${clientId} and deleted_at is null`
  return { clientId, rules: r?.data?.rules ?? {}, extra: r?.data?.extra ?? [] }
}
async function allInvoices(clientId: string, b: VatBook): Promise<{ invoices: ClientInvoice[]; recons: number }> {
  const rows = await sql<{ inv: ClientInvoice[] | null }[]>`select data->'invoices' as inv from crm_docs where coll = 'clientRecon' and deleted_at is null and data->>'clientId' = ${clientId} order by seq desc limit 50`
  const seen = new Set<string>(), out: ClientInvoice[] = []
  for (const i of [...b.extra, ...rows.flatMap((r) => r.inv ?? [])]) if (i && !seen.has(i.id)) { seen.add(i.id); out.push(i) }
  return { invoices: out, recons: rows.length }
}

export async function GET(req: Request) {
  const g = await gate(req); if (g.err) return g.err
  const u = new URL(req.url), client = u.searchParams.get('client'), year = Number(u.searchParams.get('year')), freq = u.searchParams.get('freq') === 'monthly' ? 'monthly' : 'bimonthly'
  if (!idOk(client) || !(year >= 2000 && year <= 2100)) return bad('בקשה לא תקינה')
  const b = await book(client), { invoices, recons } = await allInvoices(client, b)
  const r = vatFromInvoices(invoices, b.rules, year, freq)
  return NextResponse.json({ ...r, lines: r.lines.slice(0, 3000), sources: { recons, uploaded: b.extra.length, total: invoices.length }, learnedRules: Object.keys(b.rules.parties ?? {}).length + Object.keys(b.rules.invoices ?? {}).length })
}

async function fromForm(form: FormData, kind: InvoiceKind, year: number): Promise<{ invoices: ClientInvoice[]; note?: string } | { error: string }> {
  const f = form.get(kind === 'sale' ? 'sales' : 'purchases'), t = String(form.get(kind === 'sale' ? 'salesText' : 'purchasesText') ?? '')
  const label = kind === 'sale' ? 'חשבוניות המכירה' : 'חשבוניות הספקים', out: ClientInvoice[] = []
  let note = ''
  if (f instanceof File && f.size) {
    if (f.size > MAX_FILE) return { error: `${label}: הקובץ גדול מדי` }
    let rows
    try { rows = rowsFromBuffer(Buffer.from(await f.arrayBuffer())).rows } catch { return { error: `${label}: הקובץ לא נקרא (Excel או CSV)` } }
    const p = parseInvoiceList(rows, kind, year)
    if ('error' in p) return { error: `${label}: ${p.error}` }
    out.push(...p.invoices); if (p.skipped) note += `${label}: ${p.skipped} שורות דולגו. `
  }
  if (t.trim()) { const p = parseInvoiceText(t, kind, year); out.push(...p.invoices); if (p.bad.length) note += `${label}: שורות ${p.bad.join(', ')} לא נקראו. ` }
  return { invoices: out, note: note || undefined }
}

export async function POST(req: Request) {
  const g = await gate(req); if (g.err) return g.err
  const form = await req.formData().catch(() => null)
  if (!form) return bad('בקשה לא תקינה')
  const clientId = form.get('clientId'), year = Number(form.get('year')) || new Date().getUTCFullYear()
  if (!idOk(clientId)) return bad('חסר כרטיס לקוח')
  const add: ClientInvoice[] = [], notes: string[] = []
  for (const k of ['sale', 'purchase'] as const) { const r = await fromForm(form, k, year); if ('error' in r) return bad(r.error, 422); add.push(...r.invoices); if (r.note) notes.push(r.note) }
  if (!add.length) return bad('לא נבחר קובץ חשבוניות')
  const b = await book(clientId), have = new Set(b.extra.map((i) => i.id)), fresh = add.filter((i) => !have.has(i.id))
  await writeDoc('vatBooks/' + clientId, 'set', { clientId, rules: b.rules, extra: [...b.extra, ...fresh].slice(-8000), updatedAt: new Date().toISOString() }, { by: g.s!.k, via: 'vat-calc' })
  return NextResponse.json({ added: fresh.length, dup: add.length - fresh.length, notes })
}

export async function PATCH(req: Request) {
  const g = await gate(req); if (g.err) return g.err
  const x = await req.json().catch(() => null) as { clientId?: string; invoiceId?: string; cls?: string; only?: boolean } | null
  if (!x || !idOk(x.clientId) || typeof x.invoiceId !== 'string' || typeof x.cls !== 'string') return bad('בקשה לא תקינה')
  const b = await book(x.clientId), { invoices } = await allInvoices(x.clientId, b), inv = invoices.find((i) => i.id === x.invoiceId)
  if (!inv) return bad('החשבונית לא נמצאה', 404)
  if (!classFits(inv.kind, x.cls)) return bad('סיווג לא מתאים לסוג החשבונית')
  const rules = learnVat(b.rules, inv, x.cls, new Date().toISOString(), g.s!.l || g.s!.k, !!x.only)
  await writeDoc('vatBooks/' + x.clientId, 'set', { clientId: x.clientId, rules, extra: b.extra, updatedAt: new Date().toISOString() }, { by: g.s!.k, via: 'vat-calc' })
  return NextResponse.json({ ok: true })
}
