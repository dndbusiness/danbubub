import { sql } from '@/lib/db'
import { nextAttemptDelayMinutes, type OutboxRow } from '@/lib/rules/notifications'
import { greenApiConfig, sendWhatsApp, type GreenApiConfig } from '@/lib/outbox/green-api'
import { sendMail } from '@/lib/google/gmail'
import { googleAccessToken, googleIntegration, hasScope } from '@/lib/google/store'
import { upsertEvent } from '@/lib/google/calendar'
import type { CalendarPayload } from './calendar-sync'
import { readFile } from 'node:fs/promises'
import { readStoredFile } from '@/lib/files'
import { sendSlng, slngConfig, type SmsPayload } from '@/lib/outbox/slng'
import { waConfig } from '@/lib/rules/wa-cloud'
import { sendWaCloud, type WaOutPayload } from '@/lib/outbox/wa-cloud'
import { sendWise, wiseConfig } from '@/lib/outbox/wise'
import type { WiseFields } from '@/lib/rules/wise-push'

/**
 * ADDENDUM הנחיה 16 — "כל יציאה החוצה עוברת דרך outbox עם retry ולוג".
 * enqueue כותב; flush שולח. וואטסאפ דרך Green-API (SPEC §9 שלב 5). מייל — עד
 * שכבת Google (ב.1, אחרי שלב 5) נשאר pending ולא נספר כניסיון.
 */
export async function enqueueOutbox(rows: OutboxRow[], refs: { alertId?: string; taskId?: string } = {}): Promise<number> {
  let n = 0
  for (const r of rows) {
    const res = await sql`
      insert into outbox (channel, target, subject, body, dedup_key, alert_id, task_id)
      values (${r.channel}, ${r.target}, ${r.subject}, ${r.body}, ${r.dedupKey}, ${refs.alertId ?? null}, ${refs.taskId ?? null})
      on conflict (dedup_key) where dedup_key is not null and deleted_at is null do nothing`
    n += res.count
  }
  return n
}

export interface FlushResult { sent: number; failed: number; waiting: number; noTransport: string[] }

/**
 * אירועי יומן שממתינים ותאריכם עבר — מבוטלים (calendarExpired). רץ לפני כל שליחה וב-calendar_sync,
 * כך שגם חודשים בלי חיבור לגוגל לא מצטברים, ולא תופסים מקום מ-50 השורות של כל ריצה.
 */
export async function cancelExpiredCalendar(today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())): Promise<number> {
  const r = await sql`
    update outbox set status = 'cancelled', last_error = ${'תאריך האירוע עבר — לא נשלח ליומן'}
    where channel = 'calendar' and status = 'pending' and deleted_at is null and payload->'event'->>'date' < ${today}`
  return r.count
}

