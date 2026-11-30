/**
 * הבוט של הוואטסאפ (דן 30/11: "בואו נבנה את הבוט בצורה חכמה") — פונקציות טהורות. החיבור לשרת: lib/crm/wa-bot.ts.
 *   1. זיהוי סוג המסמך — הצעה של Claude בלבד (הנחיה 17); כאן: הרשימה, וההתאמה לפריט ברשימת המסמכים של התיק.
 *   2. אישור קבלה ללקוח — "קיבלנו, תודה. עדיין חסר: …".
 *   3. שיחה ראשונה עם ליד חדש — מחוץ לשעות הפעילות הבוט שואל כמה שאלות קצרות וממלא את כרטיס הליד.
 *   4. פקודות לצוות מהנייד — "סטטוס כהן", "חסר כהן", "משימה כהן: להתקשר מחר".
 */

/* ── 1. סוגי מסמכים ── */
export const DOC_TYPES = [
  { key: 'id', label: 'ת״ז / ספח', words: ['תז', 'זהות', 'ספח'] },
  { key: 'payslip', label: 'תלוש שכר', words: ['תלוש', 'תלושי', 'משכורת', 'שכר'] },
  { key: 'bank', label: 'דף עו״ש / תדפיס בנק', words: ['עוש', 'עובר', 'ושב', 'תדפיס', 'בנק'] },
  { key: 'tabu', label: 'נסח טאבו / אישור זכויות', words: ['נסח', 'טאבו', 'זכויות'] },
  { key: 'credit', label: 'דוח אשראי / נתוני אשראי', words: ['אשראי', 'bdi'] },
  { key: 'tax', label: '106 / שומה / דוח שנתי', words: ['106', 'שומה', 'שומת'] },
  { key: 'loans', label: 'דוח יתרות / הלוואות', words: ['יתרות', 'הלוואה', 'הלוואות', 'משכנתא'] },
  { key: 'car', label: 'רישיון רכב', words: ['רישיון', 'רישוי', 'רכב'] },
  { key: 'contract', label: 'חוזה / הסכם', words: ['חוזה', 'הסכם'] },
  { key: 'other', label: 'אחר', words: [] as string[] },
] as const
export type DocTypeKey = (typeof DOC_TYPES)[number]['key']
export const docTypeLabel = (k: string) => DOC_TYPES.find((d) => d.key === k)?.label ?? 'מסמך'

