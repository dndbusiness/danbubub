/**
 * וואטסאפ כמנהל המשרד (דן 5/12) — הכללים הטהורים. החיבור לשרת: lib/crm/wa-office.ts, הג'וב: lib/jobs/wa-office.ts.
 *
 *  1. סוף יום (א׳–ה׳): לכל איש צוות — מה פתוח אצלו (משימות להיום ובאיחור, הצעד הבא של תיקים שלו שהגיע) כשאלות ממוספרות.
 *     התשובה ("1 השמאות ביום חמישי 10:00", "2 בוצע") נשמרת בכרטיס הלקוח: "עדכון אחרון מניסים בוואטסאפ · <תאריך>: …".
 *     "בוצע" סוגר את המשימה; תאריך ("ביום חמישי", "10/12") מזיז אותה לתאריך הזה.
 *  2. גבייה: בתחילת השבוע — כל הגבייה הצפויה השבוע; ויום–יומיים לפני כל מועד שעוד לא אושר. "כן" = מאושר, תאריך = דחייה, "לא" = לא לבנות על זה.
 *
 * אין I/O ואין new Date() בלי ארגומנט.
 */

export interface OfficeItem { n: number; kind: 'task' | 'next' | 'coll'; clientId?: string | null; leadId?: string | null; taskId?: string | null; pk?: string | null; name: string; what: string; date?: string | null; amount?: number | null }
export interface OfficeAnswer { n: number; text: string }
export type CollVerdict = { act: 'confirm' } | { act: 'move'; date: string } | { act: 'no' } | { act: 'note' }
export type TaskVerdict = { act: 'done' } | { act: 'move'; date: string } | { act: 'note' }

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
const addDays = (d: string, k: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10) }
const dow = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay()
export const dmy = (d: string | null | undefined) => d ? d.slice(8, 10) + '/' + d.slice(5, 7) : ''
const money = (v: number) => Math.round(v).toLocaleString('en-US') + ' ₪'

/** הימים של השבוע (א׳–ש׳) שבו נמצא היום */
export function weekOf(today: string): { from: string; to: string } { const from = addDays(today, -dow(today)); return { from, to: addDays(from, 6) } }

/**
 * תאריך מתוך תשובה חופשית: "10/12", "10.12.26", "10/12/2026", "מחר", "היום", "ביום חמישי" / "חמישי" (הקרוב — לא היום עצמו), "בעוד 3 ימים".
 * תאריך בלי שנה שכבר עבר — בשנה הבאה. null = אין תאריך.
 */
export function parseDate(text: string, today: string): string | null {
  const t = String(text ?? '')
  const m = t.match(/(?<!\d)(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|\d{4}))?(?!\d)/)
  if (m) {
    const d = +m[1]!, mo = +m[2]!; if (d < 1 || d > 31 || mo < 1 || mo > 12) return null
    let y = m[3] ? +m[3] : +today.slice(0, 4); if (y < 100) y += 2000
    let out = y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0')
    if (!m[3] && out < today) out = (y + 1) + out.slice(4)
    return out
  }
  if (/מחרתיים/.test(t)) return addDays(today, 2)
  if (/מחר/.test(t)) return addDays(today, 1)
  if (/(?:^|\s)היום(?:\s|$|[.,!])/.test(t)) return today
  const k = t.match(/בעוד\s+(\d{1,2})\s+ימים/); if (k) return addDays(today, +k[1]!)
  if (/שבוע הבא|בשבוע הבא/.test(t)) return addDays(weekOf(today).from, 7)
  for (let i = 0; i < 7; i++) if (new RegExp('(?:^|[\\s,(])(?:ב?יום\\s+)?' + DAYS[i] + '(?:$|[\\s,.)!])').test(t)) { let k2 = (i - dow(today) + 7) % 7; if (k2 === 0) k2 = 7; return addDays(today, k2) }
  return null
}

/**
 * התשובה של איש הצוות → תשובה לכל שאלה. שורות שמתחילות במספר ("1 …", "2. …", "3) …"), גם כמה באותה שורה מופרדות ב-";".
 * בלי מספרים: כשיש שאלה אחת — התשובה שלה; "הכל בוצע" / "כולם …" — לכולן. אחרת null (זו לא תשובה — הודעה רגילה).
 */
