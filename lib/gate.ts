/**
 * שער הכניסה (middleware.ts) — העוגייה והטוקן במקום אחד, כדי שגם רינדור ה-PDF הפנימי
 * (lib/pdf.ts) יעבור את השער. בלי ייבוא של node: — רץ גם ב-edge.
 *
 * הטוקן = HMAC-SHA256 של הסיסמה עם מלח קבוע; לא הסיסמה ולא hash חלש שלה.
 */
export const GATE_COOKIE = 'harel_gate'

export async function gateToken(password: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode('harel-gate-v3')))
  return Array.from(sig.slice(0, 20), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** השוואה בזמן קבוע (בלי לחשוף כמה תווים נכונים). */
export function sameToken(a: string | undefined | null, b: string): boolean {
  const x = String(a ?? '')
  if (x.length !== b.length) return false
  let d = 0
  for (let i = 0; i < b.length; i++) d |= x.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

/** יעד חזרה אחרי הכניסה — רק נתיב פנימי. "//evil.com" או "/\evil.com" הם כתובת חיצונית. */
export function safeNext(next: string | null | undefined): string {
  const n = String(next ?? '')
  return n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/\\') ? n : '/'
}

/* ══ דן 22/12: "מערכת הכספים — רק אצלי. לעולם לא לכולם" ══
   עוגיית השער (שער המשרד) פתחה עד היום את כל מערכת הכספים לכל מי שנכנס ל-CRM — כל עובד קיבל אותה עם הכניסה.
   מעכשיו: השער ניתן רק לבעלים (דן), ועובד עובר את ה-middleware בכניסה האישית שלו — רק ל-CRM ולשירותים שה-CRM צריך.
   v3 בטוקן — עוגיות השער שעובדים קיבלו קודם כבר לא פותחות כלום. */
export const USER_COOKIE_NAME = 'harel_crm_user'
/** מה ה-CRM של עובד צריך מהשרת (הדף עצמו פתוח — CRM_LOGIN_PATHS) */
export const STAFF_API = ['/api/crm', '/api/sign', '/api/voicenter', '/api/files', '/api/whatsapp']
export const staffPathAllowed = (pathname: string) => STAFF_API.some((p) => pathname === p || pathname.startsWith(p + '/'))

const b64urlBytes = (s: string) => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)) }
const bytesB64url = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
/** אותה עוגייה חתומה כמו lib/crm/auth.ts (encodeSession), בלי node: — ל-middleware. מחזיר את המפתח והתפקיד, או null */
export async function edgeSession(token: string | null | undefined, secretRaw: string | undefined, now = Date.now()): Promise<{ k: string; r: string } | null> {
  if (!token || !secretRaw) return null
  const [p, sig] = token.split('.')
  if (!p || !sig) return null
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode('harel-crm-user-v1:' + secretRaw), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const want = bytesB64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(p))))
  if (!sameToken(sig, want)) return null
  try {
    const s = JSON.parse(new TextDecoder().decode(b64urlBytes(p))) as { k?: unknown; r?: unknown; e?: unknown }
    return typeof s.k === 'string' && typeof s.r === 'string' && Number(s.e) > now ? { k: s.k, r: s.r } : null
  } catch { return null }
}
