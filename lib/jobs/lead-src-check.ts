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
    return { rowsTouched: 0, detail: {
      months, bySrcSup: leadSrcCounts(leads, months),
      sheets: { n: sheets.length, sup: sheets.reduce<Record<string, number>>((a, s) => { const b = s.manual ? 'manual' : supBucket(s.marketer) === 'none' ? 'default_avinoam' : supBucket(s.marketer); a[b] = (a[b] ?? 0) + 1; return a }, {}),
        lastSheetLead: lastOf(sheetLeads), lastSheetUpdate: sheetLeads.map((l) => String(l.updatedAt ?? '')).sort().pop()?.slice(0, 10) ?? null },
      api: { conns: conns.length, active: conns.filter((c) => c.active !== false).length, connSup: conns.map((c) => supBucket(c.name) + (c.renamedFrom ? '<-' + supBucket(c.renamedFrom) : '') + (c.active === false ? ':off' : '')),
        avinoamApiLeads: apiAv.length, lastAvinoamApi: lastOf(apiAv),
        allApiTo: Object.entries(monthly).filter(([, T]) => (T ?? []).some((t) => t && t.allApi)).map(([k]) => supBucket(k)) },
      deletedLast40d: gone.reduce<Record<string, number>>((a, l) => { const k = (l.source === 'sheet' ? 'sheet' : l.source === 'api' ? 'api' : 'other') + ':' + supBucket(l.marketer); a[k] = (a[k] ?? 0) + 1; return a }, {}),
      marketerChangedFromAvinoam60d: renamed[0]?.n ?? -1,
    } }
  })
}
