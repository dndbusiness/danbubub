import { NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { crmSettings, effectiveSession, sessionPerms } from '@/lib/crm/auth'
import { writeDoc } from '@/lib/crm/store'
import { sql } from '@/lib/db'
import { parseBankStatement } from '@/lib/import/bank'
import { rowsFromBuffer } from '@/lib/import/rows'
import { parseInvoiceList, parseInvoiceText } from '@/lib/import/invoice-list'
import { missingRequestText, reconcile, type ClientInvoice, type InvoiceKind, type ReconBankRow, type ReconDecisions } from '@/lib/rules/client-recon'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * התאמה לבנק ללקוח (דן 22/12). רק השרת קורא וכותב clientRecon (SERVER_ONLY — דפי בנק של לקוחות לא נשלחים בסנכרון לכולם).
 *   GET  ?client=<id>            — ההתאמות של הלקוח (סיכום) · ?id=<reconId> — התאמה מלאה
 *   POST multipart               — clientId, bank (קובץ), sales / purchases (קובץ) או salesText / purchasesText; reconId = הוספת חשבוניות להתאמה קיימת
 *   PATCH { id, ref, action: exempt | unexempt | link | unlink, reason?, invoiceId? } — הסימון הידני גובר על ההצעה
 */
interface ReconDoc { clientId: string; createdAt: string; by: string; bank: { formatLabel: string; from: string; to: string; opening: number | null; closing: number | null; balanceMatches: boolean | null; warnings: string[]; rows: ReconBankRow[] }; invoices: ClientInvoice[]; decisions: ReconDecisions; updatedAt?: string }
const MAX_FILE = 6 * 1024 * 1024
const idOk = (s: unknown) => typeof s === 'string' && /^[^/]{1,200}$/.test(s)

async function gate(req: Request) {
  const s = await effectiveSession(req)
  if (!s) return { err: NextResponse.json({ code: 'unauthenticated', message: 'צריך להיכנס' }, { status: 401 }) }
  if (s.r !== 'owner') return { err: NextResponse.json({ code: 'permission_denied', message: 'כלי רו״ח — רק דן' }, { status: 403 }) } /* דן 22/12: "כניסה — רק אני" */
  const st = await crmSettings() as Parameters<typeof sessionPerms>[1]
  if (!sessionPerms(s, st).includes('clients')) return { err: NextResponse.json({ code: 'permission_denied', message: 'אין הרשאה לכרטיסי לקוח' }, { status: 403 }) }
  return { s }
}
async function load(id: string): Promise<ReconDoc | null> {
  const [r] = await sql<{ data: ReconDoc }[]>`select data from crm_docs where coll = 'clientRecon' and doc_id = ${id} and deleted_at is null`
  return r?.data ?? null
}
function view(id: string, d: ReconDoc, firstName = '') {
  const res = reconcile(d.bank.rows, d.invoices, d.decisions)
  return { id, clientId: d.clientId, createdAt: d.createdAt, by: d.by, bank: { ...d.bank, rows: undefined, count: d.bank.rows.length }, invoices: d.invoices, decisions: d.decisions, result: res, requestText: missingRequestText(res, firstName) }
}

export async function GET(req: Request) {
  const g = await gate(req); if (g.err) return g.err
  const u = new URL(req.url), id = u.searchParams.get('id'), client = u.searchParams.get('client')
  if (id) {
    if (!idOk(id)) return NextResponse.json({ code: 'invalid_argument', message: 'בקשה לא תקינה' }, { status: 400 })
    const d = await load(id); if (!d) return NextResponse.json({ code: 'not_found', message: 'ההתאמה לא נמצאה' }, { status: 404 })
    return NextResponse.json(view(id, d, u.searchParams.get('first') ?? ''))
  }
  if (!idOk(client)) return NextResponse.json({ code: 'invalid_argument', message: 'בקשה לא תקינה' }, { status: 400 })
  const rows = await sql<{ doc_id: string; data: ReconDoc }[]>`select doc_id, data from crm_docs where coll = 'clientRecon' and deleted_at is null and data->>'clientId' = ${client} order by seq desc limit 12`
  return NextResponse.json({ recons: rows.map((r) => { const v = view(r.doc_id, r.data); return { id: v.id, createdAt: v.createdAt, from: r.data.bank.from, to: r.data.bank.to, sum: v.result.sum } }) })
}

async function invoicesFrom(form: FormData, kind: InvoiceKind, year: number): Promise<{ invoices: ClientInvoice[]; note?: string } | { error: string }> {
  const f = form.get(kind === 'sale' ? 'sales' : 'purchases'), t = String(form.get(kind === 'sale' ? 'salesText' : 'purchasesText') ?? '')
  const label = kind === 'sale' ? 'חשבוניות המכירה' : 'חשבוניות הספקים'
  const out: ClientInvoice[] = []
  let note = ''
  if (f instanceof File && f.size) {
    if (f.size > MAX_FILE) return { error: `${label}: הקובץ גדול מדי` }
    let rows
    try { rows = rowsFromBuffer(Buffer.from(await f.arrayBuffer())).rows } catch { return { error: `${label}: הקובץ לא נקרא (Excel או CSV)` } }
    const p = parseInvoiceList(rows, kind, year)
    if ('error' in p) return { error: `${label}: ${p.error}` }
    out.push(...p.invoices); if (p.skipped) note += `${label}: ${p.skipped} שורות דולגו. `
  }
  if (t.trim()) { const p = parseInvoiceText(t, kind, year); out.push(...p.invoices); if (p.bad.length) note += `${label}: שורות ${p.bad.join(', ')} לא נקראו (תאריך ; מספר ; שם ; סכום). ` }
  return { invoices: out, note: note || undefined }
}

export async function POST(req: Request) {
  const g = await gate(req); if (g.err) return g.err
  const form = await req.formData().catch(() => null)
  if (!form) return NextResponse.json({ code: 'invalid_argument', message: 'בקשה לא תקינה' }, { status: 400 })
  const clientId = form.get('clientId'), reconId = form.get('reconId'), year = new Date().getUTCFullYear()
  if (!idOk(clientId)) return NextResponse.json({ code: 'invalid_argument', message: 'חסר כרטיס לקוח' }, { status: 400 })
  const notes: string[] = [], invoices: ClientInvoice[] = []
  for (const k of ['sale', 'purchase'] as const) { const r = await invoicesFrom(form, k, year); if ('error' in r) return NextResponse.json({ code: 'invalid_argument', message: r.error }, { status: 422 }); invoices.push(...r.invoices); if (r.note) notes.push(r.note) }
  const now = new Date().toISOString(), by = g.s!.l || g.s!.k
  if (idOk(reconId)) { /* הוספת חשבוניות להתאמה קיימת — לפי מזהה, בלי כפילויות */
    const d = await load(reconId as string)
    if (!d || d.clientId !== clientId) return NextResponse.json({ code: 'not_found', message: 'ההתאמה לא נמצאה' }, { status: 404 })
    const have = new Set(d.invoices.map((i) => i.id)), add = invoices.filter((i) => !have.has(i.id))
    const next = { ...d, invoices: [...d.invoices, ...add].slice(0, 5000), updatedAt: now }
    await writeDoc('clientRecon/' + reconId, 'set', next, { by: g.s!.k, via: 'client-recon' })
    return NextResponse.json({ ...view(reconId as string, next), added: add.length, notes })
  }
  const f = form.get('bank')
  if (!(f instanceof File) || !f.size) return NextResponse.json({ code: 'invalid_argument', message: 'חסר דף בנק (Excel או CSV מהבנק)' }, { status: 400 })
  if (f.size > MAX_FILE) return NextResponse.json({ code: 'invalid_argument', message: 'דף הבנק גדול מדי' }, { status: 413 })
  if (/\.pdf$/i.test(f.name)) return NextResponse.json({ code: 'invalid_argument', message: 'דף בנק ב-PDF עוד לא נקרא — צריך ייצוא Excel או CSV מאתר הבנק' }, { status: 422 })
  let rows
  try { rows = rowsFromBuffer(Buffer.from(await f.arrayBuffer())).rows } catch { return NextResponse.json({ code: 'invalid_argument', message: 'דף הבנק לא נקרא (Excel או CSV)' }, { status: 422 }) }
  const b = parseBankStatement(rows, { defaultYear: year })
  if ('error' in b) return NextResponse.json({ code: 'invalid_argument', message: b.error }, { status: 422 })
  if (b.rows.length > 3000) return NextResponse.json({ code: 'invalid_argument', message: 'יותר מ-3,000 שורות — לפצל לתקופות' }, { status: 422 })
  const doc: ReconDoc = {
    clientId: clientId as string, createdAt: now, by,
    bank: { formatLabel: b.formatLabel, from: b.dateFrom, to: b.dateTo, opening: b.openingBalance, closing: b.closingBalance, balanceMatches: b.balanceMatches, warnings: b.warnings.slice(0, 20),
      rows: b.rows.map((r) => ({ ref: r.sourceRef, date: r.date, description: r.description, amount: r.amount })) },
    invoices: invoices.slice(0, 5000), decisions: {},
  }
  const id = 'rc-' + randomUUID().slice(0, 10)
  await writeDoc('clientRecon/' + id, 'set', doc, { by: g.s!.k, via: 'client-recon' })
  return NextResponse.json({ ...view(id, doc), notes })
}

export async function PATCH(req: Request) {
  const g = await gate(req); if (g.err) return g.err
  const b = await req.json().catch(() => null) as { id?: string; ref?: string; action?: string; reason?: string; invoiceId?: string } | null
  if (!b || !idOk(b.id) || typeof b.ref !== 'string') return NextResponse.json({ code: 'invalid_argument', message: 'בקשה לא תקינה' }, { status: 400 })
  const d = await load(b.id!); if (!d) return NextResponse.json({ code: 'not_found', message: 'ההתאמה לא נמצאה' }, { status: 404 })
  if (!d.bank.rows.some((r) => r.ref === b.ref)) return NextResponse.json({ code: 'not_found', message: 'השורה לא נמצאה' }, { status: 404 })
  const dec: ReconDecisions = { exempt: { ...d.decisions.exempt }, links: { ...d.decisions.links }, unexempt: { ...d.decisions.unexempt } }
  const ref = b.ref
  delete dec.exempt![ref]; delete dec.links![ref]; delete dec.unexempt![ref]
  if (b.action === 'exempt') dec.exempt![ref] = String(b.reason ?? '').trim().slice(0, 80) || 'סומן: לא צריך חשבונית'
  else if (b.action === 'unexempt') dec.unexempt![ref] = true
  else if (b.action === 'link') {
    if (!d.invoices.some((i) => i.id === b.invoiceId)) return NextResponse.json({ code: 'not_found', message: 'החשבונית לא נמצאה' }, { status: 404 })
    for (const [k, v] of Object.entries(dec.links!)) if (v === b.invoiceId) delete dec.links![k] /* חשבונית אחת לשורה אחת */
    dec.links![ref] = b.invoiceId!
  } else if (b.action !== 'unlink') return NextResponse.json({ code: 'invalid_argument', message: 'פעולה לא מוכרת' }, { status: 400 })
  const next = { ...d, decisions: dec, updatedAt: new Date().toISOString() }
  await writeDoc('clientRecon/' + b.id, 'set', next, { by: g.s!.k, via: 'client-recon' })
  return NextResponse.json(view(b.id!, next))
}
