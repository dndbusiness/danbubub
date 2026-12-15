/**
 * WISE — הקמת מתעניין (lib/rules/wise-push.ts). רק התחבורה; התור, ה-retry והלוג ב-lib/jobs/outbox.ts (הנחיה 16).
 * המפתח (WISE_API_TOKEN) — רק בסביבת השרת. לא בקוד, לא בדף ולא בצ׳אט.
 */
import { WISE_ADD_URL, parseWiseReply, wisePermanent, type WiseFields } from '@/lib/rules/wise-push'
import { PermanentSendError } from '@/lib/outbox/slng'

export interface WiseConfig { url: string; token: string }
// https בלבד; http רק לשרת מקומי (בדיקות)
const safeUrl = (u: string) => /^(?:https:\/\/|http:\/\/(?:127\.0\.0\.1|localhost)[:/])/.test(u)

export function wiseConfig(env: Record<string, string | undefined> = process.env): WiseConfig | null {
  const token = (env.WISE_API_TOKEN || '').trim(), url = (env.WISE_API_URL || WISE_ADD_URL).trim()
  return token && safeUrl(url) ? { url, token } : null
}

/** שליחה אחת. הצלחה = ההודעה של WISE; כישלון זורק (PermanentSendError — בלי retry) */
export async function sendWise(cfg: WiseConfig, f: WiseFields, fetchImpl: typeof fetch = fetch): Promise<string> {
  const body = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][])
  const r = await fetchImpl(cfg.url, { method: 'POST', headers: { TOKEN: cfg.token, 'content-type': 'application/x-www-form-urlencoded' }, body: body.toString(), signal: AbortSignal.timeout(20000) })
  const text = await r.text(), x = parseWiseReply(text, r.status)
  if (x.ok) return 'wise:' + x.message
  if (wisePermanent(x.message, r.status)) throw new PermanentSendError('WISE דחה את המפתח (WISE_API_TOKEN) — ' + x.message)
  throw new Error('WISE: ' + x.message)
}
