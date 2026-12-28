/**
 * קליטה זמנית של שיחות וויאסנטר מהמייל (דן 27/12) — עד שה-CDR האוטומטי יעבוד.
 * בוויאסנטר הוגדר דוח 13196 "רשימת שיחות למערכת הר-אל": קובץ CSV למייל, א–ו, 09:00–22:59, כל 180 דקות.
 * בכל קובץ — כל שיחות אותו יום עד השליחה, ולכן אותה שיחה חוזרת בכמה מיילים.
 * עמודות: משתמש, תאריך ושעה ("17:06:52 27-12-2026"), מזהה מתקשר, מספר, כיוון שיחה ("Outgoing Call"), סוג שיחה,
 * משך המתנה, משך שיחה (hh:mm:ss), סטטוס השיחה (ANSWER / CANCEL / BUSY), יעד (המספר שחויג, 972…). אין מזהה שיחה ואין הקלטה.
 * טהור, בלי I/O. ה-I/O — lib/crm/voicenter-mail.ts.
 */
import { normPhone } from '@/lib/crm/inbound'
import { csvRows } from '@/lib/rules/voicenter-export'

type Obj = Record<string, unknown>

/** הנושא שהוגדר בוויאסנטר ("שלום, מצרף את הדוח: רשימת שיחות למערכת הר-אל") */
export const VC_MAIL_SUBJECT = 'רשימת שיחות למערכת הר-אל'
export const VC_MAIL_QUERY = `subject:"${VC_MAIL_SUBJECT}" has:attachment newer_than:2d`
export const isVcMailReport = (subject: unknown) => String(subject ?? '').includes(VC_MAIL_SUBJECT)

/** הקידוד עוד לא ידוע (לא הגיע מייל ראשון): BOM של UTF-16 / UTF-8; אחרת UTF-8, ואם יוצאים תווים שבורים — windows-1255 */
export function decodeCsv(buf: Uint8Array): { text: string; enc: string } {
  if (buf[0] === 0xff && buf[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(buf.subarray(2)), enc: 'utf-16le' }
  if (buf[0] === 0xfe && buf[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(buf.subarray(2)), enc: 'utf-16be' }
  const u = new TextDecoder('utf-8').decode(buf)
  if (!u.includes('\uFFFD')) return { text: u.replace(/^\uFEFF/, ''), enc: buf[0] === 0xef ? 'utf-8-bom' : 'utf-8' }
  try { return { text: new TextDecoder('windows-1255').decode(buf), enc: 'windows-1255' } } catch { return { text: u, enc: 'utf-8?' } }
}

/** "17:06:52 27-12-2026" / "27-12-2026 17:06:52" / "27/12/2026 17:06" / "2026-12-27 17:06:52" (שעון ישראל) → epoch של שעון הקיר, כמו "time" ב-CDR */
export function mailWallEpoch(s: string): number | null {
  const t = String(s ?? '').trim()
  const tm = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(t)
  const dmy = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(t), ymd = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t)
  if (!tm || (!dmy && !ymd)) return null
  const [y, mo, d] = ymd ? [+ymd[1]!, +ymd[2]!, +ymd[3]!] : [+dmy![3]!, +dmy![2]!, +dmy![1]!]
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || +tm[1]! > 23) return null
  return Date.UTC(y, mo - 1, d, +tm[1]!, +tm[2]!, +(tm[3] ?? 0)) / 1000
}
const secsOf = (s: string) => { const v = String(s ?? '').trim(); if (/^\d+$/.test(v)) return +v; const p = v.split(':').map(Number); return p.length >= 2 && p.every(Number.isFinite) ? p.reduce((a, x) => a * 60 + x, 0) : 0 }

export interface MailCall { id: string; t: number; rep: string; dir: 'in' | 'out' | 'internal'; customer: string; caller: string; target: string; number: string; status: string; answered: boolean; talkSec: number; waitSec: number; type: string; bad?: string }
const COLS = { rep: /^משתמש/, at: /תאריך|מועד/, caller: /מזהה מתקשר/, number: /^מספר$/, dir: /כיוון/, type: /סוג שיחה/, wait: /המתנה/, dur: /משך שיחה/, status: /סטטוס/, target: /^יעד/ }
/* הנציג במזהה — גיבוב קצר באותיות לטיניות: המזהה עובר safeId ב-handleCdr (עברית → "_"), ובלי זה המייל הבא לא היה מזהה את אותה שיחה */
const repTag = (s: string) => { const v = String(s ?? '').trim().toLowerCase(); if (!v) return 'x'; let h = 2166136261; for (const ch of v) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 16777619) >>> 0 } return h.toString(36) }

/** מזהה קבוע לשיחה מהמייל — אותה שיחה במייל הבא = אותו מזהה (ואותו מסמך) */
export const mailCallId = (c: Pick<MailCall, 't' | 'customer' | 'rep' | 'dir'>) => 'vml-' + c.t + '-' + c.dir + '-' + (c.customer || 'x') + '-' + repTag(c.rep)

