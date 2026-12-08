/**
 * אינדקסים לביצועים של crm_docs — נוצרים פעם אחת מהשרת אם חסרים (db/schema/021_crm_docs_perf.sql).
 * דן 8/12: השאילתות נתקעו (statement timeout) ב-/api/crm/sync ובוואטסאפ — הטבלה גדלה (הודעות וואטסאפ, מיילים) ונסרקה במלואה.
 * לא הרסני: CREATE INDEX CONCURRENTLY — בלי לנעול כתיבות. כישלון לא עוצר כלום (נרשם ביומן ומנסים שוב בטעינה הבאה של השרת).
 */
import { sql } from '@/lib/db'

export const PERF_INDEXES: [string, string][] = [
  ['crm_docs_updated_idx', 'create index concurrently if not exists crm_docs_updated_idx on crm_docs (updated_at)'],
  ['crm_docs_wa_phone_idx', "create index concurrently if not exists crm_docs_wa_phone_idx on crm_docs ((data->>'phone')) where coll in ('waMsgs', 'waAsks')"],
  ['crm_docs_wa_wamid_idx', "create index concurrently if not exists crm_docs_wa_wamid_idx on crm_docs ((data->>'wamid')) where coll = 'waMsgs'"],
]
let started: Promise<void> | null = null
export function ensureCrmIndexes(): Promise<void> {
  if (process.env.CRM_PERF_INDEXES === '0') return Promise.resolve()
  return (started ??= (async () => {
    const have = new Set((await sql<{ indexname: string }[]>`select indexname from pg_indexes where tablename = 'crm_docs'`).map((r) => r.indexname))
    for (const [name, ddl] of PERF_INDEXES) {
      if (have.has(name)) continue
      try { await sql.unsafe(ddl); console.info(JSON.stringify({ perf: 'index_created', name })) } catch (e) { console.error(JSON.stringify({ perf: 'index_failed', name, error: (e as Error).message })) }
    }
  })().catch((e) => { console.error(JSON.stringify({ perf: 'index_check_failed', error: (e as Error).message })) }))
}
