/**
 * קוד האישור לשינויים שמוחקים / מחליפים תוכן (דן 17/12). הקוד עצמו לא נשמר בשום מקום — רק גיבוב scrypt עם מלח
 * במשתנה הסביבה CRM_GUARD_HASH ("scrypt:<salt hex>:<hash hex>"). בלי המשתנה — השומר כבוי (פיתוח / בדיקות).
 * קוד נכון → אישור חתום ל-3 דקות (לפעולה אחת עם כמה כתיבות: העברה בין חברות, "כולן") · 5 שגויים ברצף → נעילה לרבע שעה (settings, עובד ב-serverless).
 */
import { createHmac, scryptSync, timingSafeEqual } from 'node:crypto'
import { sql } from '@/lib/db'

export const APPROVE_TTL_MS = 3 * 60 * 1000
const MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000

function parsed(): { salt: Buffer; hash: Buffer } | null {
  const v = (process.env.CRM_GUARD_HASH ?? '').trim(), m = /^scrypt:([0-9a-f]{16,}):([0-9a-f]{64})$/i.exec(v)
  return m ? { salt: Buffer.from(m[1]!, 'hex'), hash: Buffer.from(m[2]!, 'hex') } : null
}
export const guardEnabled = () => Boolean(parsed())

const sign = (key: Buffer, who: string, until: number) => createHmac('sha256', key).update(`approve:${who}:${until}`).digest('hex').slice(0, 40)
export function approveToken(who: string, now = Date.now()): string { const p = parsed()!; const until = now + APPROVE_TTL_MS; return until + '.' + sign(p.hash, who, until) }
export function tokenValid(token: string | null | undefined, who: string, now = Date.now()): boolean {
  const p = parsed(); if (!p || !token) return false
  const [u, s] = String(token).split('.'), until = Number(u)
  if (!until || until <= now || until > now + APPROVE_TTL_MS + 5000 || !s) return false
  const a = Buffer.from(sign(p.hash, who, until)), b = Buffer.from(s)
  return a.length === b.length && timingSafeEqual(a, b)
}

export type CodeResult = { ok: true; token: string } | { ok: false; code: 'approval_denied' | 'approval_locked'; message: string }
export async function checkApprovalCode(who: string, code: string, now = Date.now()): Promise<CodeResult> {
  const p = parsed(); if (!p) return { ok: true, token: '' }
  const failKey = 'crm_guard_fail_' + who.slice(0, 40)
  const [f] = await sql<{ value: { count?: number; lockedUntil?: number } | null }[]>`select value from settings where key = ${failKey}`
  const fails = f?.value ?? {}
  if ((fails.lockedUntil ?? 0) > now) return { ok: false, code: 'approval_locked', message: `יותר מדי ניסיונות — נסו שוב בעוד ${Math.ceil(((fails.lockedUntil ?? 0) - now) / 60000)} דק׳` }
  const c = String(code ?? '').trim(), good = /^\d{4,12}$/.test(c) && timingSafeEqual(scryptSync(c, p.salt, 32), p.hash)
  if (!good) {
    const count = (fails.count ?? 0) + 1, value = count >= MAX_FAILS ? { count: 0, lockedUntil: now + LOCK_MS } : { count }
    await sql`insert into settings (key, value, description) values (${failKey}, ${sql.json(value)}, 'ניסיונות שגויים של קוד אישור')
              on conflict (key) do update set value = excluded.value, updated_at = now()`
    return { ok: false, code: count >= MAX_FAILS ? 'approval_locked' : 'approval_denied', message: count >= MAX_FAILS ? 'יותר מדי ניסיונות — נעול לרבע שעה' : 'קוד שגוי' }
  }
  if (fails.count) await sql`update settings set value = ${sql.json({ count: 0 })}, updated_at = now() where key = ${failKey}`
  return { ok: true, token: approveToken(who, now) }
}
