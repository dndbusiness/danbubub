import { NextResponse } from 'next/server'
import { canWrite, crmSettings, effectiveSession, sessionPerms } from '@/lib/crm/auth'
import { pushToWise, wiseStatus } from '@/lib/crm/wise'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

/**
 * WISE (דן 15/12) — הקמת מתעניין ב-WISE מכרטיס ליד / לקוח. המפתח רק בשרת (WISE_API_TOKEN).
 *   GET                                    מצב החיבור (בלי המפתח) — דן
 *   POST { kind: 'lead'|'client', id, again? }   → מתעניין חדש ב-WISE, דרך תיבת היוצא; פעם אחת לכרטיס
 */
export async function GET(req: Request) {
  const s = await effectiveSession(req)
  if (!s || s.r !== 'owner') return NextResponse.json({ ok: false, error: 'רק לבעלים' }, { status: 403 })
  return NextResponse.json({ ok: true, ...(await wiseStatus()) })
}

export async function POST(req: Request) {
  const s = await effectiveSession(req); if (!s) return NextResponse.json({ ok: false, error: 'צריך להתחבר' }, { status: 401 })
  const b = (await req.json().catch(() => null)) as { kind?: string; id?: string; again?: boolean } | null
  const kind = b?.kind === 'client' ? 'client' : b?.kind === 'lead' ? 'lead' : null, id = String(b?.id ?? '').slice(0, 120)
  if (!kind || !id) return NextResponse.json({ ok: false, error: 'בקשה לא תקינה' }, { status: 400 })
  const perms = sessionPerms(s, (await crmSettings()) as never)
  if (!canWrite(s, kind === 'lead' ? 'leads' : 'clients', perms)) return NextResponse.json({ ok: false, error: 'אין הרשאה' }, { status: 403 })
  try {
    const r = await pushToWise(kind, id, s.k, new Date(), { again: !!b?.again })
    return NextResponse.json(r, { status: r.ok || r.status === 'queued' ? 200 : 422 })
  } catch (e) { return NextResponse.json({ ok: false, error: (e as Error).message.slice(0, 200) }, { status: 500 }) }
}
