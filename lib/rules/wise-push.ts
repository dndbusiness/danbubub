/**
 * שליחת מתעניין ל-WISE (דן 15/12: "אני רוצה לממשק את המערכת שלי עם הוואיז").
 * לפי המדריך של WISE ("חיבור טופס לידים של פייסבוק", שלבים 5–7):
 *   POST https://app.wisecard.co.il/apis/device/add_sales_clients_api · Payload: form · Header: TOKEN = מפתח ה-API מהפרופיל ב-WISE
 *   שדות: name · phonenayad · email1 · nameid. תשובה: {"error":false,"message":"success."}
 * WISE נשארת מקור האמת ללידים / לקוחות / הגשות (כלל 13) — כאן רק מקימים בה את המתעניין, בלי להזין פעמיים.
 * פונקציות טהורות; השליחה ב-lib/outbox/wise.ts, דרך תיבת היוצא (כלל 16).
 */

export const WISE_ADD_URL = 'https://app.wisecard.co.il/apis/device/add_sales_clients_api'

export interface WisePerson { name?: unknown; phone?: unknown; email?: unknown; idNumber?: unknown }
export interface WiseFields { name: string; phonenayad: string; email1?: string; nameid?: string }

const s = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim()
/** נייד ישראלי בפורמט מקומי 05XXXXXXXX (גם +972 / 972 / מקפים) */
export function ilPhone(v: unknown): string {
  let d = String(v ?? '').replace(/\D/g, '')
  if (d.startsWith('00972')) d = d.slice(5); else if (d.startsWith('972')) d = d.slice(3)
  if (d && !d.startsWith('0')) d = '0' + d
  return /^0\d{8,9}$/.test(d) ? d : ''
}
/** ת״ז: 5–9 ספרות, משלימים לתשע */
const tz = (v: unknown) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 5 && d.length <= 9 ? d.padStart(9, '0') : '' }

/** השדות ל-WISE מליד / לקוח. בלי שם או בלי נייד תקין — null (לא שולחים מתעניין ריק) */
export function wiseFields(p: WisePerson): WiseFields | null {
  const name = s(p.name).slice(0, 120), phonenayad = ilPhone(p.phone)
  if (!name || !phonenayad) return null
  const email1 = s(p.email).toLowerCase(), nameid = tz(p.idNumber)
  return { name, phonenayad, ...(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email1) ? { email1 } : {}), ...(nameid ? { nameid } : {}) }
}

/** מה חסר כדי לשלוח — להסבר במסך */
export function wiseMissing(p: WisePerson): string[] {
  const out: string[] = []
  if (!s(p.name)) out.push('שם')
  if (!ilPhone(p.phone)) out.push('נייד תקין')
  return out
}

/** התשובה של WISE: {"error":false,"message":"success."}. כל דבר אחר — כישלון עם ההודעה שלהם */
export function parseWiseReply(text: string, status = 200): { ok: boolean; message: string } {
  let j: { error?: unknown; message?: unknown } | null = null
  try { j = JSON.parse(text) } catch { /* לא JSON */ }
  if (j && typeof j === 'object') {
    const err = j.error === true || String(j.error).toLowerCase() === 'true' || String(j.error) === '1'
    return { ok: !err && status < 400, message: s(j.message) || (err ? 'נדחה' : 'success') }
  }
  return { ok: false, message: (status >= 400 ? 'HTTP ' + status + ' · ' : '') + (s(text).slice(0, 160) || 'תשובה ריקה') }
}

/** מפתח שגוי / חסר הרשאה — ניסיון חוזר לא יעזור */
export function wisePermanent(message: string, status: number): boolean {
  return status === 401 || status === 403 || /token|api\s*key|unauthori|הרשאה|מפתח/i.test(message)
}
