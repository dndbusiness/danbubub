import { NextResponse } from 'next/server'
import { effectiveSession } from '@/lib/crm/auth'
import { checkApprovalCode, guardEnabled } from '@/lib/crm/guard-code'
import { webhookSecrets } from '@/lib/crm/voicenter-http'

export const dynamic = 'force-dynamic'

/**
 * 📋 "העתק כתובת CDR" (דן 26/12): VOICENTER_WEBHOOK_SECRET מסומן Sensitive ב-Vercel — דן לא יכול לקרוא אותו שם,
 * ולכן לא יכול להדביק בוויאסנטר את הכתובת עם המפתח. כאן — רק לבעלים, ורק עם קוד האישור (נבדק בשרת), הכתובת המלאה חוזרת לדף,
 * והדף מעתיק אותה ללוח בלי להציג אותה. המפתח לא נרשם ביומן ולא נשמר — ביומן רק מי ומתי. המפתח והכתובות הקיימות לא משתנים.
 */
const deny = (status: number, code: string, message: string) => NextResponse.json({ ok: false, code, message }, { status, headers: { 'cache-control': 'no-store' } })

export async function POST(req: Request) {
  const s = await effectiveSession(req)
  if (!s || s.r !== 'owner') return deny(403, 'permission_denied', 'רק לדן')
  /* בייצור — רק כשקוד האישור מוגדר. בלי CRM_GUARD_HASH (פיתוח / בדיקות) השומר כבוי, כמו בכל השאר */
  if (!guardEnabled() && process.env.NODE_ENV === 'production') return deny(503, 'failed_precondition', 'קוד האישור לא מוגדר בשרת')
  const code = req.headers.get('x-crm-approve-code')
  if (guardEnabled()) {
    if (!code) return deny(403, 'approval_required', 'נדרש קוד אישור')
    const r = await checkApprovalCode(s.k, code)
    if (!r.ok) return deny(r.code === 'approval_locked' ? 429 : 403, r.code, r.message)
  }
  const key = webhookSecrets()[0]
  if (!key) return deny(503, 'failed_precondition', 'VOICENTER_WEBHOOK_SECRET לא מוגדר בשרת')
  const base = (process.env.APP_BASE_URL || new URL(req.url).origin).replace(/\/+$/, '')
  /* דן 31/12: גם כתובת החלון הקופץ (תוסף Chrome של וויאסנטר) — אותו מפתח, אותו שער. ?kind=popup */
  const kind = new URL(req.url).searchParams.get('kind') === 'popup' ? 'popup' : 'cdr'
  console.info(JSON.stringify({ route: 'voicenter/cdr-url', kind, by: s.k, at: new Date().toISOString() }))
  return NextResponse.json({ ok: true, kind, url: base + '/api/voicenter/' + kind + '?key=' + encodeURIComponent(key) }, { headers: { 'cache-control': 'no-store' } })
}
