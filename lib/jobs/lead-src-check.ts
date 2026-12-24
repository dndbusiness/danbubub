/**
 * lead_src_check — ידני, רק סופר (דן 24/12: "למה אבינועם נעלם מהסטטיסטיקות והלידים?").
 * מאיפה נכנסים הלידים בחודשים האחרונים (טבלה / API / אחר) ולאיזה ספק הם משויכים — ובמיוחד:
 * לידים שנכנסו דרך API נספרים אוטומטית על הספק בחבילה החודשית (allApi), גם כשהם של ספק אחר.
 * הלוג של GitHub ציבורי — רק ספירות ודגלים, ושמות ספקים הופכים לקבוצות (avinoam / afteru / other / none).
 */
import { sql } from '@/lib/db'
import { runJob } from './run'

type Doc = Record<string, unknown>
export const supBucket = (v: unknown): 'avinoam' | 'afteru' | 'manual' | 'other' | 'none' => {
  const s = String(v ?? '').trim()
  if (!s) return 'none'
  if (/אבינועם|avinoam/i.test(s)) return 'avinoam'
  if (/אפטר[\s־-]*יו|after[\s-]*you/i.test(s)) return 'afteru'
  if (s === 'ידני') return 'manual'
  return 'other'
}

/** ספירה לפי חודש × מקור × ספק — טהורה, לבדיקה */
export function leadSrcCounts(leads: Doc[], months: string[]) {
  const out: Record<string, Record<string, number>> = {}
  for (const l of leads) {
    const m = String(l.date ?? l.createdAt ?? '').slice(0, 7)
    if (!months.includes(m)) continue
    const src = l.source === 'sheet' ? 'sheet' : l.source === 'api' ? 'api' : 'other'
    const k = src + ':' + supBucket(l.marketer || l.channel || l.platform)
    const row = (out[m] ??= {})
    row[k] = (row[k] ?? 0) + 1
  }
  return out
}

/** שם שמופיע אצל 5 לידים ומעלה = שם ערוץ / ספק, לא פרט של אדם — מותר בלוג; אחרת רק הקבוצה */
const label = (v: string | null | undefined, freq: Map<string, number>) => { const s = String(v ?? '').trim().slice(0, 24); return !s ? '∅' : (freq.get(s) ?? 0) >= 5 ? s : supBucket(s) }
export function changeSummary(rows: { id: string; day: string; nm: string | null; ns: string | null; os: string | null; nch: string | null }[], live: Map<string, Doc>, gone: Map<string, Doc>) {
  const freq = new Map<string, number>(); for (const r of rows) { const k = String(r.nm ?? '').trim().slice(0, 24); freq.set(k, (freq.get(k) ?? 0) + 1) }
  const inc = (o: Record<string, number>, k: string) => { o[k] = (o[k] ?? 0) + 1 }
  const byDay: Record<string, number> = {}, toMarketer: Record<string, number> = {}, srcMove: Record<string, number> = {}, nowState: Record<string, number> = {}
  const ids = new Set<string>()
  for (const r of rows) { inc(byDay, r.day); inc(toMarketer, label(r.nm, freq)); inc(srcMove, (r.os ?? '∅') + '>' + (r.ns ?? '∅')); ids.add(r.id) }
  const nowFreq = new Map<string, number>(); for (const id of ids) { const l = live.get(id); const k = String(l?.marketer ?? '').trim().slice(0, 24); nowFreq.set(k, (nowFreq.get(k) ?? 0) + 1) }
  for (const id of ids) { const l = live.get(id); inc(nowState, !l ? (gone.has(id) ? 'deleted' : 'missing') : (l.source ?? '∅') + ':' + label(String(l.marketer ?? ''), nowFreq)) }
  return { leads: ids.size, byDay, toMarketer, srcMove, nowState }
}

/** נכנס בחודש X (created_at) → התאריך בליד בחודש Y; ולליד שתאריכו לפני חודש הכניסה — היום בחודש (≤12 = חשד להיפוך) */
export function dateMatrix(rows: { cm: string; dm: string | null; dd: string | null }[]) {
  const m: Record<string, number> = {}; let earlier = 0, earlierDayLe12 = 0
  for (const r of rows) { const k = r.cm + '>' + (r.dm ?? '∅'); m[k] = (m[k] ?? 0) + 1
    if (r.dm && r.dm < r.cm) { earlier++; if (Number(r.dd) <= 12) earlierDayLe12++ } }
  return { matrix: m, datedBeforeEntered: earlier, ofThemDayUpTo12: earlierDayLe12 }
}

