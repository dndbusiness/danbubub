import { NextResponse } from 'next/server'
import { sql } from '@/lib/db'

export const dynamic = 'force-dynamic'

/**
 * בריאות המערכת — לניטור חיצוני ול-preflight.
 * מחזיר 200 כשה-DB עונה והסכימה במקום; 503 אחרת. לא חושף נתונים עסקיים.
 */
export async function GET(req: Request) {
  const started = Date.now()
  /* ?sizes=1 (דן 15/12, "טוען…" בנייד): כמה שוקל ה-CRM שהדף מוריד בטעינה — רק כמויות וגדלים לפי סוג, בלי תוכן */
  if (new URL(req.url).searchParams.get('sizes') === '1') {
    try {
      const rows = await sql<{ coll: string; n: number; kb: number; max_kb: number }[]>`
        select coll, count(*)::int as n, (sum(octet_length(data::text)) / 1024)::int as kb, (max(octet_length(data::text)) / 1024)::int as max_kb
        from crm_docs where deleted_at is null group by coll order by 3 desc limit 25`
      /* דן 17/12 ("נמחק מידע"): מצב השכפול ומספר הכתיבות / המחיקות לפי יום — רק ספירות, בלי תוכן */
      const [[mode], days] = await Promise.all([
        sql<{ mode: unknown; mirror_at: string | null }[]>`select (select value from settings where key = 'crm_mode') as mode, (select value->>'at' from settings where key = 'crm_mirror_last') as mirror_at`,
        sql<{ day: string; app: number; mirror: number; removed: number; soft: number }[]>`
          select to_char(changed_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD') as day,
                 count(*) filter (where new_value->>'source' is distinct from 'mirror')::int as app,
                 count(*) filter (where new_value->>'source' = 'mirror')::int as mirror,
                 count(*) filter (where old_value->>'deleted_at' is null and new_value->>'deleted_at' is not null)::int as removed,
                 count(*) filter (where coalesce(old_value->'data'->>'deletedAt', '') = '' and coalesce(new_value->'data'->>'deletedAt', '') <> '')::int as soft
          from audit_log where table_name = 'crm_docs' and changed_at > now() - interval '14 days' group by 1 order by 1 desc`,
      ])
      return NextResponse.json({ totalMb: Math.round(rows.reduce((a, r) => a + r.kb, 0) / 102.4) / 10, colls: rows, mode: mode?.mode === 'live' ? 'live' : 'mirror', mirrorAt: mode?.mirror_at ?? null, writes14: days, latencyMs: Date.now() - started })
    } catch (e) { console.error('health sizes:', (e as Error).message); return NextResponse.json({ error: 'שגיאה במסד' }, { status: 503 }) }
  }
  try {
    const [[db], [schema], [jobs], [outbox]] = await Promise.all([
      sql<{ now: string }[]>`select now()::text as now`,
      sql<{ tables: number; views: number }[]>`
        select (select count(*)::int from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE') as tables,
               (select count(*)::int from information_schema.views where table_schema = 'public') as views`,
      sql<{ name: string; last: string | null; failed: number }[]>`
        select job_name as name, max(started_at)::text as last, count(*) filter (where status = 'failed')::int as failed
        from scheduled_jobs_log where started_at > now() - interval '48 hours' group by job_name`,
      sql<{ pending: number; failed: number }[]>`
        select count(*) filter (where status = 'pending')::int as pending, count(*) filter (where status = 'failed')::int as failed
        from outbox where deleted_at is null`,
    ])
    const ok = (schema?.tables ?? 0) >= 40 && (schema?.views ?? 0) >= 20
    return NextResponse.json({
      status: ok ? 'ok' : 'degraded',
      db: { connected: true, now: db?.now, tables: schema?.tables, views: schema?.views },
      jobs48h: jobs, outbox, latencyMs: Date.now() - started,
    }, { status: ok ? 200 : 503 })
  } catch (e) {
    // בלי טקסט השגיאה הגולמי — הנתיב פתוח לכל העולם; הפרטים ביומן השרת
    console.error('health:', (e as Error).message)
    const msg = (e as Error).message
    const error = /does not exist/.test(msg) ? 'הסכימה לא הוקמה' : /connect|ECONN|timeout|password/i.test(msg) ? 'אין חיבור למסד' : 'שגיאה במסד'
    return NextResponse.json({ status: 'down', error, latencyMs: Date.now() - started }, { status: 503 })
  }
}
