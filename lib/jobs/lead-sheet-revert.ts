/**
 * lead_revert_scan / lead_revert — ידני בלבד (דן 30/12: "הסטטוסים של הלידים לא מדווחים כמו שצריך").
 *
 * סנכרון טבלת לידים ממסך שלא החזיק את כל הלידים כתב לידים קיימים מחדש כ"חדש" (ועם האחראי של ברירת המחדל).
 * מזהה ביומן השינויים (audit_log) כל כתיבה כזו: ליד שעבר מסטטוס כלשהו ל"חדש" בכתיבה מהדף, בלי רשומה ביומן הליד, ממקור "טבלה".
 * לכל ליד — הדריסה האחרונה; מחזיר רק שדה שעדיין בדיוק כמו שהדריסה השאירה (lib/rules/lead-sheet-guard.ts → revertPatch).
 * מה שמישהו שינה אחר כך — לא נוגעים. לא מוחק כלום. ריצה חוזרת = 0.
 * scan = רק סופר. הלוג של GitHub ציבורי — רק ספירות; הרשימה (שמות) ב-runs/leadRevert למסך של דן.
 */
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { revertPatch } from '@/lib/rules/lead-sheet-guard'
import { runJob } from './run'

type Doc = Record<string, unknown>
const FROM = '2026-12-29'

export async function leadRevertJob(apply: boolean) {
  return runJob(apply ? 'lead_revert' : 'lead_revert_scan', async () => {
    const hits = await sql<{ row_id: string; at: string; by: string; o: Doc; n: Doc }[]>`
      select distinct on (a.row_id) a.row_id, a.changed_at::text as at, coalesce(a.new_value->>'written_by', '') as by,
             a.old_value->'data' as o, a.new_value->'data' as n
      from audit_log a
      where a.table_name = 'crm_docs' and a.action = 'UPDATE' and split_part(a.row_id, '/', 1) = 'leads' and a.changed_at >= ${FROM}
        and a.new_value->'data'->>'stage' = 'new' and coalesce(a.old_value->'data'->>'stage', 'new') <> 'new'
        and a.new_value->'data'->>'source' = 'sheet'
        and coalesce(a.new_value->>'written_via', '') = 'page'
        and coalesce(a.old_value->'data'->'log', 'null'::jsonb) = coalesce(a.new_value->'data'->'log', 'null'::jsonb)
      order by a.row_id, a.changed_at desc, a.id desc`
    const items: { path: string; name: string; keys: string[]; from: string; by: string; at: string }[] = []
    const byStage: Record<string, number> = {}, byWriter: Record<string, number> = {}
    let restorable = 0, touchedSince = 0, deleted = 0, respBack = 0, won = 0
    for (const h of hits) {
      byWriter[h.by || '?'] = (byWriter[h.by || '?'] ?? 0) + 1
      const [cur] = await sql<{ data: Doc; deleted: boolean }[]>`select data, deleted_at is not null as deleted from crm_docs where id = ${h.row_id}`
      if (!cur || cur.deleted || cur.data.deletedAt) { deleted++; continue }
      const patch = revertPatch(h.o, h.n, cur.data)
      if (!('stage' in patch)) { touchedSince++; if (!Object.keys(patch).length) continue }
      const keys = Object.keys(patch); if (!keys.length) continue
      restorable++
      const st = String(h.o.stage); byStage[st] = (byStage[st] ?? 0) + 1
      if (st === 'won') won++
      if ('resp' in patch) respBack++
      items.push({ path: h.row_id, name: String(cur.data.name ?? '').slice(0, 60), keys, from: st, by: h.by, at: h.at })
      if (apply) {
        const note = { at: new Date().toISOString(), by: 'system', who: 'שחזור', auto: true,
          text: '↺ שוחזר אחרי סנכרון טבלה שכתב "חדש" (' + h.at.slice(0, 16) + '): ' + keys.join(' · ') }
        const log = Array.isArray(cur.data.log) ? cur.data.log as Doc[] : []
        const desc = log.length < 2 || String(log[0]?.at ?? '') >= String(log[log.length - 1]?.at ?? '')
        await writeDoc(h.row_id, 'update', { ...patch, log: desc ? [note, ...log] : [...log, note], repairedAt: note.at }, { by: 'system', via: 'restore' })
      }
    }
    const summary = { at: new Date().toISOString(), applied: apply, from: FROM, overwrites: hits.length, restorable, touchedSince, deleted, won, respBack, byStage, byWriter }
    await writeDoc('runs/leadRevert', 'set', { id: 'leadRevert', ...summary, items: items.slice(0, 600) }).catch(() => {})
    return { rowsTouched: apply ? restorable : 0, detail: summary }
  })
}
