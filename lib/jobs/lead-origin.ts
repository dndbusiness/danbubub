/**
 * lead_origin_scan / lead_origin_fill — ידני (דן 25/12: "לא לגרוס כלום מכל מקור — מה היה, איך היה, מדויק").
 * ללידים שנכנסו לפני שנשמר להם הספק המקורי: מיומן השינויים (audit_log) — הרשומה הראשונה = הספק כפי שהליד נכנס,
 * וכל שינוי בשדות השיוך = שורה ב-srcHist. fill רק מוסיף (origin לליד שאין לו, ושורות היסטוריה) — לא מוחק ולא משנה שום שדה אחר.
 * scan — אותו חישוב בלי לכתוב, על כל הלידים. fill — עד BATCH לידים בריצה; מריצים שוב עד remaining = 0 (ריצה חוזרת = 0 חדשים).
 * הלוג של GitHub ציבורי — רק ספירות, ושמות ספקים כקבוצות (avinoam / afteru / manual / other / none).
 */
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { apiSupOf, originFromAudit, srcSnap } from '@/lib/rules/lead-origin'
import { supBucket } from './lead-src-check'
import { runJob } from './run'

type Doc = Record<string, unknown>
const BATCH = 600

export async function leadOriginJob(write: boolean, now = new Date()) {
  return runJob(write ? 'lead_origin_fill' : 'lead_origin_scan', async () => {
    const [st] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`
    const apiSup = apiSupOf(st?.data ?? {})
    const [tot] = await sql<{ all: number; has: number }[]>`select count(*)::int as all, count(*) filter (where jsonb_typeof(data->'origin') = 'object')::int as has from crm_docs where coll = 'leads'`
    const todo = await sql<{ id: string; data: Doc }[]>`select doc_id as id, data from crm_docs where coll = 'leads' and jsonb_typeof(data->'origin') is distinct from 'object' order by created_at limit ${write ? BATCH : 5000}`
    const rowIds = todo.map((t) => 'leads/' + t.id)
    const keyDiff = sql`(old_value->'data'->>'source') is distinct from (new_value->'data'->>'source') or (old_value->'data'->>'marketer') is distinct from (new_value->'data'->>'marketer')
      or (old_value->'data'->>'platform') is distinct from (new_value->'data'->>'platform') or (old_value->'data'->>'channel') is distinct from (new_value->'data'->>'channel')
      or (old_value->'data'->>'campaign') is distinct from (new_value->'data'->>'campaign') or (old_value->'data'->>'sheet') is distinct from (new_value->'data'->>'sheet')
      or (old_value->'data'->>'srcKey') is distinct from (new_value->'data'->>'srcKey') or (old_value->'data'->>'apiConn') is distinct from (new_value->'data'->>'apiConn')`
    type Row = { row_id: string; at: Date; action: string; old: Doc | null; new: Doc | null }
    const first = rowIds.length ? await sql<Row[]>`select distinct on (row_id) row_id, changed_at as at, action, old_value->'data' as old, new_value->'data' as new
        from audit_log where table_name = 'crm_docs' and row_id = any(${rowIds}) order by row_id, changed_at asc, id asc` : []
    const changes = rowIds.length ? await sql<Row[]>`select row_id, changed_at as at, action, old_value->'data' as old, new_value->'data' as new
        from audit_log where table_name = 'crm_docs' and row_id = any(${rowIds}) and action = 'UPDATE' and new_value is not null and (${keyDiff}) order by row_id, changed_at asc, id asc` : []
    const byRow = new Map<string, Row[]>()
    for (const r of [...first, ...changes]) { const a = byRow.get(r.row_id) ?? []; if (!a.some((x) => x.at.getTime() === r.at.getTime() && x.action === r.action)) a.push(r); byRow.set(r.row_id, a) }

    const how: Record<string, number> = {}, origBucket: Record<string, number> = {}, diffNow: Record<string, number> = {}
    let withHist = 0, histRows = 0, written = 0, failed = 0
    /* מה יוצא — לבדיקה לפני שכותבים: שם מוצג רק אם חוזר ב-5 לידים ומעלה (שם ספק / משווק, לא של לקוח), אחרת הקבוצה */
    const results = todo.map((t) => ({ t, rows: (byRow.get('leads/' + t.id) ?? []).sort((a, b) => a.at.getTime() - b.at.getTime()).map((r) => ({ at: r.at.toISOString(), action: r.action, old: r.old, new: r.new })) }))
      .map((x) => ({ ...x, ...originFromAudit(x.t.data, x.rows, apiSup, now.toISOString()) }))
    const freq = new Map<string, number>(), cut = (v: unknown) => String(v ?? '').trim().slice(0, 24)
    for (const x of results) { for (const v of [x.origin.sup, ...x.srcHist.flatMap((e) => [e.from.marketer, e.to.marketer])]) { const k = cut(v); if (k) freq.set(k, (freq.get(k) ?? 0) + 1) } }
    const lab = (v: unknown) => { const k = cut(v); return !k ? '∅' : (freq.get(k) ?? 0) >= 5 ? k : supBucket(k) }
    const inc = (o: Record<string, number>, k: string) => { o[k] = (o[k] ?? 0) + 1 }
    const origSrc: Record<string, number> = {}, origName: Record<string, number> = {}, histKeys: Record<string, number> = {}, mkMoves: Record<string, number> = {}, histByMonth: Record<string, number> = {}
    for (const x of results) {
      inc(origSrc, (x.origin.source ?? '∅') + ':' + x.origin.how); inc(origName, lab(x.origin.sup))
      for (const e of x.srcHist) { for (const k of Object.keys(e.to)) inc(histKeys, k); if ('marketer' in e.to) inc(mkMoves, lab(e.from.marketer) + '>' + lab(e.to.marketer)); inc(histByMonth, e.at.slice(0, 7)) }
    }
    const top = (o: Record<string, number>, n: number) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n))
    for (const { t, origin, srcHist } of results) {
      how[origin.how] = (how[origin.how] ?? 0) + 1
      const ob = supBucket(origin.sup); origBucket[ob] = (origBucket[ob] ?? 0) + 1
      const cur = srcSnap(t.data), nowB = supBucket(cur.source === 'api' ? apiSup ?? cur.marketer : cur.marketer || cur.platform)
      if (nowB !== ob) { const k = ob + '>' + nowB; diffNow[k] = (diffNow[k] ?? 0) + 1 }
      if (srcHist.length) { withHist++; histRows += srcHist.length }
      if (!write) continue
      try { await writeDoc('leads/' + t.id, 'update', srcHist.length ? { origin, srcHist } : { origin }, { by: 'system', via: 'lead_origin' }); written++ } catch { failed++ }
    }
    const remaining = Math.max(0, (tot?.all ?? 0) - (tot?.has ?? 0) - (write ? written : 0))
    return { rowsTouched: written, detail: { leads: tot?.all ?? 0, hadOrigin: tot?.has ?? 0, batch: todo.length, how, origBucket, origVsNowField: diffNow, withHist, histRows, origSrc, origName: top(origName, 10), histKeys, marketerMoves: top(mkMoves, 10), histByMonth, written, failed, remaining } }
  })
}
