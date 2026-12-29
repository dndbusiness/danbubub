/**
 * WISE ← מהמערכת (דן 15/12): ליד / לקוח → מתעניין חדש ב-WISE. פעם אחת לכל כרטיס (dedup), דרך תיבת היוצא.
 * הסטטוס נשמר בכרטיס: wise = { at, by, status: sent|queued|failed, error? }; בלקוח גם wiseUpdated = true.
 */
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { flushOutbox } from '@/lib/jobs/outbox'
import { wiseConfig } from '@/lib/outbox/wise'
import { wiseAutoSkip, wiseFields, wiseMissing } from '@/lib/rules/wise-push'

type Doc = Record<string, unknown>
async function docById(coll: string, id: string): Promise<Doc | null> {
  const [r] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = ${coll} and doc_id = ${id} and deleted_at is null`
  return r ? r.data : null
}

/** הערוץ 'wise' בתור היציאה (db/schema/022_outbox_wise.sql) — אם המסד עוד לא עודכן, מרחיבים פעם אחת. לא הרסני */
let ensured: Promise<void> | null = null
export function ensureWiseChannel(): Promise<void> {
  return (ensured ??= (async () => {
    const [c] = await sql<{ def: string }[]>`select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'outbox_channel_check'`
    if (c && /'wise'/.test(c.def)) return
    await sql.begin(async (tx) => {
      await tx`alter table outbox drop constraint if exists outbox_channel_check`
      await tx`alter table outbox add constraint outbox_channel_check check (channel in ('email', 'whatsapp', 'calendar', 'drive', 'sheets', 'gmail_forward', 'sms', 'wise'))`
    })
    console.info(JSON.stringify({ wise: 'outbox_channel_added' }))
  })().catch((e) => { ensured = null; throw e }))
}

export interface WisePushResult { ok: boolean; status?: 'sent' | 'queued' | 'failed' | 'dup' | 'skipped'; error?: string; at?: string }

export async function pushToWise(kind: 'lead' | 'client', id: string, by: string, now: Date, opt: { again?: boolean; auto?: boolean; settings?: { wiseQuickSend?: unknown } } = {}): Promise<WisePushResult> {
  /* דן 28/12: שליחה אוטומטית של הלוואה מהירה — נעצרת (לפני כל בדיקה אחרת: שום שורה בתיבת היוצא, שום כתיבה בכרטיס) */
  if (opt.auto && kind === 'client') { const d0 = await docById('clients', id); if (d0 && wiseAutoSkip(d0 as never, opt.settings)) return { ok: false, status: 'skipped', error: 'הלוואה מהירה — לא נשלחת ל-WISE אוטומטית (הגדרות ← WISE)' } }
  if (!wiseConfig()) return { ok: false, error: 'WISE לא מחובר בשרת — חסר WISE_API_TOKEN (המפתח מ-WISE ← פרופיל ← Api)' }
  const coll = kind === 'lead' ? 'leads' : 'clients', d = await docById(coll, id)
  if (!d || d.deletedAt) return { ok: false, error: 'הכרטיס לא נמצא' }
  const f = wiseFields(d as never); if (!f) return { ok: false, error: 'חסר ' + wiseMissing(d as never).join(' ו') + ' — WISE צריך שם ונייד' }
  const prev = d.wise as { status?: string; at?: string } | undefined
  if (prev && prev.status === 'sent' && !opt.again) return { ok: true, status: 'dup', at: prev.at }
  await ensureWiseChannel()
  /* אותו כרטיס פעם אחת; "שלח שוב" — מפתח חדש לכל יום, כך שלחיצה כפולה באותו יום לא יוצרת שני מתעניינים */
  const key = 'wise:' + coll + ':' + id + (opt.again ? ':' + now.toISOString().slice(0, 10) : '')
  const [ins] = await sql<{ id: string }[]>`insert into outbox (channel, target, subject, body, payload, dedup_key)
    values ('wise', ${f.phonenayad}, ${'WISE · מתעניין חדש'}, ${f.name}, ${sql.json({ fields: f, kind, id } as never)}, ${key})
    on conflict (dedup_key) where dedup_key is not null and deleted_at is null do nothing returning id`
  let outId = ins?.id
  if (!outId) { const [o] = await sql<{ id: string }[]>`select id from outbox where dedup_key = ${key} and deleted_at is null`; outId = o?.id }
  if (!outId) return { ok: false, error: 'לא נכנס לתור' }
  await flushOutbox({ ids: [outId] }).catch((e) => console.error('outbox:', (e as Error).message))
  const [r] = await sql<{ status: string; last_error: string | null }[]>`select status, last_error from outbox where id = ${outId}`
  const st = r?.status === 'sent' ? 'sent' : r?.status === 'failed' ? 'failed' : 'queued', at = now.toISOString()
  const rec = { at, by, status: st, outboxId: outId, ...(r?.last_error && st !== 'sent' ? { error: r.last_error } : {}) }
  const log = [{ at, by, text: st === 'sent' ? '↗ נשלח ל-WISE כמתעניין' : st === 'queued' ? '↗ WISE: ממתין בתור — ננסה שוב אוטומטית' : '✕ WISE: לא נשלח — ' + (r?.last_error || ''), auto: true, ref: 'wise:' + outId }, ...((d.log as Doc[]) ?? [])].slice(0, 300)
  await writeDoc(coll + '/' + id, 'update', { wise: rec, ...(kind === 'client' && st === 'sent' ? { wiseUpdated: true } : {}), log, updatedAt: at })
  return st === 'sent' ? { ok: true, status: 'sent', at } : { ok: false, status: st, error: r?.last_error || 'ממתין בתור — ננסה שוב אוטומטית' }
}

/** מצב החיבור להגדרות (בלי המפתח) */
export async function wiseStatus(): Promise<{ configured: boolean; sent7: number; failed7: number; last: { at: string; status: string; error: string | null } | null }> {
  const configured = !!wiseConfig()
  try {
    const [n] = await sql<{ sent: number; failed: number }[]>`select count(*) filter (where status = 'sent')::int as sent, count(*) filter (where status = 'failed')::int as failed
      from outbox where channel = 'wise' and deleted_at is null and created_at > now() - interval '7 days'`
    const [l] = await sql<{ at: string; status: string; error: string | null }[]>`select created_at::text as at, status, last_error as error from outbox where channel = 'wise' and deleted_at is null order by created_at desc limit 1`
    return { configured, sent7: n?.sent ?? 0, failed7: n?.failed ?? 0, last: l ?? null }
  } catch { return { configured, sent7: 0, failed7: 0, last: null } }
}
