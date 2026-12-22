import { NextResponse, type NextRequest } from 'next/server'
import { GATE_COOKIE, USER_COOKIE_NAME, edgeSession, gateToken, sameToken, staffPathAllowed } from '@/lib/gate'

/**
 * שער גישה זמני — **לא** מנגנון ההרשאות של SPEC §6 (שלב 10).
 * מטרה אחת: שהמערכת תוכל לעלות לאוויר בלי שכל מי שיש לו את הכתובת יראה את הכספים.
 * מופעל כשמוגדר APP_PASSWORD; בענן בלי סיסמה — הכל נעול (fail closed). אזורי ה-PIN (ניסים / שותפים / פרייבט) נשארים מעליו.
 *
 * מה זה לא נותן: אין משתמשים, אין תפקידים, אין תיעוד מי נכנס. זה מגיע בשלב 10.
 */
// המניפסט והאייקונים של ה-CRM נטענים בלי עוגיות (כך הדפדפן מבקש מניפסט) — אין בהם נתונים
// /s ו-/api/s — דף החתימה של הלקוח (הטוקן בקישור הוא ההרשאה; /s/print מוגן ב-HMAC)
// /api/crm/inbound, /api/voicenter/cdr|popup — לידים ושיחות ממערכות חיצוניות; כל נתיב מאמת מפתח משלו (LEADS_API_KEY / VOICENTER_WEBHOOK_SECRET)
// דן 18/11 ("שולח קבוע להר-אל כספים — זו הכניסה הלא נכונה, אני רוצה את הכניסה הרגילה"): ה-CRM נפתח ישר במסך הכניסה שלו.
// עוברים בלי שער המשרד רק הדף (קוד, בלי נתונים), הכניסה עצמה (סיסמה בשרת + האטה), ומה שמסך הכניסה מושך —
// /api/crm/sync ו-/api/crm/me לא מחזירים כלום בלי כניסה אישית או שער (lib/crm/auth.ts: gatePassed). אחרי הכניסה נקבעת גם עוגיית השער.
const CRM_LOGIN_PATHS = ['/crm', '/api/crm/manifest', '/crm-shim.js', '/crm-apple-touch-icon.png', '/api/crm/login', '/api/crm/sync', '/api/crm/me']
const OPEN_PATHS = [...CRM_LOGIN_PATHS, '/api/health', '/api/jobs', '/api/crm/inbound', '/api/voicenter/cdr', '/api/voicenter/popup', '/api/whatsapp/webhook', '/api/whatsapp/green', '/privacy', '/api/google/callback', '/gate', '/s', '/api/s', '/crm-manifest.webmanifest', '/crm-icon.svg', '/crm-icon-192.png', '/crm-icon-512.png']

/** מערכת השקעות (CRM_EDITION=invest, דן 30/11): "קישור ייעודי לאביב — ללא הקשר להראל". כל דף שאינו ה-CRM (מערכת הכספים של הר-אל, השער)
 *  מפנה ל-/crm — מסך הכניסה של המערכת. ה-API, דפי החתימה (/s) וקבצים סטטיים — כרגיל. */
export function investRedirect(pathname: string, edition = process.env.CRM_EDITION): boolean {
  if (edition !== 'invest') return false
  if (pathname === '/crm' || pathname.startsWith('/crm/') || pathname.startsWith('/api/') || pathname === '/s' || pathname.startsWith('/s/') || pathname === '/privacy') return false
  return !/\.[a-z0-9]{2,12}$/i.test(pathname)
}

export async function middleware(req: NextRequest) {
  const password = process.env.APP_PASSWORD
  const { pathname, searchParams } = req.nextUrl
  if (investRedirect(pathname)) {
    const u = req.nextUrl.clone(); u.pathname = '/crm'; u.search = ''; const res = NextResponse.redirect(u)
    /* קישור עם ?key= — גם כאן קובע את עוגיית השער (כמו בכל נתיב) */
    if (password && sameToken(searchParams.get('key'), password)) res.cookies.set(GATE_COOKIE, await gateToken(password), { httpOnly: true, sameSite: 'lax', secure: req.nextUrl.protocol === 'https:', path: '/', maxAge: 60 * 60 * 24 * 30 })
    return res
  }
  if (!password) {
    // מקומי — פתוח (פיתוח). בענן (Vercel) בלי סיסמה — נעול: אחרת כל מי שיש לו את הכתובת קורא את הלקוחות דרך ה-API.
    if (!process.env.VERCEL || OPEN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next()
    return new NextResponse('<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<body style="font:16px/1.6 Heebo,Arial,sans-serif;max-width:520px;margin:12vh auto;padding:0 16px;color:#111827;background:#F6F7F9">' +
      '<h1 style="font-size:22px">המערכת נעולה</h1><p>לא הוגדרה סיסמת כניסה, ולכן המערכת לא נפתחת ברשת.</p>' +
      '<p>ב-Vercel: Settings → Environment Variables → <b>APP_PASSWORD</b> (Production + Preview), ואז Redeploy.</p></body></html>',
      { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
  }

  if (OPEN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next()

  const expected = await gateToken(password)
  if (sameToken(req.cookies.get(GATE_COOKIE)?.value, expected)) return NextResponse.next()
  /* דן 22/12: מערכת הכספים רק לדן. כניסה אישית — דן עובר לכל מקום; עובד — רק ל-CRM ולשירותים שלו */
  const who = await edgeSession(decodeURIComponent(req.cookies.get(USER_COOKIE_NAME)?.value ?? ''), process.env.SECRETS_KEY || password)
  if (who && who.r === 'owner') return NextResponse.next()
  const api = pathname.startsWith('/api/')
  if (who && api && staffPathAllowed(pathname)) return NextResponse.next()
  if (who && api) return NextResponse.json({ code: 'permission_denied', message: 'מערכת הכספים — רק לדן' }, { status: 403 })

  // כניסה עם ?key= — לקישור מוואטסאפ/מייל ולשומר (scripts/crm-keeper.mjs); הקוקי נשמר ל-30 יום
  // והכתובת מנוקה מיד מהמפתח (redirect), כדי שלא יישאר בהיסטוריה.
  if (sameToken(searchParams.get('key'), password)) {
    const url = req.nextUrl.clone()
    url.searchParams.delete('key')
    const res = NextResponse.redirect(url)
    res.cookies.set(GATE_COOKIE, expected, { httpOnly: true, sameSite: 'lax', secure: req.nextUrl.protocol === 'https:', path: '/', maxAge: 60 * 60 * 24 * 30 })
    return res
  }

  /* דן 18/11 + 22/12 ("כל פעם בורח מהכניסה למערכת כספים"): בלי כניסה — תמיד למסך הכניסה של ה-CRM, לא ל"הר-אל — כספים".
     שער הקוד (/gate) נשאר פתוח למי שנכנס אליו ישירות */
  if (api) return NextResponse.json({ code: 'unauthenticated', message: 'צריך להיכנס' }, { status: 401 })
  const login = req.nextUrl.clone()
  login.pathname = '/crm'
  login.search = ''
  return NextResponse.redirect(login)
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] }
