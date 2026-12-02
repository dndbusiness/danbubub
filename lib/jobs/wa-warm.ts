import { sql } from '@/lib/db'
import { crmMode, writeDoc } from '@/lib/crm/store'
import { sendWa } from '@/lib/crm/whatsapp'
import { stopWarm, warmSettings } from '@/lib/crm/wa-warm'
import { botCfg, isWorkHours, type BotCfg } from '@/lib/rules/wa-bot'
import { warmNext, type WarmState } from '@/lib/rules/wa-warm'
import { runJob } from './run'

/**
 * חימום לידים בוואטסאפ (דן 2/12: "הודעות חימום בוואטסאפ — רצף אוטומטי"). כל 15 דקות, רק בשעות הפעילות (הגדרות הבוט).
 * לכל ליד בחימום: ההודעה הבאה כשהגיע היום שלה, עד settings.warm.perRun הודעות בריצה (שהמספר לא ייחסם על הצפה).
 * כל שליחה דרך תיבת היוצא (הנחיה 16), מפתח כפילות לליד + הודעה — ריצה כפולה לא שולחת פעמיים.
 * הנחיה 14: הג'וב לא מופיע בחלק ג' המקורי — סטייה שדן ביקש במפורש (2/12/26), כמו attendance_watch.
 */
type Doc = Record<string, unknown>
export async function waWarmJob(_asOf: string, opts: { now?: Date } = {}) {
  return runJob('wa_warm', async () => {
    if ((await crmMode()) !== 'live') return { rowsTouched: 0, skipped: 'מצב שכפול' }
    const now = opts.now ?? new Date(), cfg = await warmSettings()
    if (!cfg.on) return { rowsTouched: 0, skipped: 'החימום כבוי (לידים ← 🔥 חימום)' }
    const [st] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`
    if (!isWorkHours(now.toISOString(), botCfg(st?.data?.waBot as Partial<BotCfg>).hours)) return { rowsTouched: 0, skipped: 'מחוץ לשעות הפעילות' }
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(now)
    const leads = await sql<{ doc_id: string; data: Doc; last_in: string | null }[]>`select l.doc_id, l.data, c.data->>'lastInAt' as last_in from crm_docs l
      left join crm_docs c on c.coll = 'waChats' and c.deleted_at is null and c.doc_id = regexp_replace(coalesce(l.data->>'phone', ''), '\\D', '', 'g')
      where l.coll = 'leads' and l.deleted_at is null and (l.data->'warm'->>'on')::boolean is true order by l.data->'warm'->>'nextAt' nulls last`
    let sent = 0, stopped = 0, failed = 0
    for (const r of leads) {
      const a = warmNext(r.data as never, today, cfg.steps, r.last_in)
      if (a.act === 'stop') { await stopWarm(r.doc_id, r.data, a.why, now, cfg); stopped++; continue }
      if (a.act !== 'send' || sent >= cfg.perRun) continue
      const res = await sendWa({ phone: String(r.data.phone ?? ''), leadId: r.doc_id, text: a.text, by: 'warm', dedup: 'warm:' + r.doc_id + ':' + a.step }, now)
      if (!res.ok && !res.dup && res.status !== 'queued') { failed++; continue }
      const w = r.data.warm as WarmState, at = now.toISOString(), log = Array.isArray(r.data.log) ? r.data.log : []
      await writeDoc('leads/' + r.doc_id, 'update', { warm: { ...w, step: a.step + 1, nextAt: a.nextAt, sent: [...(w.sent || []), { i: a.step, at }] }, updatedAt: at,
        log: [...log, { at, by: 'whatsapp', who: 'חימום', text: '🔥 הודעת חימום ' + (a.step + 1) + '/' + cfg.steps.length + ' נשלחה בוואטסאפ', auto: true }] })
      sent++
    }
    return { rowsTouched: sent + stopped, detail: { warming: leads.length, sent, stopped, failed } }
  })
}