export async function leadSrcCheckJob(asOf: string) {
  return runJob('lead_src_check', async () => {
    const m0 = asOf.slice(0, 7)
    const prev = (m: string) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y!, mo! - 2, 1)); return d.toISOString().slice(0, 7) }
    const months = [prev(prev(m0)), prev(m0), m0]
    const leads = (await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'leads' and deleted_at is null and coalesce(data->>'deletedAt', '') = ''`).map((r) => r.data)
    const gone = (await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'leads' and (deleted_at is not null or coalesce(data->>'deletedAt', '') <> '') and updated_at > now() - interval '40 days'`).map((r) => r.data)
    const [st] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`
    const settings = (st?.data ?? {}) as Doc
    const sheets = ((settings.leadSheets as Doc[] | undefined) ?? [])
    const conns = (await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'leadApis' and deleted_at is null`).map((r) => r.data)
    const lastOf = (A: Doc[]) => A.map((l) => String(l.date ?? l.createdAt ?? '')).sort().pop()?.slice(0, 10) ?? null
    const sheetLeads = leads.filter((l) => l.source === 'sheet'), apiAv = leads.filter((l) => l.source === 'api' && supBucket(l.marketer) === 'avinoam')
    /* שינוי שם של חיבור API משכתב את המשווק בכל הלידים שלו (lib/crm/lead-api.ts) — האם קרה לחיבור של אבינועם */
    const renamed = await sql<{ n: number }[]>`select count(*)::int as n from audit_log where table_name = 'crm_docs' and action = 'UPDATE' and split_part(row_id, '/', 1) = 'leads'
        and (old_value->'data'->>'marketer') ~ 'אבינועם' and coalesce(new_value->'data'->>'marketer', '') !~ 'אבינועם' and new_value is not null and changed_at > now() - interval '60 days'`.catch(() => [{ n: -1 }])
    const monthly = (settings.leadMonthly ?? {}) as Record<string, Doc[]>
    /* דן 24/12 (המשך): 969 החלפות — למה הוחלף, מתי, ומה המצב של הלידים האלה היום */
    const ch = await sql<{ id: string; day: string; nm: string | null; ns: string | null; os: string | null; nch: string | null }[]>`select split_part(row_id, '/', 2) as id, to_char(changed_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD') as day,
        new_value->'data'->>'marketer' as nm, new_value->'data'->>'source' as ns, old_value->'data'->>'source' as os, new_value->'data'->>'channel' as nch
        from audit_log where table_name = 'crm_docs' and action = 'UPDATE' and split_part(row_id, '/', 1) = 'leads'
        and (old_value->'data'->>'marketer') ~ 'אבינועם' and coalesce(new_value->'data'->>'marketer', '') !~ 'אבינועם' and new_value is not null and changed_at > now() - interval '60 days'`.catch(() => [])
    /* דן 24/12 (המשך): התאריך בליד מול היום שבו הליד נכנס למערכת — ליד שנכנס בדצמבר ותאריכו מחודש קודם = התאריך נקרא הפוך (יום/חודש ↔ חודש/יום) */
    const dates = await sql<{ cm: string; dm: string | null; dd: string | null; layout: string | null }[]>`select to_char(created_at at time zone 'Asia/Jerusalem', 'YYYY-MM') as cm,
        substr(coalesce(data->>'date', data->>'createdAt'), 1, 7) as dm, substr(coalesce(data->>'date', data->>'createdAt'), 9, 2) as dd, null as layout
        from crm_docs where coll = 'leads' and deleted_at is null and data->>'source' = 'sheet' and created_at > now() - interval '75 days'`.catch(() => [])
    const enteredVsDated = dateMatrix(dates)
    const changed = changeSummary(ch, new Map(leads.map((l) => [String(l.id), l])), new Map(gone.map((l) => [String(l.id), l])))
    return { rowsTouched: 0, detail: {
      months, bySrcSup: leadSrcCounts(leads, months),
      sheets: { n: sheets.length, sup: sheets.reduce<Record<string, number>>((a, s) => { const b = s.manual ? 'manual' : supBucket(s.marketer) === 'none' ? 'default_avinoam' : supBucket(s.marketer); a[b] = (a[b] ?? 0) + 1; return a }, {}),
        lastSheetLead: lastOf(sheetLeads), lastSheetUpdate: sheetLeads.map((l) => String(l.updatedAt ?? '')).sort().pop()?.slice(0, 10) ?? null },
      api: { conns: conns.length, active: conns.filter((c) => c.active !== false).length, connSup: conns.map((c) => supBucket(c.name) + (c.renamedFrom ? '<-' + supBucket(c.renamedFrom) : '') + (c.active === false ? ':off' : '')),
        avinoamApiLeads: apiAv.length, lastAvinoamApi: lastOf(apiAv),
        allApiTo: Object.entries(monthly).filter(([, T]) => (T ?? []).some((t) => t && t.allApi)).map(([k]) => supBucket(k)) },
      deletedLast40d: gone.reduce<Record<string, number>>((a, l) => { const k = (l.source === 'sheet' ? 'sheet' : l.source === 'api' ? 'api' : 'other') + ':' + supBucket(l.marketer); a[k] = (a[k] ?? 0) + 1; return a }, {}),
      marketerChangedFromAvinoam60d: renamed[0]?.n ?? -1, changed, enteredVsDated,
    } }
  })
}