export function parseAnswers(text: string, count: number): OfficeAnswer[] | null {
  const t = String(text ?? '').trim(); if (!t || !count) return null
  const parts = t.split(/\n|;|(?=\s\d{1,2}[.):\-–]\s)/).map((x) => x.trim()).filter(Boolean)
  const out: OfficeAnswer[] = []
  for (const p of parts) { const m = p.match(/^(\d{1,2})\s*[.):\-–]?\s+(.+)$/s) || p.match(/^(\d{1,2})[.):\-–](.+)$/s); if (m && +m[1]! >= 1 && +m[1]! <= count) out.push({ n: +m[1]!, text: m[2]!.trim() }) }
  if (out.length) { const seen = new Map<number, OfficeAnswer>(); for (const a of out) seen.set(a.n, a); return [...seen.values()] }
  if (/^(הכל|הכול|כולם|כולן)(?:\s|$)/.test(t)) { const rest = t.replace(/^(הכל|הכול|כולם|כולן)\s*/, '') || t; return Array.from({ length: count }, (_, i) => ({ n: i + 1, text: rest })) }
  /* שאלה אחת: כל תשובה — חוץ מ"תודה" / "אוקיי" / אימוג׳י */
  if (count === 1 && !/^\d+$/.test(t) && !/^(תודה|תודה רבה|אוקיי|אוקי|ok|סבבה|קיבלתי|👍|🙏|❤️)[\s!.]*$/i.test(t)) return [{ n: 1, text: t }]
  return null
}

const DONE_RE = /^(✓|✔|v\b|בוצע|בוצעה|טופל|טופלה|נעשה|נסגר|הסתיים|done)/i
export function taskVerdict(answer: string, today: string): TaskVerdict {
  const a = String(answer ?? '').trim()
  if (DONE_RE.test(a)) return { act: 'done' }
  const d = parseDate(a, today); if (d && d >= today) return { act: 'move', date: d }
  return { act: 'note' }
}
export function collVerdict(answer: string, today: string): CollVerdict {
  const a = String(answer ?? '').trim()
  if (/^(לא|בוטל|לא יתבצע|לא ייכנס|לא נכנס|לא בטוח)/.test(a)) return { act: 'no' }
  const d = parseDate(a, today); if (d && d >= today && /דח|ב-?\d|מועד|תאריך|עד|ל-?\d|\d[./]\d|מחר|יום|שבוע/.test(a)) return { act: 'move', date: d }
  if (/^(כן|✓|✔|v\b|יתבצע|ייכנס|בסדר|מאושר|אושר|נכנס|סגור|בטוח|תקין|ok)/i.test(a)) return { act: 'confirm' }
  return d && d >= today ? { act: 'move', date: d } : { act: 'note' }
}

/** שעה מתוך תשובה: "10:00", "ב-9:30" → "10:00" / "09:30"; null = אין */
export function parseTime(text: string): string | null { const m = String(text ?? '').match(/(?<!\d)([01]?\d|2[0-3])[:.]([0-5]\d)(?!\d)/); return m ? m[1]!.padStart(2, '0') + ':' + m[2] : null }
/** משימת שמאות (תיאום / שליחה / ביקור) — תאריך בתשובה = מועד הביקור של השמאי */
export const isApprTask = (pk: string | null | undefined) => /:(apprPre|apprGo|apprVisit)$/.test(String(pk ?? ''))

