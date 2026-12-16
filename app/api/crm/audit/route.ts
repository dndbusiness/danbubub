import { effectiveSession } from '@/lib/crm/auth'
import { crmMode, writeDoc } from '@/lib/crm/store'
import { sql } from '@/lib/db'
import { docLosses, lossScore, MONEY_KEYS } from '@/lib/rules/crm-diff'
import { dataRepairJob } from '@/lib/jobs/data-repair'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * 🛟 שחזור נתונים (דן 17/12: "נראה לי שנמחק מידע — איך משחזרים ומבינים איפה הפערים").
 * כל כתיבה ל-crm_docs נרשמת ב-audit_log עם הגרסה הקודמת המלאה (טריגר, הנחיה 4) — מכאן אפשר לראות
 * מה נמחק / התרוקן / ירד, ולהחזיר את הגרסה הקודמת. רק דן.
 * GET ?days=14  → מצב המערכת (שכפול / עובדים מכאן), כתיבות לפי יום (מהשרת / מגיבוי), והשינויים החשודים.
 * POST {auditId} → מחזיר את המסמך לגרסה שלפני השינוי (גם זה נרשם ביומן, ואפשר לבטל).
 */
const COLLS = ['clients', 'transactions', 'expenses', 'planned', 'private', 'reTx', 'reExpenses', 'rePlanned', 'payroll', 'leads', 'intakes', 'approvals', 'leadBills', 'valuations', 'accruals']
const NAME_KEYS = ['name', 'fullName', 'clientName', 'title', 'desc', 'description', 'label', 'supplier', 'payee', 'note']

type Row = { id: string; row_id: string; at: string; wby: string | null; wvia: string | null; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null; old_del: boolean; new_del: boolean; src: string | null }

const nameOf = (d: Record<string, unknown> | null) => { for (const k of NAME_KEYS) { const v = d?.[k]; if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 60) } return '' }

