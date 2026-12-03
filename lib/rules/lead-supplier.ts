/**
 * עבודה מול המערכת של ספק הלידים (דן 3/12: "תרשום לי את הסיווג לכל ליד שכבר סיווגתי שם · הוא רוצה להכניס גם רטרואקטיבית —
 * איך הוא מעביר אחורה, איך קדימה"). פונקציות טהורות; הקליטה ב-lib/crm/lead-api.ts.
 *
 *   lead_id       המזהה של הליד אצל הספק. אותו מזהה שוב = אותו ליד (עדכון, לא ליד חדש) — קדימה ואחורה.
 *   lead_status   הסיווג של הליד אצל הספק (מה שדן סימן שם). נשמר כמו שהוא; אם הוא מוכר — גם השלב אצלנו.
 *   created_at    מתי הליד נכנס אצל הספק — בהעברה רטרואקטיבית (history=1) זה תאריך הליד אצלנו.
 *   history=1     העברה של לידים מהעבר: ליד שכבר קיים אצלנו (לפי המזהה או הטלפון) מתעדכן, לא נוצר שוב.
 */
type Body = Record<string, unknown>
const norm = (k: string) => String(k).toLowerCase().replace(/[\s_\-.'"״׳:/()?]/g, '')
const pickBy = (b: Body, keys: string[]): string => {
  const want = keys.map(norm)
  for (const [k, v] of Object.entries(b)) if (want.includes(norm(k)) && v != null && typeof v !== 'object' && String(v).trim()) return String(v).trim()
  return ''
}

export const SUPPLIER_ID_KEYS = ['lead_id', 'leadId', 'external_id', 'externalId', 'supplier_id', 'מזהה ליד', 'מספר ליד']
export const SUPPLIER_STATUS_KEYS = ['lead_status', 'leadStatus', 'status_lead', 'סטטוס ליד', 'סטטוס הליד', 'סטטוס טיפול', 'סיווג ליד', 'סיווג הליד']
export const SUPPLIER_DATE_KEYS = ['created_at', 'created_time', 'createdAt', 'lead_date', 'date', 'תאריך', 'תאריך כניסה', 'תאריך הליד', 'תאריך יצירה']
export const SUPPLIER_HISTORY_KEYS = ['history', 'backfill', 'רטרואקטיבי']
/** שמות השדות האלה לא נשמרים כ"תשובות" בכרטיס הליד */
export const SUPPLIER_KNOWN = [...SUPPLIER_ID_KEYS, ...SUPPLIER_STATUS_KEYS, ...SUPPLIER_DATE_KEYS, ...SUPPLIER_HISTORY_KEYS].map((k) => k.toLowerCase())

/** הסיווג אצל הספק → השלב אצלנו. לא מוכר → null (נשמר רק כטקסט). השלילי לפני החיובי ("לא רלוונטי" לפני "רלוונטי"). */
const STAGES: [RegExp, string][] = [
  [/כפול|duplicate/i, 'duplicate'],
  [/מספר (לא תקין|שגוי)|טלפון (לא תקין|שגוי)|invalid|wrong number/i, 'invalid'],
  [/זיכוי|credit|refund/i, 'credit'],
  [/לא רלוונטי|לא מעוניינ|ירד|not relevant|not interested|lost/i, 'lost'],
  [/לא מתאים|לא זכאי|נבדק לא עבר|לא עבר|אין רכב|אין עסק|אין נכס|ineligible|not eligible/i, 'ineligible'],
  [/אין מענה|לא ענה|לא עונה|no answer|unanswered/i, 'noanswer'],
  [/חתם|חתמ|קיבל אישור|אושר|נסגר|עסקה|won|signed|closed/i, 'won'],
  [/פגישה|meeting/i, 'meeting'],
  [/הצעה|proposal|offer/i, 'proposal'],
  [/בבדיקה|עבר לבדיקה|נבדק|checking/i, 'checking'],
  [/חושב|thinking/i, 'thinking'],
  [/פולו|מעקב|לחזור|follow/i, 'followup'],
  [/בטיפול|נוצר קשר|שוחחנו|דיברנו|רלוונטי|contacted|in progress/i, 'contacted'],
  [/^\s*(חדש|new)\s*$/i, 'new'],
]
export function stageFromSupplier(status: string | null | undefined): string | null {
  const t = String(status ?? '').trim(); if (!t) return null
  for (const [re, st] of STAGES) if (re.test(t)) return st
  return null
}

/** תאריך מהספק: ISO, "dd/mm/yyyy HH:MM", "dd.mm.yyyy", "yyyy-mm-dd HH:MM" (שעון ישראל), או epoch. עתיד / לא תקין → null */
export function parseLeadDate(v: unknown, now: Date): string | null {
  const s = String(v ?? '').trim(); if (!s) return null
  let t: number | null = null
  if (/^\d{10}(\d{3})?$/.test(s)) t = Number(s) * (s.length === 10 ? 1000 : 1)
  else if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) t = Date.parse(s)
  else {
    const m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/) ?? null
    const m2 = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/)
    const p = m ? { y: Number(m[3]!.length === 2 ? '20' + m[3] : m[3]), mo: Number(m[2]), d: Number(m[1]), h: Number(m[4] ?? 12), mi: Number(m[5] ?? 0), se: Number(m[6] ?? 0) }
      : m2 ? { y: Number(m2[1]), mo: Number(m2[2]), d: Number(m2[3]), h: Number(m2[4] ?? 12), mi: Number(m2[5] ?? 0), se: Number(m2[6] ?? 0) } : null
    if (p && p.mo >= 1 && p.mo <= 12 && p.d >= 1 && p.d <= 31 && p.h < 24 && p.mi < 60) {
      /* שעון ישראל → UTC: ההפרש לפי Asia/Jerusalem באותו רגע (קיץ +3, חורף +2) */
      const wall = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.se)
      const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
        .formatToParts(new Date(wall)).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]))
      const off = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!) - wall
      t = wall - off
    }
  }
  if (t == null || !Number.isFinite(t) || t > now.getTime() + 5 * 60e3 || t < Date.UTC(2015, 0, 1)) return null
  return new Date(t).toISOString()
}

