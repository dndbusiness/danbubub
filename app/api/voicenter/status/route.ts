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
  const st = await crmSettings() as never
  return NextResponse.json({
    ok: true, code: !!process.env.VOICENTER_CODE, webhook: webhookSecrets().length > 0,
    cdr: { last: cdr?.last ?? null, n24: cdr?.n24 ?? 0, n7: cdr?.n7 ?? 0, lastError: err ? { at: err.at, error: err.error } : null },
    popupLast: pop?.last ?? null, calls7: calls?.n ?? 0, reps: repMap(st),
  })
}
