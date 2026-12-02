import { crmMode } from '@/lib/crm/store'
import { handleGreenWebhook } from '@/lib/crm/whatsapp'
import { greenApiConfig, greenEnsureWebhook, type GreenApiConfig } from '@/lib/outbox/green-api'
import { greenJournalToWebhook } from '@/lib/rules/wa-green'
import { runJob } from './run'

/**
 * סנכרון וואטסאפ (דן 2/12: "האם בנינו אוטומציה שיסתנכרן כמו שצריך?"). כל 15 דקות:
 *   1. הגדרות המופע ב-Green-API — כתובת ה-webhook וסוגי ההתראות נבדקים ומתוקנים לבד (גם בלי שמישהו פותח את המערכת).
 *   2. השלמה: ההודעות של השעה האחרונה מהיומן של Green (נכנסות + יוצאות מהטלפון) עוברות באותו מסלול של ה-webhook.
 *      הודעה שכבר נקלטה — מדולגת (לפי המזהה). כך שום הודעה לא הולכת לאיבוד כשה-webhook נפל / השרת לא ענה.
 * הנחיה 14: לא בחלק ג' המקורי — דן ביקש במפורש (2/12/26).
 */
const call = async (cfg: GreenApiConfig, method: string, fetchImpl: typeof fetch) => {
  const r = await fetchImpl(`${cfg.host}/waInstance${cfg.idInstance}/${method}/${cfg.token}?minutes=60`, { signal: AbortSignal.timeout(15000) })
  if (!r.ok) throw new Error(`Green-API ${method} ${r.status}`)
  const j = await r.json().catch(() => []); return Array.isArray(j) ? j : []
}
export async function waSyncJob(_asOf: string, opts: { now?: Date; fetchImpl?: typeof fetch } = {}) {
  return runJob('wa_sync', async () => {
    if ((await crmMode()) !== 'live') return { rowsTouched: 0, skipped: 'מצב שכפול' }
    const cfg = greenApiConfig(); if (!cfg) return { rowsTouched: 0, skipped: 'Green-API לא מוגדר' }
    const f = opts.fetchImpl ?? fetch, now = opts.now ?? new Date(), sec = process.env.GREEN_API_WEBHOOK_SECRET
    const site = (process.env.APP_BASE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : '')).replace(/\/+$/, '')
    const hook = sec && site && (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === 'production') ? await greenEnsureWebhook(cfg, site + '/api/whatsapp/green?key=' + encodeURIComponent(sec), f) : null
    const [inc, outg] = await Promise.all([call(cfg, 'lastIncomingMessages', f), call(cfg, 'lastOutgoingMessages', f)])
    let added = 0, dup = 0, skipped = 0
    /* מהישן לחדש — שהשיחה תיבנה לפי הסדר */
    for (const it of [...inc, ...outg].sort((a, b) => Number((a as { timestamp?: number }).timestamp || 0) - Number((b as { timestamp?: number }).timestamp || 0))) {
      const body = greenJournalToWebhook(it, cfg.idInstance); if (!body) { skipped++; continue }
      const r = await handleGreenWebhook(body, now) as { dup?: boolean; skipped?: string }
      if (r.skipped) skipped++; else if (r.dup) dup++; else added++
    }
    return { rowsTouched: added, detail: { incoming: inc.length, outgoing: outg.length, added, dup, skipped, webhook: hook } }
  })
}