export interface SupplierFields { sid: string; status: string; stage: string | null; at: string | null; history: boolean }
export function supplierFields(b: Body, now: Date): SupplierFields {
  const status = pickBy(b, SUPPLIER_STATUS_KEYS)
  return { sid: pickBy(b, SUPPLIER_ID_KEYS).slice(0, 120), status: status.slice(0, 120), stage: stageFromSupplier(status), at: parseLeadDate(pickBy(b, SUPPLIER_DATE_KEYS), now),
    history: /^(1|true|yes|כן)$/i.test(pickBy(b, SUPPLIER_HISTORY_KEYS)) }
}
/** השלב אצלנו מתעדכן מהספק רק כשהצוות עוד לא הזיז אותו (חדש, או שהשלב האחרון בא מהספק) */
export const supplierMayMoveStage = (cur: { stage?: string | null; stageBy?: string | null }) => !cur.stage || cur.stage === 'new' || cur.stageBy === 'supplier'

/**
 * דן 3/12 ("זה לא מסודר טוב"): ספק ששולח את כל הליד כטקסט אחד בשדה אחד (קמפיין / מודעה / הערות / שם) —
 * "שם מלא: …\nאיזור בארץ: …\nבחר גיל: …". הטקסט מתפרק לשדות אמיתיים, והשדה שהכיל אותו מתנקה.
 * שורה = "שאלה: תשובה"; צריך לפחות 3 שורות כאלה כדי שזה ייחשב פירוק (משפט רגיל עם נקודתיים לא נפגע).
 */
