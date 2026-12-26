import type { TransactionSql } from 'postgres'
import { sql } from '@/lib/db'

/**
 * 26/12: alerts_eval ו-calendar_sync נפלו כל בוקר מאז 19/12 (504, "Task timed out after 300 seconds").
 * אותה תקלה כמו בדוח השבועי (#193/#194): ב-lib/db.ts יש max: 5, וה-pooler נתקע כשיותר מ-4 שאילתות רצות יחד.
 * כאן השאילתות רצות אחת אחרי השנייה; התוצאה זהה, רק סדר הריצה משתנה.
 * ביומן: זמן לכל שאילתה (ms בלבד — בלי נתונים; היומנים של GitHub Actions ציבוריים).
 */
export async function serial<T extends unknown[]>(job: string | null, steps: { [K in keyof T]: () => PromiseLike<T[K]> }): Promise<T> {
  const out: unknown[] = [], ms: number[] = [], t0 = Date.now()
  for (const step of steps as unknown as Array<() => PromiseLike<unknown>>) { const t = Date.now(); out.push(await step()); ms.push(Date.now() - t) }
  if (job) console.info(JSON.stringify({ job, step: 'queries', ms, total: Date.now() - t0 }))
  return out as T
}

/** v_nissim_card לבד, בטרנזקציה עם מגבלה של 20 שנ׳ (כמו #193). לא חזר — ממשיכים בלי החלק של ניסים, ורושמים ביומן. */
export async function guarded<R>(job: string, step: string, q: (tx: TransactionSql) => PromiseLike<R[]>): Promise<R[]> {
  const t = Date.now()
  try {
    const rows = (await sql.begin(async (tx) => { await tx`set local statement_timeout = '20s'`; return q(tx) })) as unknown as R[]
    console.info(JSON.stringify({ job, step, ms: Date.now() - t }))
    return rows
  } catch (e) {
    console.info(JSON.stringify({ job, step, ms: Date.now() - t, error: String((e as Error)?.message ?? e).slice(0, 120) }))
    return []
  }
}
