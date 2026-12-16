/**
 * 🛟 סריקה ושחזור (דן 17/12: "תעשה סריקה האם נמחקו לידים / עוד דברים… תקן את המחיקות והשינויים שהמערכת עשתה לבד").
 *
 * עובר על יומן השינויים (audit_log — הגרסה הקודמת המלאה של כל מסמך, בכל כתיבה) ומחזיר רק מה שהמערכת הורידה לבד:
 *  · רשומות יומן / היסטוריית סטטוסים / שיחות שנחתכו (תקרת 300) או נדרסו מעותק ישן (ג'וב מיילים, סקירת מסמכים, טופס פתוח)
 *  · שדות שנעלמו מהמסמך (כתיבה מלאה מעותק ישן, "בדל" אחרי עדכון למסמך שנמחק) — רק שדה שאיננו בכלל עכשיו;
 *    שדה שמישהו רוקן (ערך ריק) נשאר כמו שהוא — זו פעולה של אדם
 *  · הערה / תשובות בליד שהתרוקנו בסנכרון הטבלה (בליד אין עריכה ידנית של השדות האלה — הם של הטבלה)
 * לא מחזיר מחיקות: מחיקה במערכת היא פעולה של אדם (דן / הצוות) — הן נספרות ומוצגות, לא מבוטלות.
 * לא מוחק ולא דורס כלום: רק מוסיף. ריצה חוזרת = 0 (idempotent).
 * data_scan = רק סופר (בלי לכתוב). data_repair = מחזיר. התוצאה המפורטת (שמות) — runs/dataRepair, למסך של דן;
 * מה שחוזר מהג'וב (ונכתב בלוג הציבורי של GitHub) — ספירות בלבד.
 */
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { mergeAppendOnly } from '@/lib/rules/crm-diff'
import { runJob } from './run'

type Doc = Record<string, unknown>
const COLLS = ['leads', 'clients', 'intakes', 'transactions', 'expenses', 'planned', 'private', 'reTx', 'reExpenses', 'rePlanned', 'payroll', 'approvals', 'valuations', 'attendance', 'contacts']
/** שדות שהדף מוריד בכוונה, או שהם מצב רגעי — לא מוחזרים */
const DENY = new Set(['deletedAt', 'deletedBy', 'restoredAt', 'restoredFrom', 'repairedAt', 'updatedAt', 'updatedBy', 'seq', 'id',
  'match', 'sim', 'off', 'likeText', 'desc', 'date', 'wh', 'src', 'manager', 'leadSup', 'leadMax', 'ref', 'legacy', '_label',
  'lock', 'locked', 'draft', 'pending', 'busy', 'alarm', 'snooze', 'followUp', 'dupOf', 'warm', 'waSent', 'unread', 'readAt', 'lastSeen', 'lastActive', 'syncedAt', 'sheetNote'])
/** שדות מצב — משתנים בכוונה (סטטוס, ניסיונות, שיוך, אישור תשלום…). לא מוחזרים אוטומטית; מוצגים לדן להחלטה ידנית (↺ במסך) */
export const STATE = new Set(['stage', 'stageAt', 'status', 'sub', 'tries', 'resp', 'assignedAt', 'assignedBy', 'approval', 'proc', 'hot', 'payConf',
  'creditState', 'creditRequestedAt', 'creditApprovedAt', 'sign', 'returns', 'wonAt', 'lostAt', 'closedAt', 'paid', 'paidAt', 'done', 'doneAt', 'doneTx', 'archivedAt', 'hold', 'holdAt'])
const ARR = ['log', 'stHist', 'calls'] as const
const empty = (v: unknown) => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v as object).length)
const NAME = ['name', 'fullName', 'clientName', 'title', 'desc', 'description', 'label', 'supplier', 'payee']
const nameOf = (d: Doc) => { for (const k of NAME) if (typeof d[k] === 'string' && (d[k] as string).trim()) return (d[k] as string).trim().slice(0, 60); return '' }

export interface RepairItem { path: string; name: string; keys: string[]; logAdded: number }

