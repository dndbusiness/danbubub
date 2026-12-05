import { NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { effectiveSession } from '@/lib/crm/auth'
import { createConn, ingestLead, listConns, reclassifyApiLeads, renameConn, revokeConn, type ConnRec } from '@/lib/crm/lead-api'

export const dynamic = 'force-dynamic'

/**
 * ניהול חיבורי הלידים (הגדרות ← "חיבור לידים (API)") — בעלים בלבד.
 *   GET                                   החיבורים (בלי המפתחות)
 *   POST { action: 'create', name, division, campaign, resp, ctype }   → { key } — המפתח מוצג פעם אחת בלבד
 *   POST { action: 'revoke', id }         המפתח מפסיק לעבוד מיד
 *   POST { action: 'test', id, lead }     בדיקה יבשה: איך הליד יישמר דרך החיבור — בלי לשמור
 *   POST { action: 'rename', id, name }   שם המקור — גם על הלידים שכבר נכנסו מהחיבור
 *   POST { action: 'reclassify' }          הלידים שכבר נכנסו מה-API → נכס + סיווגים (lib/crm/lead-api.ts)
 */
async function owner(req: Request) { const s = await effectiveSession(req); return s && s.r === 'owner' ? s : null }

export async function GET(req: Request) {
  if (!(await owner(req))) return NextResponse.json({ ok: false, error: 'רק לבעלים' }, { status: 403 })
  return NextResponse.json({ ok: true, conns: await listConns(), legacy: !!process.env.LEADS_API_KEY })
}

export async function POST(req: Request) {
  const s = await owner(req); if (!s) return NextResponse.json({ ok: false, error: 'רק לבעלים' }, { status: 403 })
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!b) return NextResponse.json({ ok: false, error: 'בקשה לא תקינה' }, { status: 400 })
  if (b.action === 'create') {
    const r = await createConn({ name: String(b.name ?? ''), division: b.division as string, campaign: b.campaign as string, resp: b.resp as string, ctype: b.ctype as string }, s.k)
    return 'error' in r ? NextResponse.json({ ok: false, error: r.error }, { status: 400 }) : NextResponse.json({ ok: true, ...r })
  }
  if (b.action === 'rename') { const r = await renameConn(String(b.id ?? ''), String(b.name ?? '')); return NextResponse.json(r, { status: r.ok ? 200 : 400 }) }
  if (b.action === 'revoke') return NextResponse.json({ ok: await revokeConn(String(b.id ?? '')) })
  if (b.action === 'test') {
    const [r] = await sql<{ data: ConnRec }[]>`select data from crm_docs where coll = 'leadApis' and doc_id = ${String(b.id ?? '')} and deleted_at is null`
    if (!r || !r.data.active) return NextResponse.json({ ok: false, error: 'החיבור לא נמצא' }, { status: 404 })
    const x = await ingestLead((b.lead as Record<string, unknown>) ?? {}, r.data, new Date(), true)
    return NextResponse.json(x.ok ? x : { ok: false, error: x.message })
  }
  /* דן 2/12: הלידים שכבר נכנסו — לנכס, עם הסיווגים */
  if (b.action === 'reclassify') return NextResponse.json({ ok: true, ...(await reclassifyApiLeads()) })
  return NextResponse.json({ ok: false, error: 'פעולה לא מוכרת' }, { status: 400 })
}
