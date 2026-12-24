import { NextResponse } from 'next/server'
import { crmSettings, effectiveSession } from '@/lib/crm/auth'
import { handleCdr, logEvent, markEvent } from '@/lib/crm/voicenter'
import { parseCallsExport, repByName } from '@/lib/rules/voicenter-export'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

type Doc = Record<string, unknown>
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()

/**
 * ייבוא קובץ השיחות מהפורטל של וויאסנטר (דן 24/12). רק דן. body: { text } (תוכן ה-CSV), עד 5,000 שורות.
 * כל שורה → אותו עיבוד כמו CDR (handleCdr): נרשמת בכרטיס הליד / הלקוח לפי הטלפון, לנציג לפי השם בקובץ.
 * ייבוא חוזר של אותו קובץ = 0 חדשות (המזהה מההקלטה / מספר הקו). לא יוצא שום דבר החוצה.
 */
export async function POST(req: Request) {
  const s = await effectiveSession(req)
  if (!s || s.r !== 'owner') return NextResponse.json({ code: 'permission_denied', message: 'רק דן' }, { status: 403 })
  const b = await req.json().catch(() => null) as { text?: unknown } | null
  const text = typeof b?.text === 'string' ? b.text : ''
  if (!text || text.length > 3_000_000) return NextResponse.json({ code: 'invalid_argument', message: 'צריך את קובץ השיחות (CSV) מהפורטל' }, { status: 400 })
  const P = parseCallsExport(text)
  if (P.error) return NextResponse.json({ code: 'invalid_argument', message: P.error }, { status: 422 })
  if (P.calls.length > 5000) return NextResponse.json({ code: 'invalid_argument', message: 'עד 5,000 שיחות בקובץ — לחלק לפי תאריכים' }, { status: 422 })
  const st = (await crmSettings()) as Doc, users = ((st.users as Doc[] | undefined) ?? []).filter((u) => !u.deletedAt)
  const cand = [{ key: 'dan', names: ['דן', 'dan'] }, ...users.map((u) => ({ key: String(u.resp || norm(u.username)), names: [String(u.label ?? ''), String(u.username ?? '')] }))]
  const repCache = new Map<string, string | null>(), now = new Date()
  const out = { rows: P.calls.length, imported: 0, duplicate: 0, lead: 0, client: 0, noNumber: 0, bad: 0, errors: 0, reps: {} as Record<string, number>, unknownReps: [] as string[] }
  for (const c of P.calls) {
    if (c.bad) { out.bad++; continue }
    if (!c.customer) out.noNumber++
    if (!repCache.has(c.rep)) repCache.set(c.rep, c.rep ? repByName(c.rep, cand) : null)
    const by = repCache.get(c.rep) ?? null
    const ev = await logEvent('cdr-export', c.body, now)
    const r = await handleCdr(c.body, now, { by, extra: { source: 'export', ...(c.body.recordRef ? { recordRef: c.body.recordRef } : {}) } })
    await markEvent(ev, r.ok, r.ok ? { result: r } : { error: r.error })
    if (!r.ok) { out.errors++; continue }
    if (r.existed) out.duplicate++; else out.imported++
    if (r.lead) out.lead++
    if (r.client) out.client++
    if (by) out.reps[by] = (out.reps[by] ?? 0) + 1
    else if (c.rep && !out.unknownReps.includes(c.rep)) out.unknownReps.push(c.rep)
  }
  return NextResponse.json({ ok: true, ...out })
}