/** ids — רק השורות האלה (שליחה מיידית מהמסך, בלי לחכות מאחורי 50 שורות ממתינות) */
export async function flushOutbox(opts: { whatsapp?: GreenApiConfig | null; fetchImpl?: typeof fetch; ids?: string[] } = {}): Promise<FlushResult> {
  /* וואטסאפ: ה-Cloud API הרשמי כשמוגדר (WA_CLOUD_TOKEN + WA_PHONE_NUMBER_ID); אחרת Green-API כמו קודם */
  const cloud = opts.whatsapp === undefined ? waConfig() : null, wa = opts.whatsapp === undefined ? greenApiConfig() : opts.whatsapp, sms = slngConfig(), wise = wiseConfig()
  await cancelExpiredCalendar()
  const pending = await sql<{ id: string; channel: string; target: string; subject: string | null; body: string; payload: ({ pdfPath?: string; fileId?: string; fileName?: string } & Partial<CalendarPayload>) | null; attempts: number; max_attempts: number }[]>`
    select id, channel, target, subject, body, payload, attempts, max_attempts from outbox
    where status = 'pending' and deleted_at is null and next_attempt_at <= now() ${opts.ids ? sql`and id = any(${opts.ids})` : sql``}
    order by created_at limit 50`
  const out: FlushResult = { sent: 0, failed: 0, waiting: 0, noTransport: [] }
  // מייל דרך Gmail של דן (ב.1) — רק אם מחובר עם gmail.send.
  const google = pending.some((r) => r.channel === 'email' || r.channel === 'calendar') ? await googleIntegration() : null
  const canMail = hasScope(google, 'https://www.googleapis.com/auth/gmail.send')
  const canCalendar = hasScope(google, 'https://www.googleapis.com/auth/calendar.events')
  for (const row of pending) {
    if (row.channel === 'sms' && !sms) { out.waiting++; if (!out.noTransport.includes('sms')) out.noTransport.push('sms'); continue }
    if (row.channel === 'whatsapp' && !wa && !cloud) { out.waiting++; if (!out.noTransport.includes('whatsapp')) out.noTransport.push('whatsapp'); continue }
    if (row.channel === 'email' && !canMail) { out.waiting++; if (!out.noTransport.includes('email')) out.noTransport.push('email'); continue }
    if (row.channel === 'calendar' && !canCalendar) { out.waiting++; if (!out.noTransport.includes('calendar')) out.noTransport.push('calendar'); continue }
    if (row.channel === 'wise' && !wise) { out.waiting++; if (!out.noTransport.includes('wise')) out.noTransport.push('wise'); continue }
    if (!['whatsapp', 'email', 'calendar', 'sms', 'wise'].includes(row.channel)) { out.waiting++; if (!out.noTransport.includes(row.channel)) out.noTransport.push(row.channel); continue }
    try {
      let id: string
      if (row.channel === 'whatsapp') id = cloud ? await sendWaCloud(cloud, row.target, row.body, row.payload as WaOutPayload | null, opts.fetchImpl) : await sendWhatsApp(wa!, row.target, row.body, opts.fetchImpl)
      else if (row.channel === 'sms') id = await sendSlng(sms!, row.payload as unknown as SmsPayload, opts.fetchImpl)
      else if (row.channel === 'wise') id = await sendWise(wise!, (row.payload as unknown as { fields: WiseFields }).fields, opts.fetchImpl)
      else if (row.channel === 'calendar') {
        // ב.2 — אירוע לכל יומן ברשימה (ראשי של הר-אל + אישי של דן, ב.1). upsert לפי rule_key.
        const p = row.payload as CalendarPayload
        const token = await googleAccessToken()
        const results: string[] = []
        for (const cal of p.calendarIds) results.push(`${cal}:${await upsertEvent(token, cal, p.event, p.fingerprint, opts.fetchImpl)}`)
        id = results.join(',')
      } else {
        // קובץ מצורף: מהמסד (fileId — שורד בשרת מנוהל), ורק כגיבוי מנתיב מקומי (שרת אחד עם דיסק)
        const stored = row.payload?.fileId ? await readStoredFile(row.payload.fileId) : null
        if (row.payload?.fileId && !stored) throw new Error('הקובץ המצורף לא נמצא במסד')
        const attachments = stored ? [{ fileName: row.payload?.fileName ?? stored.name, mimeType: stored.mime, content: stored.bytes }]
          : row.payload?.pdfPath ? [{ fileName: row.payload.fileName ?? 'report.pdf', mimeType: 'application/pdf', content: await readFile(row.payload.pdfPath) }] : []
        id = await sendMail(await googleAccessToken(), { to: row.target.split(',').map((t) => t.trim()), subject: row.subject ?? 'הר-אל', html: row.body, attachments }, opts.fetchImpl)
      }
      await sql`update outbox set status = 'sent', sent_at = now(), attempts = attempts + 1, payload = ${sql.json({ ...(row.payload ?? {}), messageId: id } as never)} where id = ${row.id}`
      out.sent++
    } catch (e) {
      const attempts = row.attempts + 1
      // הגדרה חסרה אצל הספק (שולח לא מאושר, סיסמה שגויה) — ניסיון חוזר לא יעזור
      const dead = attempts >= row.max_attempts || (e as { permanent?: boolean }).permanent === true
      await sql`
        update outbox set attempts = ${attempts}, last_error = ${(e as Error).message}, status = ${dead ? 'failed' : 'pending'},
          next_attempt_at = now() + (${nextAttemptDelayMinutes(attempts)}::int * interval '1 minute')
        where id = ${row.id}`
      out.failed++
    }
  }
  return out
}