/** מה חסר במסמך עכשיו לעומת כל הגרסאות הקודמות שלו. פונקציה טהורה (נבדקת ב-tests/data-repair.test.ts) */
export function repairPatch(coll: string, cur: Doc, versions: Doc[]): { patch: Doc; keys: string[]; logAdded: number; state: string[] } {
  const patch: Doc = {}, keys: string[] = [], state = new Set<string>()
  let logAdded = 0
  for (const k of ARR) {
    let acc: unknown = cur[k]
    for (const v of versions) if (Array.isArray(v[k]) && (v[k] as unknown[]).length) acc = mergeAppendOnly(v[k], acc ?? [], k === 'calls')
    const before = Array.isArray(cur[k]) ? (cur[k] as unknown[]).length : 0, after = Array.isArray(acc) ? acc.length : 0
    if (after > before) { patch[k] = acc; logAdded += after - before; keys.push(k) }
  }
  /* שדות שנעלמו — הערך האחרון שהיה להם */
  for (let i = versions.length - 1; i >= 0; i--) {
    const v = versions[i]!
    for (const [k, val] of Object.entries(v)) {
      if (k in cur || k in patch || DENY.has(k) || (ARR as readonly string[]).includes(k) || empty(val)) continue
      if (STATE.has(k)) { state.add(k); continue }
      patch[k] = val; keys.push(k)
    }
  }
  /* ליד: ההערה והתשובות שייכות לטבלה — התרוקנו בסנכרון → הערך האחרון */
  if (coll === 'leads') for (const k of ['note', 'answers']) {
    if (!(k in cur) || !empty(cur[k]) || k in patch) continue
    for (let i = versions.length - 1; i >= 0; i--) if (!empty(versions[i]![k])) { patch[k] = versions[i]![k]; keys.push(k); break }
  }
  return { patch, keys, logAdded, state: [...state] }
}

