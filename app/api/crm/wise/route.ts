import { NextResponse } from 'next/server'
import { canWrite, crmSettings, effectiveSession, sessionPerms } from '@/lib/crm/auth'
import { pushToWise, wiseStatus } from '@/lib/crm/wise'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

/**
 * WISE (דן 15/12) — הקמת מתעניין ב-WISE מכרטיס ליד / לקוח. המפתח רק בשרת (WISE_API_TOKEN).
 *   GET                                    מצב החיבור (בלי המפתח) — דן
 *   POST { kind: 'lead'|'client', id, again?, auto? }   → מתעניין חדש ב-WISE, דרך תיבת היוצא; פעם אחת לכרטיס
 *     auto (ליד שחתם → לקוח): הלוואה מהירה לא נשלחת, אלא אם settings.wiseQuickSend (דן 28/12) — status: 'skipped'
 */
export async function GET(req: Request) {
  const s = await effectiveSession(req)
  if (!s || s.r !== 'owner') return NextResponse.json({ ok: false, error: 'רק לבעלים' }, { status: 403 })
  return NextResponse.json({ ok: true, ...(await wiseStatus()) })
}

export async function POST(req: Request) {
  const s = await effectiveSession(req); if (!s) return NextResponse.json({ ok: false, error: 'צריך להתחבר' }, { status: 401 })
  const b = (await req.json().catch(() => null)) as { kind?: string; id?: string; again?: boolean; auto?: boolean } | null
  const kind = b?.kind === 'client' ? 'client' : b?.kind === 'lead' ? 'lead' : null, id = String(b?.id ?? '').slice(0, 120)
  if (!kind || !id) return NextResponse.json({ ok: false, error: 'בקשה לא תקינה' }, { status: 400 })
  const settings = await crmSettings(), perms = sessionPerms(s, settings as never)
  if (!canWrite(s, kind === 'lead' ? 'leads' : 'clients', perms)) return NextResponse.json({ ok: false, error: 'אין הרשאה' }, { status: 403 })
  try {
    const r = await pushToWise(kind, id, s.k, new Date(), { again: !!b?.again, auto: !!b?.auto, settings: settings as never })
    return NextResponse.json(r, { status: r.ok || r.status === 'queued' || r.status === 'skipped' ? 200 : 422 })
  } catch (e) { return NextResponse.json({ ok: false, error: (e as Error).message.slice(0, 200) }, { status: 500 }) }
}
