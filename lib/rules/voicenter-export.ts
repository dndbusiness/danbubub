/**
 * ייבוא שיחות מקובץ שמורידים מהפורטל של וויאסנטר ("Calls.csv": מועד השיחה, סוג, קו, מזהה מתקשר, יעד, הקלטה, משך שיחה).
 * דן 24/12: "אלה של המרכזייה — אולי אפשר לטפל בזה". כל עוד ה-CDR לא מגיע אוטומטית (הכתובת לא הוגדרה בפורטל),
 * הקובץ נכנס לאותו עיבוד כמו CDR (handleCdr) — השיחה נרשמת בכרטיס הליד / הלקוח לפי הטלפון. טהור, בלי I/O.
 *   · מזהה השיחה = המזהה שבשם קובץ ההקלטה (אותו ivruniqueid שה-CDR ישלח) — כך ייבוא חוזר / CDR מאוחר לא יוצר כפילות;
 *     בלי הקלטה — "vcx-" + מספר הקו.
 *   · ביוצאת "יעד" בקובץ הוא לפעמים המספר של העובד עצמו — המספר שחויג נלקח מסוף שם קובץ ההקלטה (…-9725XXXXXXXX.mp3).
 *   · השעה בקובץ — שעון ישראל.
 *   · ההקלטה בקובץ היא קישור מוצפן (.enc) שלא מתנגן מחוץ לפורטל — נשמר כאסמכתה, לא כהקלטה.
 */
import { normPhone } from '@/lib/crm/inbound'

type Obj = Record<string, unknown>

/** CSV עם מרכאות (ה-BOM והשורה הריקה בסוף — בסדר) */
export function csvRows(text: string, sep = ','): string[][] {
  const out: string[][] = []; let row: string[] = [], cell = '', q = false
  const s = String(text ?? '').replace(/^\uFEFF/, '')
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += ch; continue }
    if (ch === '"') q = true
    else if (ch === sep) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((c) => c.trim())) out.push(row); row = [] }
    else cell += ch
  }
  row.push(cell); if (row.some((c) => c.trim())) out.push(row)
  return out
}

const hms = (s: string) => { const p = String(s ?? '').trim().split(':').map(Number); return p.length === 3 && p.every(Number.isFinite) ? p[0]! * 3600 + p[1]! * 60 + p[2]! : 0 }
/** "24/12/2026 12:14:20" (שעון ישראל) → epoch של שעון הקיר — כמו "time" ב-CDR */
export function wallEpoch(s: string): number | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(s ?? '').trim())
  if (!m) return null
  return Date.UTC(+m[3]!, +m[2]! - 1, +m[1]!, +m[4]!, +m[5]!, +(m[6] ?? 0)) / 1000
}
/** המזהה והמספר מתוך שם קובץ ההקלטה: …/2026122412141903045b33e1d12b0aed-vc3168-XXXX-972504244810.mp3.20942.enc */
export function fromRecordUrl(u: string): { ivr: string; phone: string } {
  const f = String(u ?? '').split('/').pop() ?? ''
  const ivr = /^(\d{14}[0-9a-z]{6,})-/i.exec(f)?.[1] ?? ''
  const ph = /-(\d{9,13})\.mp3/i.exec(f)?.[1] ?? ''
  return { ivr, phone: ph ? normPhone(ph) : '' }
}

export interface ExportCall { body: Obj; customer: string; rep: string; answered: boolean; bad?: string }
const COLS = { at: /מועד/, type: /^סוג/, line: /^קו$/, caller: /מזהה מתקשר|מתקשר/, target: /^יעד/, rec: /הקלטה/, dur: /משך/, price: /לתשלום/ }

/** שורות הקובץ → גופי CDR לעיבוד הרגיל. שורה בלי תאריך — מדולגת (bad). */
export function parseCallsExport(text: string): { calls: ExportCall[]; error?: string } {
  const rows = csvRows(text)
  if (!rows.length) return { calls: [], error: 'הקובץ ריק' }
  const head = rows[0]!.map((h) => h.trim())
  const ix = Object.fromEntries(Object.entries(COLS).map(([k, re]) => [k, head.findIndex((h) => re.test(h))])) as Record<keyof typeof COLS, number>
  if (ix.at < 0 || ix.type < 0 || ix.caller < 0) return { calls: [], error: 'זה לא קובץ השיחות של וויאסנטר (חסרות העמודות "מועד השיחה" / "סוג" / "מזהה מתקשר")' }
  const g = (r: string[], k: keyof typeof COLS) => (ix[k] >= 0 ? String(r[ix[k]] ?? '').trim() : '')
  const calls: ExportCall[] = []
  for (const r of rows.slice(1)) {
    const t = wallEpoch(g(r, 'at'))
    if (t == null) { calls.push({ body: {}, customer: '', rep: '', answered: false, bad: 'תאריך לא תקין' }); continue }
    const type = g(r, 'type'), callerRaw = g(r, 'caller'), recUrl = g(r, 'rec'), dur = hms(g(r, 'dur'))
    const rep = /\(([^)]+)\)/.exec(callerRaw)?.[1]?.trim() ?? ''
    const callerNum = normPhone(callerRaw.replace(/\(.*\)/, ''))
    const out = !/incoming|queue|voicemail|נכנס/i.test(type)
    const fr = fromRecordUrl(recUrl), tgtCol = normPhone(g(r, 'target'))
    /* ביוצאת: המספר שחויג — מההקלטה; עמודת היעד רק אם היא לא המספר של העובד עצמו */
    const customer = out ? (fr.phone || (tgtCol && tgtCol !== callerNum ? tgtCol : '')) : callerNum
    const answered = dur > 0
    const ivr = fr.ivr || (g(r, 'line') ? 'vcx-' + g(r, 'line') : 'vcx-' + t + '-' + callerNum)
    const body: Obj = {
      ivruniqueid: ivr, type, direction: out ? 'outgoing' : 'incoming', time: t, duration: dur, actualCallDuration: dur, isAnswer: answered ? 1 : 0,
      status: answered ? 'ANSWER' : 'NOANSWER', representative_name: rep,
      ...(out ? { caller: callerNum, target: customer } : { caller: customer, target: tgtCol, did: tgtCol }),
      ...(recUrl && !/\.enc$/i.test(recUrl) ? { record: recUrl } : {}),
      ...(recUrl ? { recordRef: recUrl } : {}), price: Math.round(Number(g(r, 'price') || 0) * 100) || 0, source: 'export',
    }
    calls.push({ body, customer, rep, answered })
  }
  return { calls }
}

/** שם הנציג בקובץ ("רמי SP") → המשתמש, רק כשההתאמה חד-ערכית (מילה משותפת לשם אחד בלבד) */
export function repByName(rep: string, users: { key: string; names: string[] }[]): string | null {
  const words = (s: string) => String(s ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2)
  const w = new Set(words(rep)); if (!w.size) return null
  const hit = users.filter((u) => u.names.flatMap(words).some((x) => w.has(x)))
  return hit.length === 1 ? hit[0]!.key : null
}
