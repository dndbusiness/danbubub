/**
 * כספים "כמו שהיו בתאריך" מול היום (דן 17/12: דוח ההתחשבנות מ-24/11 הכיל הכנסות, הוצאות ומקדמות לניסים שאין היום).
 * מיומן השינויים (audit_log — כל גרסה של כל מסמך): המצב בתאריך = הגרסה האחרונה שנכתבה עד אז. משווים להיום:
 *   gone     — היה פעיל בתאריך, היום נמחק / חסר
 *   changed  — היה ושונה: סכום, תאריך, סוג, חברה, לקוח, תיאור…
 *   added    — נוסף אחרי התאריך (רק נספר)
 * בנוסף: שמות כרטיסי לקוח שהשתנו (דוח שמקבץ לפי לקוח), ושדות בהגדרות שהשתנו.
 */
import { sql } from '@/lib/db'

type Doc = Record<string, unknown>
export const FIN_COLLS = ['transactions', 'expenses', 'planned', 'private', 'reTx', 'reExpenses', 'rePlanned', 'payroll', 'leadBills']
const NOISE = new Set(['updatedAt', 'updatedBy', 'seq', 'log', 'syncedAt', 'readAt', 'lastSeen', 'by', 'at'])
const live = (d: Doc | null | undefined, del: boolean) => !!d && !del && !d.deletedAt
const eq = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

export interface FinGap { path: string; coll: string; kind: 'gone' | 'changed'; auditId: string; at: string; then: Doc; now: Doc | null; keys: string[] }

export async function finSnapshotDiff(at: string): Promise<{ at: string; gaps: FinGap[]; added: Record<string, number>; renamed: { id: string; then: string; now: string; auditId: string }[]; settingsKeys: string[] }> {
  const then = await sql<{ row_id: string; id: string; data: Doc | null; del: boolean; changed_at: string }[]>`
    select distinct on (row_id) row_id, id::text, new_value->'data' as data, (new_value->>'deleted_at') is not null as del, to_char(changed_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD HH24:MI') as changed_at
    from audit_log where table_name = 'crm_docs' and split_part(row_id, '/', 1) = any(${FIN_COLLS}::text[]) and changed_at <= ${at}::timestamptz and new_value is not null
    order by row_id, changed_at desc, id desc`
  const now = await sql<{ id: string; data: Doc; del: boolean }[]>`
    select id, data, deleted_at is not null as del from crm_docs where coll = any(${FIN_COLLS}::text[])`
  const nowMap = new Map(now.map((r) => [r.id, r]))
  const gaps: FinGap[] = []
  const seen = new Set<string>()
  for (const t of then) {
    seen.add(t.row_id)
    if (!live(t.data, t.del)) continue
    const n = nowMap.get(t.row_id), coll = t.row_id.split('/')[0] ?? ''
    if (!n || !live(n.data, n.del)) { gaps.push({ path: t.row_id, coll, kind: 'gone', auditId: t.id, at: t.changed_at, then: t.data!, now: n?.data ?? null, keys: ['*'] }); continue }
    const keys = [...new Set([...Object.keys(t.data!), ...Object.keys(n.data)])].filter((k) => !NOISE.has(k) && !eq(t.data![k], n.data[k]))
    if (keys.length) gaps.push({ path: t.row_id, coll, kind: 'changed', auditId: t.id, at: t.changed_at, then: t.data!, now: n.data, keys })
  }
  const added: Record<string, number> = {}
  for (const r of now) if (!seen.has(r.id) && live(r.data, r.del)) { const c = r.id.split('/')[0] ?? ''; added[c] = (added[c] ?? 0) + 1 }
  /* כרטיסי לקוח ששמם השתנה מאז (דוח שמקבץ לפי לקוח "מאבד" שורות כשהכרטיס הוחלף / שונה) */
  const cThen = await sql<{ row_id: string; id: string; name: string | null }[]>`
    select distinct on (row_id) row_id, id::text, new_value->'data'->>'name' as name from audit_log
    where table_name = 'crm_docs' and split_part(row_id, '/', 1) = 'clients' and changed_at <= ${at}::timestamptz and new_value is not null order by row_id, changed_at desc, id desc`
  const cNow = new Map((await sql<{ id: string; name: string | null; del: boolean }[]>`select id, data->>'name' as name, (deleted_at is not null or coalesce(data->>'deletedAt', '') <> '') as del from crm_docs where coll = 'clients'`).map((r) => [r.id, r]))
  const renamed = cThen.filter((c) => c.name && cNow.get(c.row_id) && (cNow.get(c.row_id)!.name || '') !== c.name).map((c) => ({ id: c.row_id, then: c.name!, now: cNow.get(c.row_id)!.name || '', auditId: c.id }))
  /* הגדרות — אילו שדות השתנו (חלוקה, שותפים, התחייבויות…) */
  const [sThen] = await sql<{ data: Doc | null }[]>`select new_value->'data' as data from audit_log where table_name = 'crm_docs' and row_id = 'settings/main' and changed_at <= ${at}::timestamptz and new_value is not null order by changed_at desc, id desc limit 1`
  const [sNow] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main'`
  const settingsKeys = sThen?.data && sNow ? [...new Set([...Object.keys(sThen.data), ...Object.keys(sNow.data)])].filter((k) => !NOISE.has(k) && !eq(sThen.data![k], sNow.data[k])).sort() : []
  return { at, gaps, added, renamed, settingsKeys }
}

/** כל מסמכי הכספים כמו שהיו בתאריך (לחישוב מחדש של אותו דוח — "התחשבנות מתוקנת"), וההגדרות של אז. */
export async function finSnapshotAt(at: string): Promise<{ docs: Record<string, Doc[]>; settings: Doc | null; clients: Record<string, string> }> {
  const rows = await sql<{ row_id: string; data: Doc | null; del: boolean }[]>`
    select distinct on (row_id) row_id, new_value->'data' as data, (new_value->>'deleted_at') is not null as del
    from audit_log where table_name = 'crm_docs' and split_part(row_id, '/', 1) = any(${FIN_COLLS}::text[]) and changed_at <= ${at}::timestamptz and new_value is not null
    order by row_id, changed_at desc, id desc`
  const docs: Record<string, Doc[]> = Object.fromEntries(FIN_COLLS.map((c) => [c, []]))
  for (const r of rows) if (live(r.data, r.del)) { const [c, ...rest] = r.row_id.split('/'); docs[c!]?.push({ ...r.data!, id: rest.join('/') }) }
  const [sThen] = await sql<{ data: Doc | null }[]>`select new_value->'data' as data from audit_log where table_name = 'crm_docs' and row_id = 'settings/main' and changed_at <= ${at}::timestamptz and new_value is not null order by changed_at desc, id desc limit 1`
  const cl = await sql<{ row_id: string; name: string | null }[]>`
    select distinct on (row_id) row_id, new_value->'data'->>'name' as name from audit_log
    where table_name = 'crm_docs' and split_part(row_id, '/', 1) = 'clients' and changed_at <= ${at}::timestamptz and new_value is not null order by row_id, changed_at desc, id desc`
  return { docs, settings: sThen?.data ?? null, clients: Object.fromEntries(cl.filter((c) => c.name).map((c) => [c.row_id.slice(8), c.name!])) }
}