/** הקובץ → שיחות. כותרות לפי השם (הסדר לא משנה); מפריד: פסיק / נקודה-פסיק / טאב — לפי שורת הכותרת */
export function parseVcMail(text: string): { calls: MailCall[]; error?: string } {
  const s = String(text ?? '').replace(/^\uFEFF/, ''), first = s.split(/\r?\n/, 1)[0] ?? ''
  const sep = (['\t', ';', ','] as const).map((c) => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0]![0]
  const rows = csvRows(s, sep)
  if (!rows.length) return { calls: [], error: 'הקובץ ריק' }
  const head = rows[0]!.map((h) => h.trim())
  const ix = Object.fromEntries(Object.entries(COLS).map(([k, re]) => [k, head.findIndex((h) => re.test(h))])) as Record<keyof typeof COLS, number>
  if (ix.at < 0 || ix.dir < 0 || (ix.caller < 0 && ix.target < 0)) return { calls: [], error: 'זה לא הדוח "רשימת שיחות למערכת הר-אל" (חסרות העמודות "תאריך ושעה" / "כיוון שיחה" / "מזהה מתקשר" / "יעד")' }
  const g = (r: string[], k: keyof typeof COLS) => (ix[k] >= 0 ? String(r[ix[k]] ?? '').trim() : '')
  const calls: MailCall[] = []
  for (const r of rows.slice(1)) {
    const t = mailWallEpoch(g(r, 'at'))
    const dRaw = g(r, 'dir'), dir: MailCall['dir'] = /internal|פנימ/i.test(dRaw) ? 'internal' : /incoming|נכנס|^in/i.test(dRaw) ? 'in' : 'out'
    const caller = normPhone(g(r, 'caller')), target = normPhone(g(r, 'target')), number = normPhone(g(r, 'number'))
    const status = g(r, 'status').toUpperCase(), talkSec = secsOf(g(r, 'dur'))
    const answered = status ? status === 'ANSWER' || status === 'ANSWERED' : talkSec > 0
    const customer = dir === 'in' ? caller : dir === 'out' ? (target || number) : ''
    const c: MailCall = { id: '', t: t ?? 0, rep: g(r, 'rep'), dir, customer, caller, target, number, status: status || (answered ? 'ANSWER' : 'NOANSWER'), answered, talkSec: answered ? talkSec : 0, waitSec: secsOf(g(r, 'wait')), type: g(r, 'type') }
    if (t == null) c.bad = 'תאריך לא תקין'
    c.id = c.bad ? '' : mailCallId(c)
    calls.push(c)
  }
  return { calls }
}

/** גוף CDR לעיבוד הרגיל (handleCdr) */
export function mailToCdr(c: MailCall): Obj {
  return {
    ivruniqueid: c.id, type: c.type || (c.dir === 'in' ? 'Incoming Call' : c.dir === 'internal' ? 'Internal' : 'Outgoing Call'),
    direction: c.dir === 'in' ? 'incoming' : c.dir === 'internal' ? 'internal' : 'outgoing', time: c.t,
    duration: c.talkSec + c.waitSec, actualCallDuration: c.talkSec, dialtime: c.waitSec, isAnswer: c.answered ? 1 : 0, status: c.status,
    representative_name: c.rep, caller: c.caller, target: c.dir === 'out' ? c.customer : c.target || c.number, ...(c.dir === 'in' && c.number ? { did: c.number } : {}), source: 'mail',
  }
}

/** שיחה שכבר רשומה (CDR / Calls.csv / רישום בכרטיס): epoch של שעון הקיר, כיוון, נענתה, נציג */
export interface KnownCall { t: number; dir: string; answered?: boolean; by?: string | null; src?: string }
/** אותה שיחה ממקור אחר: אותו מספר (נבדק לפני), אותו כיוון, עד 90 שניות הפרש, ונציג לא סותר */
export function sameCall(c: Pick<MailCall, 't' | 'dir'> & { by?: string | null }, k: KnownCall, win = 90): boolean {
  if (Math.abs(c.t - k.t) > win) return false
  if ((k.dir === 'in' ? 'in' : k.dir === 'internal' ? 'internal' : 'out') !== c.dir) return false
  return !(c.by && k.by && c.by !== k.by)
}

/**
 * שיחה נכנסת שלא נענתה → "לחזור ללקוח" אחת לכל מספר: לפי השיחה האחרונה שלא נענתה ממנו;
 * לא אם אחריה כבר חזרו אליו (שיחה יוצאת אליו — גם ניסיון שלא נענה) או שהוא התקשר שוב ונענה.
 */
export function missedNeedsCallback(calls: KnownCall[]): { need: boolean; lastMissed: number | null } {
  const missed = calls.filter((k) => k.dir === 'in' && !k.answered).map((k) => k.t)
  if (!missed.length) return { need: false, lastMissed: null }
  const last = Math.max(...missed)
  const back = calls.some((k) => k.t > last && (k.dir === 'out' || (k.dir === 'in' && k.answered)))
  return { need: !back, lastMissed: last }
}
export const mailMissedKey = (phone: string) => 'vc-mail-missed:' + phone
export const mailMissedTaskId = (phone: string, day: string) => 'vcmm-' + phone + '-' + day
