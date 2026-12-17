/**
 * ידני (דן 17/12: "ניסים במינוס… הדוח של היום חסר שורות") — האם טעינה מלאה של הדף מקבלת את כל המסמכים.
 * מריץ את אותה משיכה שהדף עושה (changesSince מ-0 עד שאין עוד), כמו בעלים, ומשווה לכל מה שבמסד.
 * הלוג של GitHub ציבורי: רק ספירות וטווחי seq.
 */
import { sql } from '@/lib/db'
import { changesSince } from '@/lib/crm/store'
import { runJob } from './run'

export async function syncSelftestJob(pageBytes?: number) {
  return runJob('sync_selftest', async () => {
    const got = new Map<string, number>(); let after = 0, pages = 0, firstPageMax = 0
    for (;;) {
      const { changes, more } = await changesSince(after, null, 5000, pageBytes || undefined)
      pages++
      for (const c of changes) { if (c.seq > after) after = c.seq; if (c.data) got.set(c.coll + '/' + c.id, c.seq); else got.delete(c.coll + '/' + c.id) }
      if (pages === 1) firstPageMax = after
      if (!more || pages > 200) break
    }
    const db = await sql<{ id: string; coll: string; seq: string }[]>`select id, coll, seq::text from crm_docs where deleted_at is null`
    const miss = db.filter((r) => !got.has(r.id)), byColl: Record<string, number> = {}
    for (const m of miss) byColl[m.coll] = (byColl[m.coll] ?? 0) + 1
    const seqs = miss.map((m) => Number(m.seq)).sort((a, b) => a - b)
    const [mm] = await sql<{ min: string; max: string; n: number }[]>`select min(seq)::text as min, max(seq)::text as max, count(*)::int as n from crm_docs`
    return { rowsTouched: 0, detail: { pages, firstPageMax, docs: db.length, received: got.size, missing: miss.length, missingByColl: byColl, missingSeq: seqs.length ? [seqs[0], seqs[seqs.length - 1]] : null, dbSeq: [Number(mm?.min), Number(mm?.max)], dbRows: mm?.n } }
  })
}