export async function dataRepairJob(asOf: string, apply: boolean) {
  return runJob(apply ? 'data_repair' : 'data_scan', async () => {
    const t0 = Date.now(), budget = Number(process.env.DATA_REPAIR_BUDGET_MS) || 45_000
    /* מחיקות — נספרות, לא מבוטלות (פעולה של אדם) */
    const [p0] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'runs' and doc_id = 'dataRepair'`
    const resume = !!(p0 && p0.data.more && p0.data.applied === apply && p0.data.cursor)
    /* בהמשך סבב — הספירות מהריצה הקודמת (לא סורקים שוב את כל היומן) */
    const dels = resume ? [] : await sql<{ coll: string; row_del: number; soft: number; soft_by: number; now_deleted: number }[]>`
      select split_part(row_id, '/', 1) as coll,
             count(*) filter (where old_value->>'deleted_at' is null and new_value->>'deleted_at' is not null)::int as row_del,
             count(*) filter (where coalesce(old_value->'data'->>'deletedAt', '') = '' and coalesce(new_value->'data'->>'deletedAt', '') <> '')::int as soft,
             count(*) filter (where coalesce(old_value->'data'->>'deletedAt', '') = '' and coalesce(new_value->'data'->>'deletedAt', '') <> '' and coalesce(new_value->'data'->>'deletedBy', '') <> '')::int as soft_by,
             0 as now_deleted
      from audit_log where table_name = 'crm_docs' and action = 'UPDATE' and split_part(row_id, '/', 1) = any(${COLLS}::text[])
        and (old_value->>'deleted_at' is null and new_value->>'deleted_at' is not null
             or coalesce(old_value->'data'->>'deletedAt', '') = '' and coalesce(new_value->'data'->>'deletedAt', '') <> '')
      group by 1 order by 1`
    const deletedNow = resume ? [] : await sql<{ coll: string; n: number }[]>`
      select coll, count(*)::int as n from crm_docs where coll = any(${COLLS}::text[]) and (deleted_at is not null or coalesce(data->>'deletedAt', '') <> '') group by 1`

    /* מועמדים: מסמכים שאי פעם איבדו שדה (נעלם) או רשומות ביומן / בהיסטוריה / בשיחות, או ליד שההערה שלו התרוקנה */
    /* המשך מאיפה שעצרנו (ריצה של ~48 שנ׳ לא מספיקה להכל) — לפי סדר המזהים; בסוף הסבב מתחילים מחדש */
    const [prev] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'runs' and doc_id = 'dataRepair'`
    const cursor = prev && prev.data.more && prev.data.applied === apply && typeof prev.data.cursor === 'string' ? prev.data.cursor : ''
    const prevItems = cursor && Array.isArray(prev?.data.items) ? (prev!.data.items as RepairItem[]) : []
    const cands = await sql<{ row_id: string }[]>`
      select distinct a.row_id from audit_log a
      where a.table_name = 'crm_docs' and a.action = 'UPDATE' and split_part(a.row_id, '/', 1) = any(${COLLS}::text[])
        and a.old_value ? 'data' and a.new_value ? 'data'
        and (
          exists (select 1 from jsonb_each(a.old_value->'data') o(k, v)
                  where not (a.new_value->'data' ? o.k) and o.v not in ('null'::jsonb, '""'::jsonb, '[]'::jsonb, '{}'::jsonb) and not (o.k = any(${[...DENY]}::text[])))
          or exists (select 1 from unnest(array['log', 'stHist', 'calls']) f
                  where jsonb_typeof(a.old_value->'data'->f) = 'array'
                    and jsonb_array_length(a.old_value->'data'->f) > coalesce(case when jsonb_typeof(a.new_value->'data'->f) = 'array' then jsonb_array_length(a.new_value->'data'->f) end, 0))
          or (split_part(a.row_id, '/', 1) = 'leads' and coalesce(a.old_value->'data'->>'note', '') <> '' and coalesce(a.new_value->'data'->>'note', '') = '')
        )
        and a.row_id > ${cursor}
      order by a.row_id`

    const items: RepairItem[] = []
    const byColl: Record<string, { docs: number; fields: number; logAdded: number }> = {}
    const keyCount: Record<string, number> = {}
    let done = 0, skippedDeleted = 0, more = false, last = cursor
    const stateKeys: Record<string, number> = {}
    for (const { row_id } of cands) {
      if (done > 0 && Date.now() - t0 > budget) { more = true; break }
      done++; last = row_id
      const [coll] = row_id.split('/') as [string]
      const [cur] = await sql<{ data: Doc; deleted: boolean }[]>`select data, deleted_at is not null as deleted from crm_docs where id = ${row_id}`
      if (!cur) continue
      if (cur.deleted || cur.data.deletedAt) { skippedDeleted++; continue } /* נמחק בידי אדם — לא נוגעים */
      const vers = await sql<{ d: Doc }[]>`
        select old_value->'data' as d from audit_log where table_name = 'crm_docs' and row_id = ${row_id} and old_value ? 'data' order by changed_at, id`
      const { patch, keys, logAdded, state } = repairPatch(coll, cur.data, vers.map((v) => v.d).filter((d) => d && typeof d === 'object' && !d.deletedAt))
      for (const k of state) stateKeys[k] = (stateKeys[k] ?? 0) + 1
      if (!keys.length) continue
      const b = (byColl[coll] ??= { docs: 0, fields: 0, logAdded: 0 }); b.docs++; b.logAdded += logAdded; b.fields += keys.filter((k) => !['log', 'stHist', 'calls'].includes(k)).length
      for (const k of keys) keyCount[k] = (keyCount[k] ?? 0) + 1
      items.push({ path: row_id, name: nameOf(cur.data), keys, logAdded })
      if (apply) {
        const note = { at: new Date().toISOString(), by: 'system', who: 'שחזור', auto: true,
          text: '🛟 שוחזר מה שהמערכת הורידה לבד: ' + [logAdded ? logAdded + ' רשומות ביומן' : '', ...keys.filter((k) => !['log', 'stHist', 'calls'].includes(k))].filter(Boolean).join(' · ') }
        const log = Array.isArray(patch.log) ? patch.log : Array.isArray(cur.data.log) ? cur.data.log : []
        const desc = log.length >= 2 && String((log[0] as Doc)?.at ?? '') >= String((log[log.length - 1] as Doc)?.at ?? '')
        await writeDoc(row_id, 'update', { ...patch, log: desc ? [note, ...log] : [...log, note], repairedAt: note.at }, { by: 'system', via: 'job:data_repair' })
      }
    }
    const summary = { at: new Date().toISOString(), asOf, applied: apply, candidates: cands.length, checked: done, more, cursor: more ? last : '', skippedDeleted,
      byColl, keyCount, stateKeys, deletions: resume ? p0!.data.deletions : dels.map((d) => ({ coll: d.coll, rowDeleted: d.row_del, softDeleted: d.soft, softWithUser: d.soft_by })),
      deletedNow: resume ? p0!.data.deletedNow : Object.fromEntries(deletedNow.map((r) => [r.coll, r.n])) }
    await writeDoc('runs/dataRepair', 'set', { id: 'dataRepair', ...summary, items: [...prevItems, ...items].slice(0, 800) }).catch(() => {})
    return { rowsTouched: apply ? items.length : 0, detail: { ...summary, docs: items.length } }
  })
}
