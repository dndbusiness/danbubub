import { NextResponse } from 'next/server'
import { withDeadline } from '@/lib/db'
import { ApprovalRequired, writeDoc, type WriteOp } from '@/lib/crm/store'
import { checkApprovalCode, guardEnabled, tokenValid } from '@/lib/crm/guard-code'
import { parsePath } from '@/lib/crm/docs.js'
import { canWrite, crmSettings, effectiveSession, guardPerms, restoreSecrets, sessionPerms } from '@/lib/crm/auth'

export const dynamic = 'force-dynamic'

/** כתיבת מסמך CRM: set / update / delete (מחיקה = deleted_at, הנחיה 4). רק מה שהתפקיד רשאי לכתוב. */
async function handle(req: Request) {
  let body: { path?: string; op?: WriteOp; data?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ code: 'invalid_argument', message: 'גוף הבקשה לא JSON' }, { status: 400 }) }
  if (!body.path || !['set', 'update', 'delete'].includes(String(body.op))) return NextResponse.json({ code: 'invalid_argument', message: 'חסר path או op' }, { status: 400 })
  const p = parsePath(body.path)
  if (!p) return NextResponse.json({ code: 'invalid_argument', message: 'נתיב לא חוקי' }, { status: 400 })
  const s = await effectiveSession(req)
  const stored = s && s.r !== 'owner' ? await crmSettings() : null
  if (!canWrite(s, p[0], s ? sessionPerms(s, stored) : null)) return NextResponse.json({ code: s ? 'permission_denied' : 'unauthenticated', message: s ? 'אין הרשאה לכתוב כאן' : 'צריך להיכנס' }, { status: s ? 403 : 401 })
  let data = body.data
  // הגיבובים לא יצאו לדפדפן — מחזירים אותם לפני השמירה, כדי שכתיבה של ההגדרות לא תמחק סיסמאות
  if (p[0] === 'settings' && p[1] === 'main' && data && typeof data === 'object') {
    if (s!.r === 'center') return NextResponse.json({ code: 'permission_denied', message: 'אין הרשאה לשנות הגדרות' }, { status: 403 })
    const cur = stored ?? await crmSettings()
    data = guardPerms(restoreSecrets(data as Record<string, unknown>, cur), cur, s!)
  }
  /* דן 17/12: מחיקה / שינוי תוכן של לקוח, ליד או כסף — רק עם קוד אישור (x-crm-approve-code), או אישור חתום מהדקות האחרונות (x-crm-approve-token).
     הכותרת x-crm-keeper היא רק תווית ביומן — אפשר לזייף אותה, ולכן היא לא פוטרת מהשומר */
  const keeper = Boolean(req.headers.get('x-crm-keeper') || req.headers.get('x-gh-oidc'))
  let approved = false, token: string | undefined
  if (guardEnabled()) {
    const code = req.headers.get('x-crm-approve-code')
    if (code) { const r = await checkApprovalCode(s!.k, code); if (!r.ok) return NextResponse.json({ code: r.code, message: r.message }, { status: r.code === 'approval_locked' ? 429 : 403 }); approved = true; token = r.token }
    else approved = tokenValid(req.headers.get('x-crm-approve-token'), s!.k)
  }
  try {
    const r = await writeDoc(body.path, body.op as WriteOp, data, { by: s!.k, via: keeper ? 'keeper' : approved ? 'page+approved' : 'page', guard: guardEnabled(), approved, page: true })
    return NextResponse.json(token ? { ...r, approveToken: token } : r)
  } catch (e) {
    if (e instanceof ApprovalRequired) return NextResponse.json({ code: 'approval_required', message: e.message, reasons: e.reasons }, { status: 409 })
    const code = (e as { code?: string }).code
    return NextResponse.json({ code: code === 'invalid_argument' ? code : 'upstream_error', message: (e as Error).message }, { status: code === 'invalid_argument' ? 400 : 500 })
  }
}

/** 27/12 ("שמירות שנתקעות"): תשובה תוך 45 שנ׳ — לא 300 שנ׳ של Vercel. נתקע → 503 עם הסבר, והדף מציג "נכשלה — נסה שוב" (lib/db.ts withDeadline) */
export async function POST(req: Request) {
  try { return await withDeadline(handle(req), 45_000, 'write') }
  catch (e) {
    if ((e as { code?: string }).code !== 'db_timeout') throw e
    return NextResponse.json({ code: 'unavailable', message: (e as Error).message }, { status: 503 })
  }
}
