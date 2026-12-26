/**
 * status_scan — ידני, רק סופר (דן 26/12): לפני שמעלים —
 *   כמה תיקים שהשדות בהם סותרים (סטטוס / אישור / שלב / גבייה / ציר / סטטוס תיק) — "לא לתקן לבד, רק לומר לדן כמה יש",
 *   כמה פניות שירות פתוחות (לפני שמסתירים), וכמה נדחו בעבר בהלוואה מהירה / רכב (רשימה 4).
 * לא כותב כלום. הלוג של GitHub ציבורי — רק ספירות.
 */
import { sql } from '@/lib/db'
import { runJob } from './run'
import { statusScan, type Doc } from '@/lib/rules/client-state'

export async function statusScanJob() {
  return runJob('status_scan', async () => {
    const q = async (coll: string) => (await sql<{ data: Doc }[]>`select data from crm_docs where coll = ${coll} and deleted_at is null`).map((r) => r.data)
    const clients = await q('clients'), files = await q('files'), tickets = await q('tickets'), leads = await q('leads')
    const fm = new Map(files.map((f) => [String(f.id ?? f.clientId ?? ''), f]))
    const [st] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`
    return { rowsTouched: 0, detail: statusScan(clients, fm, tickets, leads, ((st?.data ?? {}) as Doc).leadSheets as Doc[] ?? []) }
  })
}
