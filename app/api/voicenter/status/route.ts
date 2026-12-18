import { NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { crmSettings, effectiveSession } from '@/lib/crm/auth'
import { repMap } from '@/lib/rules/voicenter'
import { webhookSecrets } from '@/lib/crm/voicenter-http'

export const dynamic = 'force-dynamic'

/**
 * מצב החיבור לוויאסנטר (דן 2/12: "המערכת עוד לא מתממשקת לוויאסנטר — לא יודע למה, צריך בדיקה"). בעלים בלבד.
 * מה מוגדר בשרת (בלי הערכים), מתי הגיעה השיחה האחרונה מהמרכזייה (CDR), כמה ב-24 שעות, השגיאה האחרונה, ואילו שלוחות משויכות.
 */
export async function GET(req: Request) {
  const s = await effectiveSession(req)
  if (!s || s.r !== 'owner') return NextResponse.json({ ok: false, error: 'רק לבעלים' }, { status: 403 })
  const [cdr] = await sql<{ last: string | null; n24: number; n7: number }[]>`select max(data->>'receivedAt') as last,
      count(*) filter (where (data->>'receivedAt')::timestamptz > now() - interval '24 hours')::int as n24,
      count(*) filter (where (data->>'receivedAt')::timestamptz > now() - interval '7 days')::int as n7
    from crm_docs where coll = 'vcEvents' and deleted_at is null and data->>'kind' = 'cdr'`.catch(() => [{ last: null, n24: 0, n7: 0 }])
  const [pop] = await sql<{ last: string | null }[]>`select max(data->>'receivedAt') as last from crm_docs where coll = 'vcEvents' and deleted_at is null and data->>'kind' = 'popup'`.catch(() => [{ last: null }])
  const [err] = await sql<{ at: string; error: string }[]>`select data->>'receivedAt' as at, coalesce(data->>'error', '') as error from crm_docs
    where coll = 'vcEvents' and deleted_at is null and data->>'kind' = 'cdr' and (data->>'processed')::boolean is false order by data->>'receivedAt' desc limit 1`.catch(() => [])
  const [calls] = await sql<{ n: number }[]>`select count(*)::int as n from crm_docs where coll = 'calls' and deleted_at is null and updated_at > now() - interval '7 days'`.catch(() => [{ n: 0 }])
  /* דן 5/12: "אני לא רואה הקלטות שיחה בכרטיסי הלקוח" — כמה מהשיחות בשבוע הגיעו עם הקלטה / סיכום AI, כמה שויכו לליד או ללקוח,
     ואילו שדות הגיעו ב-CDR האחרון (שמות בלבד, בלי ערכים) — כדי לראות אם ההקלטה בכלל נשלחת ובאיזה שם */
  const [mix] = await sql<{ n: number; rec: number; ai: number; linked: number }[]>`select count(*)::int as n,
      count(*) filter (where coalesce(data->>'record', '') <> '')::int as rec,
      count(*) filter (where coalesce(data->>'aiSummary', '') <> '' or coalesce(data->>'aiTitle', '') <> '')::int as ai,
      count(*) filter (where coalesce(data->>'leadId', '') <> '' or coalesce(data->>'clientId', '') <> '')::int as linked
    from crm_docs where coll = 'calls' and deleted_at is null and updated_at > now() - interval '7 days' and coalesce((data->>'hidden')::boolean, false) is false`.catch(() => [{ n: 0, rec: 0, ai: 0, linked: 0 }])
  const [lastEv] = await sql<{ payload: unknown }[]>`select data->'payload' as payload from crm_docs where coll = 'vcEvents' and deleted_at is null and data->>'kind' = 'cdr'
    order by data->>'receivedAt' desc limit 1`.catch(() => [])
  const keysOf = (o: unknown, pre = ''): string[] => !o || typeof o !== 'object' || Array.isArray(o) ? [] : Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => v && typeof v === 'object' && !Array.isArray(v) && !pre ? [pre + k, ...keysOf(v, k + '.')] : [pre + k])
  const st = await crmSettings() as never
  return NextResponse.json({
    ok: true, code: !!process.env.VOICENTER_CODE, userCodes: Object.keys(process.env).filter((k) => /^VOICENTER_CODE_[A-Z0-9_]+$/.test(k) && process.env[k]).map((k) => k.slice(15).toLowerCase()), webhook: webhookSecrets().length > 0,
    cdr: { last: cdr?.last ?? null, n24: cdr?.n24 ?? 0, n7: cdr?.n7 ?? 0, lastError: err ? { at: err.at, error: err.error } : null },
    popupLast: pop?.last ?? null, calls7: calls?.n ?? 0, reps: repMap(st),
    mix7: mix ?? { n: 0, rec: 0, ai: 0, linked: 0 }, lastKeys: keysOf(lastEv?.payload).slice(0, 80),
  })
}
