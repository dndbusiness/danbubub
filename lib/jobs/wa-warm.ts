import { sql } from '@/lib/db'
import { crmMode, writeDoc } from '@/lib/crm/store'
import { sendWa } from '@/lib/crm/whatsapp'
import { stopWarm, warmSettings } from '@/lib/crm/wa-warm'
import { botCfg, isWorkHours, type BotCfg } from '@/lib/rules/wa-bot'
import { DAILY, dailyCandidate, dailyCfg, dailySeq, dailyStart, naPick, newCandidate, newCfg, newInWindow, rampCap, rampCfg, runQuota, warmNext, warmText, type DailyKind, type NaCfg, type NewCfg, type RampCfg, type WarmState } from '@/lib/rules/wa-warm'
import { runJob } from './run'

/**
 * חימום לידים בוואטסאפ (דן 2/12: "הודעות חימום בוואטסאפ — רצף אוטומטי"). כל 15 דקות, רק בשעות הפעילות (הגדרות הבוט).
 * לכל ליד בחימום: ההודעה הבאה כשהגיע היום שלה, עד settings.warm.perRun הודעות בריצה (שהמספר לא ייחסם על הצפה).
 * כל שליחה דרך תיבת היוצא (הנחיה 16), מפתח כפילות לליד + הודעה — ריצה כפולה לא שולחת פעמיים.
 * הנחיה 14: הג'וב לא מופיע בחלק ג' המקורי — סטייה שדן ביקש במפורש (2/12/26), כמו attendance_watch.
 * 📵 "אין מענה" (דן 8/12): הודעה אחת ל-settings.waNa.perDay (50) לידים ביום. הבחירה נעשית ב-CRM (שם יש את הסיווג הפנימי: ⭐ → A → B → C, מהחדש לישן)
 *   כשמנהל פותח את המערכת; אם עד 12:00 אף אחד לא בחר — הג'וב בוחר לבד, מהחדש לישן (בלי הסיווג). waNa.lastDay = היום → לא בוחרים שוב.
 * 🔁 "פולו אפ" (דן 8/12): אותו דבר — settings.waFu, 20 ביום, מהחדש לישן.
 * 👋 ליד חדש (דן 8/12): כל ליד שנכנס אחרי ההפעלה (settings.waNew.since) מקבל הודעת פתיחה אחת — בין 8:00 ל-20:00 (מה שנכנס בלילה — בבוקר).
 *   לא תלוי בשעות הבוט; עד 30 בריצה. אחרי השליחה warm = "נשלחו כל ההודעות" — תשובה בשבוע הקרוב נחשבת תשובה לחימום (כן / לא / אחר).
 * 🛡️ הדרגה (דן 8/12: "בהדרגה שהחשבון לא ייחסם"): כל ההודעות האוטומטיות חולקות תקרה יומית שעולה בהדרגה (settings.waRamp),
 *   מתפזרות לאורך היום (runQuota) — הודעות פתיחה ללידים חדשים קודמות — ובין הודעה להודעה המתנה של כמה שניות.
 */
