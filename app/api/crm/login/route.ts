import { NextResponse } from 'next/server'
import { crmSettings, gateCookie, lockConfigured, sessionCookie, throttle, verifyLogin, EDITION_DENIED } from '@/lib/crm/auth'
import { ensureMember } from '@/lib/crm/store'

export const dynamic = 'force-dynamic'

/**
 * כניסה אישית: שם משתמש + סיסמה (או רק סיסמה — דן). הבדיקה כאן, מול הגיבובים השמורים,
 * והתשובה היא עוגייה חתומה. הסיסמה לא נשמרת ולא נכתבת ללוג.
 */
export async function POST(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0]?.trim() || 'local'
  const wait = throttle(ip)
  if (wait) return NextResponse.json({ code: 'rate_limited', message: `יותר מדי ניסיונות — נסו בעוד ${wait} שניות` }, { status: 429 })
  let body: { username?: string; password?: string }
  try { body = await req.json() } catch { return NextResponse.json({ code: 'invalid_argument', message: 'גוף הבקשה לא JSON' }, { status: 400 }) }
  const settings = await crmSettings()
  if (!lockConfigured(settings) && !body.username) return NextResponse.json({ code: 'failed_precondition', message: 'עוד לא הוגדרה סיסמה' }, { status: 412 })
  const s = verifyLogin(settings, String(body.username ?? ''), String(body.password ?? ''))
  throttle(ip, !!s)
  if (!s) {
    /* הסיסמה נכונה אבל המשתמש לא שייך למערכת הזו (אביב בראשית אחרי המעבר / עובד אחר במערכת השקעות) */
    const any = verifyLogin(settings, String(body.username ?? ''), String(body.password ?? ''), Date.now(), null)
    /* מערכת חדשה (השקעות) שעוד לא נטען אליה קובץ — אין משתמשים בכלל. לא מגלה מי קיים, רק שהמערכת ריקה */
    const empty = !!body.username && !(settings.users ?? []).length
    return NextResponse.json({ code: 'unauthenticated', message: any ? EDITION_DENIED() : empty ? 'במערכת הזו עוד אין משתמשים — דן צריך להיכנס ולטעון את קובץ ההשקעות (docs/INVEST.md, שלב 6), או להוסיף משתמש בהגדרות' : 'שם משתמש או סיסמה שגויים' }, { status: any ? 403 : 401 })
  }
  /* עובד בלי חבר צוות — נוצר עכשיו, כדי שיופיע בשמו (S.me) ולא כדן. כשל כאן לא חוסם כניסה. */
  await ensureMember(s).catch(() => {})
  const res = NextResponse.json({ key: s.k, role: s.r, divs: s.d, label: s.l })
  const secure = new URL(req.url).protocol === 'https:', gc = s.r === 'owner' ? await gateCookie(secure) : null /* דן 22/12: שער המשרד (מערכת הכספים) — רק לדן */
  res.headers.append('set-cookie', sessionCookie(s, secure))
  if (gc) res.headers.append('set-cookie', gc) /* הכניסה הרגילה פותחת גם את שער המשרד — בלי מסך "קוד גישה" */
  return res
}

/** יציאה — מוחק את עוגיית הכניסה האישית (שער המשרד נשאר) */
export async function DELETE(req: Request) {
  const res = NextResponse.json({ ok: true })
  res.headers.append('set-cookie', sessionCookie(null, new URL(req.url).protocol === 'https:'))
  return res
}