/* גרשיים בתוך מילה נמחקים (ת״ז → תז, עו״ש → עוש); שאר הפיסוק = רווח */
const toks = (s: unknown) => String(s ?? '').replace(/[\u0591-\u05C7"\u05F4'\u05F3]/g, '').replace(/[.,\-\u2013\u2014()/:+]/g, ' ').toLowerCase().split(/\s+/).filter((w) => w.length >= 2)
export interface CheckItem { label: string; status?: string }
/** הפריט ברשימת המסמכים של התיק שמתאים לסוג (רק פריט שעוד לא התקבל). -1 = אין */
export function matchChecklist(type: string, items: CheckItem[]): number {
  const t = DOC_TYPES.find((d) => d.key === type); if (!t || !t.words.length) return -1
  const want = new Set<string>(t.words)
  return (items || []).findIndex((i) => i && i.status !== 'done' && i.status !== 'na' && toks(i.label).some((w) => want.has(w) || [...want].some((x) => w.startsWith(x))))
}
export const missingOf = (items: CheckItem[], skip: number[] = []) => (items || []).map((i, ix) => ({ i, ix })).filter(({ i, ix }) => i && i.status !== 'done' && i.status !== 'na' && !skip.includes(ix)).map(({ i }) => i.label)

/* ── 2. אישור קבלה ── */
export function ackText(name: string, n: number, missing: string[]): string {
  const first = String(name || '').trim().split(/\s+/)[0] || ''
  return 'תודה' + (first ? ' ' + first : '') + ', קיבלנו ' + (n === 1 ? 'את המסמך' : n + ' מסמכים') + ' 🙏' +
    (missing.length ? '\nעדיין חסר לנו:\n' + missing.slice(0, 12).map((m) => '• ' + m).join('\n') + (missing.length > 12 ? '\n…ועוד ' + (missing.length - 12) : '') : '\nנבדוק ונעדכן אותך.')
}

/* ── 3. שעות פעילות ושיחה ראשונה ── */
export interface BotHours { days: Record<string, [string, string] | null> } /* 0=ראשון … 6=שבת, "HH:MM" */
export const DEFAULT_HOURS: BotHours = { days: { 0: ['09:00', '19:00'], 1: ['09:00', '19:00'], 2: ['09:00', '19:00'], 3: ['09:00', '19:00'], 4: ['09:00', '19:00'], 5: ['09:00', '13:00'], 6: null } }
/** האם עכשיו בשעות הפעילות (שעון ישראל) */
export function isWorkHours(nowIso: string, h: BotHours = DEFAULT_HOURS): boolean {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(nowIso))
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.find((x) => x.type === 'weekday')!.value)
  const hm = p.find((x) => x.type === 'hour')!.value + ':' + p.find((x) => x.type === 'minute')!.value, r = (h.days ?? DEFAULT_HOURS.days)[String(wd)]
  return !!r && !!r[0] && !!r[1] && hm >= r[0] && hm < r[1] /* שעה חסרה (רק "מ-" בלי "עד") = סגור */
}
export interface BotQ { key: string; q: string; opts?: string[] }
export const DEFAULT_QS: BotQ[] = [
  { key: 'name', q: 'איך קוראים לך? (שם מלא)' },
  { key: 'need', q: 'במה נוכל לעזור?', opts: ['משכנתא / מחזור משכנתא', 'הלוואה כנגד נכס', 'הלוואה כנגד רכב', 'מימון לעסק', 'אחר'] },
  { key: 'amount', q: 'מה הסכום המשוער שאתה צריך? (במספר, למשל 300000)' },
  { key: 'property', q: 'יש בבעלותך נכס (דירה / בית)?', opts: ['כן', 'לא'] },
]
export const askQ = (q: BotQ) => q.q + (q.opts ? '\n' + q.opts.map((o, i) => (i + 1) + '. ' + o).join('\n') + '\n(אפשר לענות במספר)' : '')
export interface BotState { step: number; answers: Record<string, string>; startedAt: string; done?: boolean }
/** תשובה לשאלה עם אפשרויות: מספר מהרשימה או הטקסט עצמו */
function readAnswer(q: BotQ, text: string): string | null {
  const t = String(text || '').trim(); if (!t) return null
  if (q.opts) { const m = t.match(/^(\d{1,2})\.?$/); if (m) { const o = q.opts[Number(m[1]) - 1]; return o ?? null } const hit = q.opts.find((o) => o.split(/[ /]+/).some((w) => w.length > 1 && t.includes(w))); return hit ?? t.slice(0, 200) }
  if (q.key === 'amount') { const d = t.replace(/[,\s₪]/g, '').match(/(\d+(?:\.\d+)?)\s*(אלף|k|מיליון|מליון)?/i); if (!d) return null; let v = Number(d[1]); if (/אלף|k/i.test(d[2] || '')) v *= 1000; if (/מיליון|מליון/.test(d[2] || '')) v *= 1e6; return String(Math.round(v)) }
  return t.slice(0, 200)
}
/** צעד בשיחה: התחלה (text = null) → ברכה + שאלה ראשונה; תשובה → השאלה הבאה; בסוף → סיכום ותודה */
export function botStep(state: BotState | null, text: string | null, nowIso: string, qs: BotQ[] = DEFAULT_QS, company = 'הר-אל פתרונות מימון'):
  { state: BotState; reply: string; done: boolean } {
  if (!state) return { state: { step: 0, answers: {}, startedAt: nowIso }, done: false,
    reply: 'שלום 👋 הגעת ל' + company + '.\nאנחנו כרגע מחוץ לשעות הפעילות — כמה שאלות קצרות, ונציג יחזור אליך מוכן.\n\n' + askQ(qs[0]!) }
  if (state.done) return { state, reply: '', done: true }
  const q = qs[state.step]; if (!q) return { state: { ...state, done: true }, reply: '', done: true }
  const a = readAnswer(q, text || '')
  if (a == null) return { state, done: false, reply: q.key === 'amount' ? 'לא הבנתי את הסכום — אפשר לכתוב במספרים, למשל 300000' : askQ(q) }
  const answers = { ...state.answers, [q.key]: a }, next = state.step + 1
  if (next >= qs.length) return { state: { ...state, step: next, answers, done: true }, done: true,
    reply: 'תודה' + (answers.name ? ' ' + String(answers.name).split(/\s+/)[0] : '') + '! קיבלנו את הפרטים. נציג יחזור אליך בשעות הפעילות הקרובות 🙏' }
  return { state: { ...state, step: next, answers }, done: false, reply: askQ(qs[next]!) }
}
export function botSummary(answers: Record<string, string>, qs: BotQ[] = DEFAULT_QS): string {
  return qs.filter((q) => answers[q.key]).map((q) => (q.key === 'name' ? 'שם' : q.key === 'need' ? 'צורך' : q.key === 'amount' ? 'סכום' : q.key === 'property' ? 'נכס בבעלות' : q.key) + ': ' +
    (q.key === 'amount' && /^\d+$/.test(answers[q.key]!) ? Number(answers[q.key]).toLocaleString('he-IL') + ' ₪' : answers[q.key])).join(' · ')
}