type Doc = Record<string, unknown>
const KINDS: DailyKind[] = ['na', 'fu']
const NEW_PER_RUN = 30
type Budget = { left: number; pace: () => Promise<void> }
/** כמה הודעות אוטומטיות (חימום / פתיחה / אין מענה / פולו אפ) יצאו היום (שעון ישראל) */
async function sentToday(today: string): Promise<number> {
  const [r] = await sql<{ n: number }[]>`select count(*)::int n from crm_docs where coll = 'waMsgs' and deleted_at is null and data->>'dir' = 'out' and data->>'by' like 'warm%'
    and coalesce(data->>'status', '') <> 'failed' and data->>'at' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' and ((data->>'at')::timestamptz at time zone 'Asia/Jerusalem')::date = ${today}::date`
  return r?.n ?? 0
}
export async function waWarmJob(_asOf: string, opts: { now?: Date; paceMs?: number } = {}) {
  return runJob('wa_warm', async () => {
    if ((await crmMode()) !== 'live') return { rowsTouched: 0, skipped: 'מצב שכפול' }
    const now = opts.now ?? new Date(), cfg = await warmSettings()
    const [st] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`
    const D = Object.fromEntries(KINDS.map((k) => [k, dailyCfg(k, st?.data?.[DAILY[k].key] as Partial<NaCfg>)])) as Record<DailyKind, NaCfg>
    const nw = newCfg(st?.data?.waNew as Partial<NewCfg>)
    if (!cfg.on && !KINDS.some((k) => D[k].on) && !nw.on) return { rowsTouched: 0, skipped: 'החימום כבוי (לידים ← 🔥 חימום)' }
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(now)
    const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now).split(':').map(Number)
    const hour = hm[0]!, nowMin = hm[0]! * 60 + hm[1]!
    /* 🛡️ הדרגה: התקרה של היום, מה שכבר יצא, והחלק של הריצה הזו */
    const ramp = rampCfg(st?.data?.waRamp as Partial<RampCfg>)
    if (ramp.on && !ramp.since) { ramp.since = today; await writeDoc('settings/main', 'update', { waRamp: { ...ramp } }) }
    const cap = rampCap(ramp, today), sent0 = ramp.on ? await sentToday(today) : 0
    const paceMs = opts.paceMs ?? 1500
    const budget: Budget = { left: runQuota(cap, sent0, nowMin, nw.to), pace: () => new Promise((r) => setTimeout(r, paceMs ? paceMs + Math.floor(Math.random() * paceMs) : 0)) }
    const rampInfo = { cap: Number.isFinite(cap) ? cap : null, sentToday: sent0, quota: Number.isFinite(budget.left) ? budget.left : null }
    /* 👋 ליד חדש — לפי החלון של ההודעה (8:00–20:00), לא לפי שעות הבוט; קודם לכל השאר */
    const welcomed = nw.on && newInWindow(now.toISOString(), nw) ? await newLeadsSend(nw, now, budget) : { sent: 0, failed: 0 }
    if (!isWorkHours(now.toISOString(), botCfg(st?.data?.waBot as Partial<BotCfg>).hours)) return { rowsTouched: welcomed.sent, skipped: welcomed.sent ? undefined : 'מחוץ לשעות הפעילות', detail: { welcomed: welcomed.sent, ramp: rampInfo } }
    /* הבחירה היומית בשרת — לא יותר ממה שאפשר לשלוח היום (התקרה פחות מה שיצא ומה שכבר ממתין) */
    const picked: Record<string, number> = {}
    const [pend] = await sql<{ n: number }[]>`select count(*)::int n from crm_docs where coll = 'leads' and deleted_at is null and (data->'warm'->>'on')::boolean is true and coalesce(data->'warm'->>'nextAt', '') <= ${today}`
    let room = Number.isFinite(cap) ? Math.max(0, cap - sent0 - (pend?.n ?? 0)) : Number.POSITIVE_INFINITY
    for (const k of KINDS) if (D[k].on && D[k].lastDay !== today && hour >= 12) { picked[k] = await dailyPickServer(k, { ...D[k], perDay: Math.min(D[k].perDay, room) }, today, now); room -= picked[k] }
    const leads = await sql<{ doc_id: string; data: Doc; last_in: string | null }[]>`select l.doc_id, l.data, c.data->>'lastInAt' as last_in from crm_docs l
      left join crm_docs c on c.coll = 'waChats' and c.deleted_at is null and c.doc_id = regexp_replace(coalesce(l.data->>'phone', ''), '\\D', '', 'g')
      where l.coll = 'leads' and l.deleted_at is null and (l.data->'warm'->>'on')::boolean is true order by l.data->'warm'->>'nextAt' nulls last`
    let sent = 0, stopped = 0, failed = 0
    for (const r of leads) {
      const kind = dailySeq(r.data.warm as WarmState)
      if (kind ? !D[kind].on : !cfg.on) continue
      const a = warmNext(r.data as never, today, kind ? [{ day: 0, text: D[kind].text }] : cfg.steps, r.last_in)
      if (a.act === 'stop') { await stopWarm(r.doc_id, r.data, a.why, now, cfg); stopped++; continue }
      if (a.act !== 'send' || sent >= cfg.perRun || budget.left <= 0) continue
      if (sent) await budget.pace()
      const res = await sendWa({ phone: String(r.data.phone ?? ''), leadId: r.doc_id, text: a.text, by: 'warm', dedup: (kind ? kind + ':' : 'warm:') + r.doc_id + ':' + a.step }, now)
      if (!res.ok && !res.dup && res.status !== 'queued') { failed++; continue }
      budget.left--
      const w = r.data.warm as WarmState, at = now.toISOString(), log = Array.isArray(r.data.log) ? r.data.log : []
      await writeDoc('leads/' + r.doc_id, 'update', { warm: { ...w, step: a.step + 1, nextAt: a.nextAt, sent: [...(w.sent || []), { i: a.step, at }] }, updatedAt: at,
        ...(kind ? { waSent: { ...((r.data.waSent as Doc) || {}), [kind]: at } } : {}),
        log: [...log, { at, by: 'whatsapp', who: 'חימום', text: kind ? (kind === 'na' ? '📵' : '🔁') + ' הודעת "' + DAILY[kind].label + '" נשלחה בוואטסאפ' : '🔥 הודעת חימום ' + (a.step + 1) + '/' + cfg.steps.length + ' נשלחה בוואטסאפ', auto: true }] })
      sent++
    }
    return { rowsTouched: sent + stopped + welcomed.sent + Object.values(picked).reduce((x, y) => x + y, 0), detail: { warming: leads.length, sent, stopped, failed, picked, welcomed: welcomed.sent, welcomeFailed: welcomed.failed, ramp: rampInfo } }
  })
}

/** אף מנהל לא פתח את ה-CRM עד 12:00 — בוחרים לבד, מהחדש לישן (הסיווג הפנימי מחושב רק ב-CRM) */
async function dailyPickServer(kind: DailyKind, c: NaCfg, today: string, now: Date): Promise<number> {
  const rows = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'leads' and deleted_at is null and data->>'stage' = ${DAILY[kind].stage}`
  const pick = naPick(rows.map((r) => ({ id: r.doc_id, createdAt: String(r.data.createdAt ?? ''), data: r.data })).filter((r) => dailyCandidate(kind, r.data as never)), c.perDay)
  const at = now.toISOString()
  for (const r of pick) { const log = Array.isArray(r.data.log) ? r.data.log : []
    await writeDoc('leads/' + r.id, 'update', { warm: dailyStart(kind, today), updatedAt: at, log: [...log, { at, by: 'whatsapp', who: 'חימום', text: (kind === 'na' ? '📵' : '🔁') + ' נבחר להודעת "' + DAILY[kind].label + '" היומית (אוטומטית, מהחדש לישן)', auto: true }] }) }
  await writeDoc('settings/main', 'update', { [DAILY[kind].key]: { ...c, lastDay: today, lastBy: 'server', lastN: pick.length } })
  return pick.length
}

/** 👋 הודעת פתיחה לכל ליד חדש — פעם אחת. נשמר כ"חימום שהסתיים", כך שתשובה (כן / לא / אחר) מטופלת כמו בחימום */
async function newLeadsSend(c: NewCfg, now: Date, budget: Budget): Promise<{ sent: number; failed: number }> {
  if (!c.since) return { sent: 0, failed: 0 }
  const rows = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'leads' and deleted_at is null and data->>'createdAt' >= ${c.since}
    and (data->'waSent'->>'new') is null order by data->>'createdAt' limit 200`
  let sent = 0, failed = 0
  for (const r of rows) {
    if (sent >= NEW_PER_RUN || budget.left <= 0) break
    if (!newCandidate(r.data as never, c)) continue
    if (sent) await budget.pace()
    const res = await sendWa({ phone: String(r.data.phone ?? ''), leadId: r.doc_id, text: warmText({ day: 0, text: c.text }, String(r.data.name ?? '')), by: 'warm-new', dedup: 'new:' + r.doc_id }, now)
    if (!res.ok && !res.dup && res.status !== 'queued') { failed++; continue }
    budget.left--
    const at = now.toISOString(), log = Array.isArray(r.data.log) ? r.data.log : []
    await writeDoc('leads/' + r.doc_id, 'update', { waSent: { ...((r.data.waSent as Doc) || {}), new: at }, updatedAt: at,
      warm: { on: false, seq: 'new', startedAt: at.slice(0, 10), step: 1, nextAt: null, sent: [{ i: 0, at }], stopWhy: 'done', stoppedAt: at },
      log: [...log, { at, by: 'whatsapp', who: 'חימום', text: '👋 הודעת פתיחה לליד חדש נשלחה בוואטסאפ', auto: true }] })
    sent++
  }
  return { sent, failed }
}
