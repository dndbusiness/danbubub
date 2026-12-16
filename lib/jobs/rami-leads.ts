/**
 * ידני בלבד (דן 17/12: "תעביר כעת לרמי 100 לידים — אלה שרוצים עד 100,000, מתחילת החודש, מהחדש לישן").
 * רמי = המשתמש ששמו "רמי" / rami. lib/rules/lead-pick.ts בוחר; כאן נכתב: resp = רמי, ביומן — ממי הועבר (אפשר להחזיר).
 * idempotent: מי שכבר אצל רמי לא נבחר שוב. מה שחוזר (ונכתב בלוג הציבורי של GitHub) — ספירות בלבד, בלי שמות.
 */
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { AFTERU, pickLeads, repKey } from '@/lib/rules/lead-pick'
import { dayMinutes } from '@/lib/rules/center-pay'
import { runJob } from './run'

type Doc = Record<string, unknown>

export async function ramiLeadsJob(asOf: string, apply: boolean, limit = 100) {
  return runJob(apply ? 'rami_leads' : 'rami_leads_scan', async () => {
    const [st] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`
    const settings = (st?.data ?? {}) as Doc
    const to = repKey(settings as never)
    if (!to) return { rowsTouched: 0, skipped: 'אין משתמש בשם רמי בהגדרות' }
    const user = ((settings.users as Doc[] | undefined) ?? []).find((u) => String(u.resp || String(u.username ?? '').toLowerCase()) === to) ?? {}
    const max = Number(user.leadMax) || 100000
    const since = asOf.slice(0, 7) + '-01'
    const leads = await sql<{ id: string; data: Doc }[]>`select doc_id as id, data from crm_docs where coll = 'leads' and deleted_at is null and coalesce(data->>'createdAt', '') >= ${since}`
    const intakes = await sql<{ id: string; data: Doc }[]>`select doc_id as id, data from crm_docs where coll = 'intakes' and deleted_at is null`
    const picked = pickLeads(leads.map((r) => ({ ...r.data, id: r.id })), new Map(intakes.map((r) => [r.id, r.data])), settings as never, { sup: AFTERU, max, since, limit, to })
    const from: Record<string, number> = {}
    for (const l of picked) from[String(l.resp || 'ללא')] = (from[String(l.resp || 'ללא')] ?? 0) + 1
    if (apply) {
      const at = new Date().toISOString()
      for (const l of picked) {
        const log = Array.isArray(l.log) ? (l.log as Doc[]) : []
        const entry = { at, by: 'system', who: 'דן', auto: true, text: '↪ הועבר לרמי (לידים של אפטר יו עד ' + max.toLocaleString('he-IL') + ' מתחילת החודש)' + (l.resp ? ' — היה אצל ' + l.resp : '') }
        const desc = log.length >= 2 && String(log[0]?.at ?? '') >= String(log[log.length - 1]?.at ?? '')
        await writeDoc('leads/' + l.id, 'update', { resp: to, respPrev: l.resp ?? null, assignedAt: at, assignedBy: 'dan', updatedAt: at, log: desc ? [entry, ...log] : [...log, entry] }, { by: 'dan', via: 'job:rami_leads' })
      }
    }
    /* בדיקת הנוכחות של רמי החודש (דן 17/12: "בדוק שהנוכחות והעמלה עובדים") — ספירות בלבד */
    const att = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'attendance' and deleted_at is null and coalesce(data->>'deletedAt', '') = '' and data->>'key' = ${to} and data->>'date' like ${asOf.slice(0, 7) + '%'}`
    const mins = att.map((a) => dayMinutes({ date: String(a.data.date ?? ''), inAt: (a.data.in as Doc | undefined)?.at as string ?? null, outAt: (a.data.out as Doc | null | undefined)?.at as string ?? null, lastActive: (a.data.lastActive as string) ?? null }))
    const mineNow = leads.filter((r) => r.data.resp === to).length
    return { rowsTouched: apply ? picked.length : 0, detail: { att: { days: att.length, hours: Math.round(mins.reduce((x, y) => x + y, 0) / 6) / 10, open: att.filter((a) => !a.data.out).length, zero: mins.filter((m) => !m).length }, alreadyHis: mineNow, to: to === 'rami' ? 'rami' : 'רמי', max, since, picked: picked.length, from, newest: String(picked[0]?.createdAt ?? '').slice(0, 10), oldest: String(picked.at(-1)?.createdAt ?? '').slice(0, 10) } }
  })
}