/* ── 4. פקודות לצוות ── */
export type StaffCmd = { cmd: 'status' | 'missing'; query: string } | { cmd: 'task'; query: string; text: string; due: string | null } | { cmd: 'help' }
/** "סטטוס כהן" · "חסר כהן" / "מסמכים כהן" · "משימה כהן: להתקשר מחר" (היום / מחר / 5/12) · "עזרה". null = לא פקודה */
export function parseStaffCmd(text: string, todayIso: string): StaffCmd | null {
  const t = String(text || '').trim(); if (!t) return null
  if (/^(עזרה|פקודות|\?)$/.test(t)) return { cmd: 'help' }
  let m = t.match(/^(סטטוס|מצב)\s+(.{2,60})$/); if (m) return { cmd: 'status', query: m[2]!.trim() }
  m = t.match(/^(חסר|חסרים|מסמכים)\s+(.{2,60})$/); if (m) return { cmd: 'missing', query: m[2]!.trim() }
  m = t.match(/^משימה\s+([^:]{2,60}):\s*(.{2,300})$/s)
  if (m) { const body = m[2]!.trim(); return { cmd: 'task', query: m[1]!.trim(), text: body, due: dueFrom(body, todayIso) } }
  return null
}
function dueFrom(s: string, todayIso: string): string | null {
  const d0 = new Date(todayIso.slice(0, 10) + 'T12:00:00Z'), add = (k: number) => new Date(d0.getTime() + k * 864e5).toISOString().slice(0, 10)
  if (/מחרתיים/.test(s)) return add(2); if (/מחר/.test(s)) return add(1); if (/היום/.test(s)) return add(0)
  const m = s.match(/(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/); if (!m) return null
  let y = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : d0.getUTCFullYear(); const mo = Number(m[2]), d = Number(m[1])
  if (!m[3] && (mo < d0.getUTCMonth() + 1 || (mo === d0.getUTCMonth() + 1 && d < d0.getUTCDate()))) y++
  return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0') : null
}
export const HELP_TEXT = 'פקודות לבוט:\n• סטטוס <שם / טלפון> — איפה התיק עומד\n• חסר <שם / טלפון> — אילו מסמכים חסרים\n• משימה <שם>: <מה לעשות> (היום / מחר / 5/12)\n• לקוח: <שם> — המסמכים הבאים שתשלח יישמרו אצלו\nאו פשוט לשלוח מסמך עם שם הלקוח בכיתוב.'
export const STAGE_LABEL: Record<string, string> = { prospect: 'לקוח פוטנציאלי', signed_collecting_docs: 'חתם / איסוף מסמכים', submitted: 'הוגש לגוף מממן', approved_in_principle: 'אישור עקרוני', appraisal: 'שמאות', lawyer_signing: 'חתימה אצל עו״ד', execution: 'ביצוע', post_execution: 'השלמות לאחר ביצוע', completed: 'הושלמה העסקה' }
export function statusText(c: { name?: string; stage?: string; status?: string; nextAction?: { text?: string; date?: string } | null; checklist?: CheckItem[] }, openTasks: { title: string; due?: string | null }[]): string {
  const miss = missingOf(c.checklist || []), items = (c.checklist || []).length
  return '*' + (c.name || 'לקוח') + '*\nשלב: ' + (STAGE_LABEL[c.stage || ''] || c.stage || '—') + (c.status && c.status !== 'open' ? ' (' + ({ won: 'נסגר', hold: 'בהמתנה', lost: 'לא רלוונטי', cancelled: 'בוטל' } as Record<string, string>)[c.status] + ')' : '') +
    (c.nextAction && c.nextAction.text ? '\nהצעד הבא: ' + c.nextAction.text + (c.nextAction.date ? ' (' + c.nextAction.date.split('-').reverse().join('/') + ')' : '') : '') +
    (items ? '\nמסמכים: ' + (items - miss.length) + '/' + items + ' התקבלו' : '') +
    (openTasks.length ? '\nמשימות פתוחות:\n' + openTasks.slice(0, 5).map((t) => '• ' + t.title + (t.due ? ' (' + t.due.split('-').reverse().join('/') + ')' : '')).join('\n') : '')
}

/** הצורך מהבוט → סוג הליד במערכת (LEAD_TYPES בדף) */
export function needToType(need: string | undefined): string | null {
  const t = String(need || ''); return /רכב/.test(t) ? 'רכב' : /עסק/.test(t) ? 'עסקים' : /משכנתא|נכס/.test(t) ? 'נכסים' : null
}
/** תאריך הפתיחה הבא (שעון ישראל, YYYY-MM-DD): היום אם עוד לא נפתח, אחרת היום הבא עם שעות */
export function nextOpenDate(nowIso: string, h: BotHours = DEFAULT_HOURS): string {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  for (let k = 0; k < 8; k++) {
    const p = f.formatToParts(new Date(Date.parse(nowIso) + k * 864e5)), g = (t: string) => p.find((x) => x.type === t)!.value
    const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(g('weekday')), r = (h.days ?? DEFAULT_HOURS.days)[String(wd)]
    if (r && r[0] && r[1] && (k > 0 || g('hour') + ':' + g('minute') < r[0])) return g('year') + '-' + g('month') + '-' + g('day')
  }
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(nowIso)) /* אין שעות בכלל — היום */
}
/** ההגדרות של הבוט (settings/main.waBot) עם ברירות מחדל — הכל פעיל, שעות א׳–ה׳ 9–19, ו׳ 9–13 */
export interface BotCfg { docType: boolean; ack: boolean; leadBot: boolean; cmds: boolean; hours: BotHours }
export function botCfg(s: Partial<BotCfg> | null | undefined): BotCfg {
  const x = s || {}, on = (v: unknown) => v !== false
  return { docType: on(x.docType), ack: on(x.ack), leadBot: on(x.leadBot), cmds: on(x.cmds), hours: x.hours && x.hours.days ? x.hours : DEFAULT_HOURS }
}