export async function GET(req: Request) {
  const s = await effectiveSession(req)
  if (s?.r !== 'owner') return Response.json({ code: 'permission_denied', message: 'רק דן' }, { status: 403 })
  const days = Math.min(90, Math.max(1, Number(new URL(req.url).searchParams.get('days')) || 14))
  const [mode, mirrorLast] = await Promise.all([
    crmMode(),
    sql<{ value: unknown }[]>`select value from settings where key = 'crm_mirror_last'`.then((r) => r[0]?.value ?? null),
  ])
  const byDay = await sql<{ day: string; app: number; mirror: number; removed: number; soft: number }[]>`
    select to_char(changed_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD') as day,
           count(*) filter (where new_value->>'source' is distinct from 'mirror')::int as app,
           count(*) filter (where new_value->>'source' = 'mirror')::int as mirror,
           count(*) filter (where old_value->>'deleted_at' is null and new_value->>'deleted_at' is not null)::int as removed,
           count(*) filter (where coalesce(old_value->'data'->>'deletedAt', '') = '' and coalesce(new_value->'data'->>'deletedAt', '') <> '')::int as soft
    from audit_log
    where table_name = 'crm_docs' and changed_at > now() - make_interval(days => ${days})
    group by 1 order by 1 desc`
  /* מועמדים — מסונן ב-DB כדי לא למשוך את כל היומן: מחיקה, שדה שנעלם / התרוקן, רשימה שהתקצרה (לא היומן), סכום שירד */
  const rows = await sql<Row[]>`
    select a.id::text, a.row_id, to_char(a.changed_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD HH24:MI') as at,
           a.old_value->'data' as old_data, a.new_value->'data' as new_data,
           (a.old_value->>'deleted_at') is not null as old_del, (a.new_value->>'deleted_at') is not null as new_del,
           a.new_value->>'source' as src, a.new_value->>'written_by' as wby, a.new_value->>'written_via' as wvia
    from audit_log a
    where a.table_name = 'crm_docs' and a.action = 'UPDATE'
      and a.changed_at > now() - make_interval(days => ${days})
      and split_part(a.row_id, '/', 1) = any(${COLLS}::text[])
      and (
        ((a.old_value->>'deleted_at') is null and (a.new_value->>'deleted_at') is not null)
        or (coalesce(a.old_value->'data'->>'deletedAt', '') = '' and coalesce(a.new_value->'data'->>'deletedAt', '') <> '')
        or exists (
          select 1 from jsonb_each(a.old_value->'data') o(k, v)
          where o.k not in ('updatedAt', 'updatedBy', 'seq', 'lastActive', 'lastSeen', 'unread', 'syncedAt', 'readAt', 'at', 'log', 'deletedAt')
            and o.v not in ('null'::jsonb, '""'::jsonb, '[]'::jsonb, '{}'::jsonb)
            and (
              not (a.new_value->'data' ? o.k)
              or (a.new_value->'data'->o.k) in ('null'::jsonb, '""'::jsonb, '[]'::jsonb, '{}'::jsonb)
              or (jsonb_typeof(o.v) = 'array' and jsonb_typeof(a.new_value->'data'->o.k) = 'array'
                  and jsonb_array_length(a.new_value->'data'->o.k) < jsonb_array_length(o.v))
              or (o.k = any(${[...MONEY_KEYS]}::text[]) and (o.v #>> '{}') ~ '^-?[0-9.]+$' and (a.new_value->'data'->>o.k) ~ '^-?[0-9.]+$'
                  and (a.new_value->'data'->>o.k)::numeric < (o.v #>> '{}')::numeric)
            ))
      )
    order by a.changed_at desc
    limit 1500`
  /* מה המצב עכשיו — כדי לסמן מה כבר שוחזר / נכתב מחדש אחרי השינוי */
  const ids = [...new Set(rows.map((r) => r.row_id))]
  const now = ids.length ? await sql<{ id: string; del: boolean; ddel: boolean }[]>`
    select id, deleted_at is not null as del, coalesce(data->>'deletedAt', '') <> '' as ddel from crm_docs where id = any(${ids}::text[])` : []
  const cur = new Map(now.map((r) => [r.id, r]))
  const items = rows.map((r) => {
    const coll = r.row_id.split('/')[0] ?? ''
    const losses = docLosses(r.old_data, r.new_data, { oldDeleted: r.old_del, newDeleted: r.new_del })
    const c = cur.get(r.row_id)
    return { auditId: r.id, path: r.row_id, coll, at: r.at, name: nameOf(r.old_data) || nameOf(r.new_data), mirror: r.src === 'mirror', by: r.wby, via: r.wvia, losses, score: lossScore(losses, coll), deletedNow: !c || c.del || c.ddel }
  }).filter((x) => x.losses.length && x.score > 0)
  return Response.json({ mode, mirrorLast, days, byDay, items, capped: rows.length >= 1500 })
}

export async function POST(req: Request) {
  const s = await effectiveSession(req)
  if (s?.r !== 'owner') return Response.json({ code: 'permission_denied', message: 'רק דן' }, { status: 403 })
  let body: { auditId?: string; action?: string }
  try { body = (await req.json()) as { auditId?: string; action?: string } } catch { return Response.json({ code: 'invalid_argument', message: 'גוף הבקשה לא JSON' }, { status: 400 }) }
  /* 🛟 סריקה / שחזור של מה שהמערכת הורידה לבד (lib/jobs/data-repair.ts) — התוצאה ב-runs/dataRepair */
  if (body.action === 'scan' || body.action === 'repair') {
    const out = await dataRepairJob(new Date().toISOString().slice(0, 10), body.action === 'repair')
    return Response.json({ ok: true, ...out })
  }
  const auditId = String(body.auditId ?? '')
  if (!/^\d+$/.test(auditId)) return Response.json({ code: 'invalid_argument', message: 'חסר auditId' }, { status: 400 })
  const [a] = await sql<{ row_id: string; data: Record<string, unknown> | null }[]>`
    select row_id, old_value->'data' as data from audit_log where id = ${auditId}::bigint and table_name = 'crm_docs'`
  if (!a?.data || typeof a.data !== 'object') return Response.json({ code: 'not_found', message: 'אין גרסה קודמת לשינוי הזה' }, { status: 404 })
  /* כתיבה מלאה לא מורידה שדות (נתונים עסקיים) — לכן "לא נמחק" נכתב במפורש */
  const data = { ...a.data, deletedAt: null, deletedBy: null, restoredAt: new Date().toISOString(), restoredFrom: auditId }
  const r = await writeDoc(a.row_id, 'set', data, { by: s.k, via: 'restore' })
  return Response.json({ ok: true, path: a.row_id, seq: r.seq })
}
