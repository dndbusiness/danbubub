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

async function nissimCardMs(): Promise<{ ms: number; rows: number } | { error: string }> {
  const t = Date.now()
  try {
    const [r] = await sql.begin(async (tx) => {
      await tx`set local statement_timeout = '120s'`
      return tx<{ n: number }[]>`select count(*)::int as n from v_nissim_card`
    })
    return { ms: Date.now() - t, rows: r?.n ?? 0 }
  } catch (e) { return { error: (e as Error).message.slice(0, 120) } }
}

export async function viewsApplyJob(_asOf: string) {
  return runJob('views_apply', async () => {
    const stmt = dealMonthStatement(await readFile(join(process.cwd(), 'db', 'views', '001_base.sql'), 'utf8'))
    await sql.begin(async (tx) => { await tx.unsafe(stmt) })
    return { rowsTouched: 0, detail: { applied: 'v_deal_month', nissimCard: await nissimCardMs() } }
  })
}
