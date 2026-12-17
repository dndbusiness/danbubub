/**
 * ידני (דן 17/12, "הנחיות שחזור התחשבנות ניסים" — שלב 1: "לבדוק אם הרשומות נמחקו, או שהן קיימות ורק לא נכנסות לחישוב").
 * כל התנועות הכספיות כמו שהן בשרת עכשיו (גם מחוקות), עם ההיסטוריה של כל שורה מיומן השינויים (מתי נוצרה, כמה גרסאות, מאיזה מקור),
 * ושורות שהיו ביומן ואינן במסד בכלל — במייל אל דן בלבד (דרך תיבת היוצא). הלוג של GitHub ציבורי: רק ספירות.
 */
import { sql } from '@/lib/db'
import { crmSettings, DEFAULT_LOGIN_EMAIL } from '@/lib/crm/auth'
import { enqueueOutbox, flushOutbox } from './outbox'
import { runJob } from './run'

type Doc = Record<string, unknown>
const COLLS = ['transactions', 'reTx', 'planned']
const cell = (v: unknown) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""').replace(/\n/g, ' ') + '"' : s }

export async function finDumpJob(asOf: string) {
  return runJob('fin_dump_mail', async () => {
    const rows = await sql<{ coll: string; doc_id: string; data: Doc; deleted_at: string | null; source: string; written_via: string | null; created_at: string; updated_at: string }[]>`
      select coll, doc_id, data, deleted_at::text, source, written_via, created_at::text, updated_at::text from crm_docs where coll = any(${COLLS}::text[]) order by coll, data->>'date', doc_id`
    const hist = new Map((await sql<{ row_id: string; first: string; n: number; srcs: string; dels: number }[]>`
      select row_id, min(changed_at)::text as first, count(*)::int as n,
             string_agg(distinct coalesce(new_value->>'source', old_value->>'source', '?'), '/') as srcs,
             count(*) filter (where new_value->>'deleted_at' is not null or (new_value->'data'->>'deletedAt') is not null or action = 'DELETE')::int as dels
      from audit_log where table_name = 'crm_docs' and split_part(row_id, '/', 1) = any(${COLLS}::text[]) group by row_id`).map((r) => [r.row_id, r]))
    const clients = new Map((await sql<{ doc_id: string; name: string | null; del: boolean; merged: string | null; div: string | null }[]>`
      select doc_id, data->>'name' as name, (deleted_at is not null or coalesce(data->>'deletedAt', '') <> '') as del, data->>'mergedInto' as merged, data->>'division' as div from crm_docs where coll = 'clients'`).map((c) => [c.doc_id, c]))
    const head = ['coll', 'id', 'date', 'nature', 'division', 'net', 'gross', 'confirmed', 'deductible', 'client', 'clientDeleted', 'category', 'counterparty', 'description', 'kind', 'amount', 'deletedRow', 'deletedAt', 'source', 'via', 'firstSeen', 'versions', 'srcs', 'delEvents']
    const out = [head.join(',')]
    for (const r of rows) {
      const d = r.data, c = d.clientId ? clients.get(String(d.clientId)) : null, h = hist.get(r.coll + '/' + r.doc_id)
      out.push([r.coll, r.doc_id, d.date, d.nature, d.division, d.net, d.gross, d.confirmed, d.deductible, c ? c.name : d.clientId ?? '', c ? (c.del ? 'Y' : '') + (c.merged ? 'M' : '') : '', d.category, d.counterparty, String(d.description ?? '').slice(0, 60), d.kind, d.amount,
        r.deleted_at ? 'Y' : '', d.deletedAt ?? '', r.source, r.written_via, h?.first?.slice(0, 16), h?.n, h?.srcs, h?.dels].map(cell).join(','))
    }
    /* שורות שהיו ביומן ואינן במסד בכלל — הגרסה האחרונה שלהן */
    const gone = await sql<{ row_id: string; data: Doc | null; at: string }[]>`
      select distinct on (row_id) row_id, coalesce(new_value->'data', old_value->'data') as data, changed_at::text as at from audit_log a
      where table_name = 'crm_docs' and split_part(row_id, '/', 1) = any(${COLLS}::text[])
        and not exists (select 1 from crm_docs d where d.id = a.row_id) order by row_id, changed_at desc`
    const out2 = ['row_id,lastSeen,date,nature,net,client,description', ...gone.map((g) => { const d = g.data ?? {}, c = d.clientId ? clients.get(String(d.clientId)) : null
      return [g.row_id, g.at.slice(0, 16), d.date, d.nature, d.net, c ? c.name : d.clientId ?? '', String(d.description ?? '').slice(0, 60)].map(cell).join(',') })]
    const [mode] = await sql<{ value: unknown; updated_at: string | null }[]>`select value, updated_at::text from settings where key = 'crm_mode'`.catch(() => [])
    const mirrors = await sql<{ day: string; n: number }[]>`
      select to_char(changed_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD') as day, count(*)::int as n from audit_log
      where table_name = 'crm_docs' and split_part(row_id, '/', 1) = any(${COLLS}::text[]) and new_value->>'source' = 'mirror' and changed_at > now() - interval '60 days' group by 1 order by 1`
    const settings = (await crmSettings()) as { ownerEmail?: string }
    const to = [settings.ownerEmail ?? '', DEFAULT_LOGIN_EMAIL].map((x) => x.trim()).find((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x))
    if (!to) return { rowsTouched: 0, skipped: 'אין מייל לדן' }
    const body = `<div dir="rtl" style="font-family:Arial"><p>בדיקה לשחזור ההתחשבנות עם ניסים — כל התנועות בשרת (${rows.length}), גם מחוקות, עם ההיסטוריה מיומן השינויים. ${asOf}</p>` +
      `<p>מצב: ${JSON.stringify(mode ?? null)} · כתיבות משכפול (mirror) לפי יום: ${mirrors.map((m) => m.day + ':' + m.n).join(' ') || 'אין'}</p>` +
      `<h3>שורות ביומן שאינן במסד (${gone.length})</h3><pre dir="ltr" style="font-size:11px">${out2.join('\n').replace(/</g, '&lt;')}</pre>` +
      `<h3>כל התנועות</h3><pre dir="ltr" style="font-size:11px">${out.join('\n').replace(/</g, '&lt;')}</pre></div>`
    const n = await enqueueOutbox([{ channel: 'email', target: to, subject: `[הר-אל] בדיקת שחזור — תנועות בשרת ${asOf} ${new Date().toISOString().slice(11, 16)}`, body, dedupKey: `fin_dump:${new Date().toISOString().slice(0, 16)}` }])
    const flush = n ? await flushOutbox() : null
    return { rowsTouched: 0, detail: { rows: rows.length, deleted: rows.filter((r) => r.deleted_at).length, goneFromDb: gone.length, mirrorDays: mirrors.length, queued: n, sent: flush ? flush.sent : 0 } }
  })
}
