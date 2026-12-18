/**
 * ידני (18/12): מעדכן במסד את v_deal_month לפי db/views/001_base.sql — התקבול הראשון בצירוף אחד במקום
 * תת-שאילתה לכל שורה. בכרטיס ניסים זה רץ לכל זוג תנועה × תיק, והדוח השבועי, ההתראות והיומן עברו 60 שנ׳.
 * create or replace בלבד — אותן עמודות, לא מוחק ולא משנה נתונים. בתוך טרנזקציה: נכשל = כלום לא השתנה.
 * הלוג של GitHub ציבורי — מחזיר זמנים וספירות בלבד.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { sql } from '@/lib/db'
import { runJob } from './run'

export function dealMonthStatement(file: string): string {
  const m = file.match(/^create or replace view v_deal_month as[\s\S]*?^where d\.deleted_at is null;/m)
  if (!m) throw new Error('v_deal_month לא נמצא ב-db/views/001_base.sql')
  return m[0]
}

/** אותה שאילתה כמו בדוח השבועי (שורה לחודש) — עם מגבלה של 20 שנ׳ */
async function nissimCardMs(month: string): Promise<{ ms: number; rows: number } | { error: string; ms: number }> {
  const t = Date.now()
  try {
    const r = await sql.begin(async (tx) => {
      await tx`set local statement_timeout = '20s'`
      return tx<{ m: string }[]>`select month as m, line4_distributable_profit, line7_closing_balance from v_nissim_card where month = ${month}`
    })
    return { ms: Date.now() - t, rows: r.length }
  } catch (e) { return { error: (e as Error).message.slice(0, 120), ms: Date.now() - t } }
}

/** מי מחכה למנעול ומי מחזיק אותו — שמות טבלאות, מצבים וגילאים בלבד (הלוג ציבורי) */
async function lockReport() {
  const waiting = await sql<{ n: number }[]>`select count(*)::int as n from pg_stat_activity where wait_event_type = 'Lock' and datname = current_database()`
  const held = await sql<{ rel: string | null; mode: string; state: string | null; xact_s: number | null; app: string | null }[]>`
    select c.relname as rel, l.mode, a.state, extract(epoch from now() - a.xact_start)::int as xact_s, left(a.application_name, 30) as app
    from pg_locks l join pg_stat_activity a on a.pid = l.pid left join pg_class c on c.oid = l.relation
    where l.granted and l.mode in ('AccessExclusiveLock', 'ExclusiveLock', 'ShareRowExclusiveLock', 'ShareLock')
      and a.pid <> pg_backend_pid() and a.datname = current_database() and l.locktype = 'relation'
    order by xact_s desc nulls last limit 15`
  const old = await sql<{ state: string | null; n: number; max_s: number | null }[]>`
    select state, count(*)::int as n, max(extract(epoch from now() - xact_start))::int as max_s
    from pg_stat_activity where datname = current_database() and xact_start is not null and pid <> pg_backend_pid() group by state`
  return { waiting: waiting[0]?.n ?? 0, held, openXacts: old }
}

export async function viewsApplyJob(_asOf: string) {
  return runJob('views_apply', async () => {
    const stmt = dealMonthStatement(await readFile(join(process.cwd(), 'db', 'views', '001_base.sql'), 'utf8'))
    await sql.begin(async (tx) => { await tx.unsafe(stmt) })
    const card = await nissimCardMs(_asOf.slice(0, 7))
    return { rowsTouched: 0, detail: { applied: 'v_deal_month', nissimCard: card, ...('error' in card ? { locks: await lockReport() } : {}) } }
  })
}