/** השאלות בטופס של ספק הלידים (דן 2/12) — לפירוק טקסט שהגיע בשורה אחת ("שם מלא: … איזור בארץ: … בחר גיל: …") */
export const SUPPLIER_FORM_KEYS = ['שם מלא', 'ת.ז.', 'ת"ז', 'תעודת זהות', 'טלפון', 'נייד', 'מייל', 'איזור בארץ', 'בחר גיל', 'גיל', 'סטטוס', 'באיזה בנק אתה?', 'כרטיס אשראי', 'הכנסה חודשית', 'סכום מבוקש', 'מטרת ההלוואה',
  'יש לך נכסים?', 'מוגבל בבנק?', 'תיקים בהוצל"פ', 'האם חזרו שיקים או הוראות קבע ב 24 חודשים האחרונים?', 'מצב תעסוקתי', 'מספר ילדים מתחת לגיל 18', 'הכנסה של בן/בת הזוג',
  'האם יש הלוואות נוספות', 'סכום ההלוואות נספות', 'סכום ההלוואות נוספות', 'האם קבלת סירוב מהבנק', 'מעוניין בהחזר מס?', 'האם יש ילדים עם צרכים מיוחדים ?', 'האם היו הפסקות עבודה ב 6 השנים האחרונות?',
  'ותק בעבודה', 'קרן השתלמות', 'האם יש רכב', 'האם הרכב משועבד?', 'הערות מצב תעסוקתי', 'הערות נכסים', 'האם יש ביטוח חיים או בריאות', "הערות צ'קים שחזרו", 'שנות לימוד',
  'האם לקחת הלוואה על חשבון הקרן פנסיה', 'מעוניין בתיקון BDI?', 'פידיון של הפנסיה בשנה האחרונה']
const escRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')
/** שורה אחת: מחפשים את השאלות המוכרות ("שאלה:") ומפרקים ביניהן. צריך לפחות 3 */
function explodeLine(s: string): Record<string, string> | null {
  const keys = [...SUPPLIER_FORM_KEYS].sort((a, b) => b.length - a.length).map((k) => escRe(k.replace(/\s*\?\s*$/, '')) + '\\s*\\??')
  const re = new RegExp('(?:^|\\s)(' + keys.join('|') + ')\\s*:\\s*', 'g'), hits: { k: string; at: number; end: number }[] = []
  for (let m = re.exec(s); m; m = re.exec(s)) hits.push({ k: m[1]!.replace(/\s*\?\s*$/, '').trim(), at: m.index, end: re.lastIndex })
  if (hits.length < 3) return null
  const out: Record<string, string> = {}
  hits.forEach((h, i) => { const v = s.slice(h.end, i + 1 < hits.length ? hits[i + 1]!.at : s.length).trim(); if (v && !(h.k in out)) out[h.k] = v })
  return out
}
export function explodeDump(text: unknown): Record<string, string> | null {
  const s = String(text ?? '')
  if (!/[\n\r]/.test(s)) return explodeLine(s)
  const out: Record<string, string> = {}; let n = 0
  for (const line of s.split(/\r?\n|\r/)) {
    const m = line.match(/^\s*[•\-*]?\s*([^:\n]{1,90}?)\s*:\s*(.*?)\s*$/)
    if (!m || !m[1]!.trim()) continue
    const k = m[1]!.replace(/[?？]\s*$/, '').trim(); if (!k || /^https?$/i.test(k)) continue
    n++; if (m[2] && !(k in out)) out[k] = m[2]
  }
  return n >= 3 ? out : null
}
/** גוף בקשה עם טקסט-ליד בשדה אחד → אותו גוף עם השדות מפורקים; השדה המקורי נמחק (שם — רק אם הפירוק נתן שם). שדה שנשלח במפורש גובר. */
export function undumpBody(b: Record<string, unknown>): { body: Record<string, unknown>; from: string[] } {
  const out: Record<string, unknown> = { ...b }, from: string[] = []
  for (const [k, v] of Object.entries(b)) {
    /* כל שדה טקסט (גם "status" — דן 3/12), חוץ מהמזהים */
    if (typeof v !== 'string' || /^(phone|phone_number|mobile|tel|טלפון|email|מייל|key|api_key|lead_id)$/i.test(k)) continue
    const d = explodeDump(v); if (!d) continue
    from.push(k)
    const isName = /^(name|full_name|שם|שם מלא)$/i.test(k)
    delete out[k]
    for (const [dk, dv] of Object.entries(d)) if (!(dk in out) || (isName && /^(שם|שם מלא|name|full_name)$/i.test(dk))) out[dk] = dv
    /* בשם היה טקסט בלי שם בתוכו — אין שם (הטלפון יוצג במקומו), לא את הטקסט */
  }
  return { body: out, from }
}