/* ── הטקסטים ── */
const itemLine = (x: OfficeItem) => x.n + '. ' + x.name + ' — ' + x.what + (x.kind === 'coll' ? (x.amount ? ' · ' + money(x.amount) : '') + (x.date ? ' · צפוי ' + dmy(x.date) : '') : x.date ? ' (מ-' + dmy(x.date) + ')' : '')
export function eodText(name: string, items: OfficeItem[]): string {
  return name + ', סיכום יום 📋 — ' + (items.length === 1 ? 'דבר אחד פתוח' : items.length + ' דברים פתוחים') + ' אצלך:\n' + items.map(itemLine).join('\n') +
    '\n\nענה לכל אחד: מספר + מה המצב. למשל:\n1 השמאות ביום חמישי 10:00\n2 בוצע\nהתשובות נשמרות בכרטיס הלקוח. "בוצע" סוגר את המשימה, תאריך מזיז אותה.'
}
export function collText(kind: 'week' | 'soon', items: OfficeItem[]): string {
  const total = items.reduce((s, x) => s + (x.amount || 0), 0)
  return (kind === 'week' ? 'גבייה צפויה השבוע 💰 — ' : 'גבייה ביומיים הקרובים 💰 — ') + items.length + (items.length === 1 ? ' תשלום' : ' תשלומים') + (total ? ' · ' + money(total) : '') + ':\n' + items.map(itemLine).join('\n') +
    '\n\nלכל אחד: מספר + "כן" (יתבצע), תאריך חדש (למשל "2 15/12"), או "לא". התשובה מעדכנת את הצפי בכרטיס ובתזרים.'
}
export function ackText(lines: { n: number; name: string; note: string }[]): string {
  return '✓ נשמר בכרטיס:\n' + lines.map((l) => l.n + ' → ' + l.name + (l.note ? ' · ' + l.note : '')).join('\n')
}
/** השורה ביומן הלקוח */
export function logText(who: string, day: string, item: Pick<OfficeItem, 'kind' | 'what' | 'date'>, answer: string, note: string): string {
  return (item.kind === 'coll' ? '💰 גבייה — עדכון מ' + who + ' בוואטסאפ · ' : '📲 עדכון אחרון מ' + who + ' בוואטסאפ · ') + dmy(day) + ' — ' + item.what + ': ' + answer + (note ? ' (' + note + ')' : '')
}

/** ימים ושעות: סוף יום — א׳–ה׳ מהשעה eod; גבייה — א׳–ו׳ מהשעה coll; בתחילת השבוע (weekDay) — כל השבוע */
export interface OfficeCfg { on: boolean; eod: string; coll: string; weekDay: number; collOn: boolean; eodOn: boolean; people: string[] | null }
export function officeCfg(s: Partial<OfficeCfg> | null | undefined): OfficeCfg {
  const t = (v: unknown, d: string) => /^\d{2}:\d{2}$/.test(String(v ?? '')) ? String(v) : d
  return { on: s?.on !== false, eodOn: s?.eodOn !== false, collOn: s?.collOn !== false, eod: t(s?.eod, '17:00'), coll: t(s?.coll, '08:30'), weekDay: Number.isInteger(s?.weekDay) ? Number(s!.weekDay) : 0, people: Array.isArray(s?.people) ? s!.people : null }
}
/** מה לשלוח עכשיו (שעה מקומית hh:mm ביום today). חלון של שעתיים — ריצה כל 15 דקות לא מפספסת, והמסמך של היום מונע כפילות */
export function dueNow(cfg: OfficeCfg, today: string, hm: string): { eod: boolean; coll: 'week' | 'soon' | null } {
  if (!cfg.on) return { eod: false, coll: null }
  const inWin = (from: string) => hm >= from && hm < String(+from.slice(0, 2) + 2).padStart(2, '0') + from.slice(2)
  const d = dow(today)
  return { eod: cfg.eodOn && d <= 4 && inWin(cfg.eod), coll: cfg.collOn && d <= 5 && inWin(cfg.coll) ? (d === cfg.weekDay ? 'week' : 'soon') : null }
}
/** גבייה לשאלה: בתחילת השבוע — כל השבוע; בשאר הימים — מחר ומחרתיים. ask = מה כבר נשאל על הלקוח (לאותו תאריך):
 *  שענה עליו — לא שואלים שוב; שנשאל בתחילת השבוע ולא ענה — שואלים שוב יום–יומיים לפני (פעם אחת) */
export interface CollAsk { date: string; week?: boolean; soon?: boolean; answered?: boolean }
export function collDue<T extends { date: string; ask?: CollAsk | null }>(rows: T[], kind: 'week' | 'soon', today: string): T[] {
  const w = weekOf(today), to = kind === 'week' ? w.to : addDays(today, 2), from = kind === 'week' ? today : addDays(today, 1)
  return rows.filter((r) => { const a = r.ask && r.ask.date === r.date ? r.ask : null
    return r.date >= from && r.date <= to && !(a && (a.answered || (kind === 'week' ? a.week : a.soon))) }).sort((a, b) => a.date.localeCompare(b.date))
}
