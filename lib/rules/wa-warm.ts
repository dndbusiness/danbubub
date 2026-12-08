/**
 * חימום לידים בוואטסאפ (דן 2/12: "הודעות חימום בוואטסאפ — רצף אוטומטי", "אזור לרמי שבו יהיו לידים לחימום").
 * פונקציות טהורות. השרת: lib/jobs/wa-warm.ts (כל 15 דקות, רק בשעות הפעילות) + עצירה בתשובה ב-lib/crm/whatsapp.ts.
 *   ליד בחימום: lead.warm = { on, startedAt (YYYY-MM-DD), step (ההודעה הבאה), nextAt, sent: [{ i, at }], stopWhy?, stoppedAt? }
 *   ההגדרות: settings.warm = { on, owner, perRun, steps: [{ day, text }] }
 * עצירה: הליד ענה (כל הודעה ממנו) → משימה לאחראי · "הסר" → לא שולחים לו יותר · הליד נסגר · נגמרו ההודעות.
 */
export interface WarmStep { day: number; text: string }
export interface WarmCfg { on: boolean; owner: string | null; perRun: number; steps: WarmStep[] }
export interface WarmState { on: boolean; startedAt: string; step: number; nextAt: string | null; sent?: { i: number; at: string }[]; stopWhy?: string | null; stoppedAt?: string | null }

export const DEFAULT_WARM_STEPS: WarmStep[] = [
  { day: 0, text: 'היי {שם} 👋 כאן הר-אל פתרונות מימון. השארת אצלנו פרטים לגבי מימון — זה עדיין רלוונטי? אפשר לענות כאן ונחזור אליך.' },
  { day: 3, text: '{שם}, רק מוודאים שראית 🙂 אנחנו מלווים במשכנתאות, הלוואות כנגד נכס או רכב ומימון לעסקים. לבדוק עבורך בלי התחייבות?' },
  { day: 7, text: 'היי {שם}, נשמח לשריין לך שיחה קצרה עם יועץ — מתי נוח לך?' },
  { day: 14, text: '{שם}, אם הנושא עדיין פתוח — אנחנו כאן. מספיק לענות "כן" ונציג יחזור אליך.' },
]
export const OPT_OUT_LINE = 'להסרה השב/י "הסר"'
export const LEAD_CLOSED = ['won', 'lost', 'ineligible', 'duplicate', 'credit', 'invalid']

export function warmCfg(s: Partial<WarmCfg> | null | undefined): WarmCfg {
  const x = s || {}, steps = Array.isArray(x.steps) ? x.steps.filter((st) => st && String(st.text || '').trim()).map((st) => ({ day: Math.max(0, Math.round(Number(st.day) || 0)), text: String(st.text).trim() })) : []
  return { on: x.on === true, owner: x.owner ? String(x.owner) : null, perRun: Math.min(50, Math.max(1, Number(x.perRun) || 15)), steps: (steps.length ? steps : DEFAULT_WARM_STEPS).sort((a, b) => a.day - b.day) }
}
const addDays = (d: string, k: number) => { const t = new Date(d.slice(0, 10) + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10) }
/** התחלת חימום: ההודעה הראשונה ביום ההתחלה (לפי day של הצעד הראשון) */
export function warmStart(today: string, steps: WarmStep[]): WarmState {
  return { on: true, startedAt: today, step: 0, nextAt: addDays(today, steps[0]?.day ?? 0), sent: [], stopWhy: null, stoppedAt: null }
}
/** הנוסח: {שם} = השם הפרטי; בסוף — שורת הסרה (חוק התקשורת: אפשרות להסרה בכל הודעה שיווקית) */
export function warmText(step: WarmStep, name: string | null | undefined): string {
  const first = String(name ?? '').trim().split(/\s+/)[0] || ''
  const body = step.text.replace(/\{\s*שם\s*\}/g, first).replace(/\s+([,.!?])/g, '$1').replace(/^\s*,\s*/, '').trim()
  return body + '\n\n' + OPT_OUT_LINE
}
/* דן 8/12: "מי שרשם לא — מועבר לקטגוריה פרטי כל מטרה" — לכן "לא מעוניין" כבר לא הסרה (זו תשובה "לא"); הסרה = רק בקשה מפורשת */
export const isOptOut = (text: string | null | undefined) => /^\s*(הסר|הסירו|הסרה|תסירו|תוריד(ו)? אותי|stop|unsubscribe|אל תשלחו|אל תשלחו לי)\s*[.!]*\s*$/i.test(String(text ?? ''))
const normAns = (t: string) => String(t ?? '').replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF\uFE0F]/gu, ' ').replace(/[.,!?;:"'״׳()\-–—]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
/** תשובה להודעת חימום (דן 8/12): "כן" → ליד A שעבר חימום · "לא" → "פרטי כל מטרה" · כל השאר → null (ענה — משימה, נשאר בסטטוס שלו) */
export function warmAnswer(text: string | null | undefined): 'yes' | 'no' | null {
  const n = normAns(String(text ?? '')), w = n.split(' ').filter(Boolean)
  if (!w.length) return null
  if (/^(לא|no|nope)$/.test(w[0]!) && w.length <= 4) return 'no'
  if (/^אין לי (נכס|דירה)/.test(n) || /^(לא רלוונטי|לא מעוניין|לא מעוניינת|לא צריך|לא צריכה|לא תודה)/.test(n)) return 'no'
  if (/^(כן|yes|ken|בטח|בהחלט|רלוונטי|מעוניין|מעוניינת|אשמח|ברור|אוקיי|אוקי|ok|okay)$/.test(w[0]!) && w.length <= 8) return 'yes'
  if (/^(כן|בטח|בהחלט)/.test(n) && w.length <= 8) return 'yes'
  return null
}

export type WarmAction = { act: 'send'; step: number; text: string; nextAt: string | null } | { act: 'stop'; why: 'stage' | 'replied' | 'done' | 'optout' } | { act: 'wait' }
/**
 * מה לעשות עם ליד אחד עכשיו. lastInAt = מתי הליד כתב לנו לאחרונה בוואטסאפ (waChats).
 * תשובה אחרי תחילת החימום = עצירה (גם אם עוד לא נשלחה הודעה — כנראה ענה להודעה קודמת).
 */
export function warmNext(lead: { name?: string; stage?: string; deletedAt?: string | null; warm?: WarmState | null; waOptOut?: boolean }, today: string, steps: WarmStep[], lastInAt: string | null): WarmAction {
  const w = lead.warm; if (!w || !w.on) return { act: 'wait' }
  if (lead.deletedAt || LEAD_CLOSED.includes(lead.stage || 'new')) return { act: 'stop', why: 'stage' }
  if (lead.waOptOut) return { act: 'stop', why: 'optout' }
  const firstSent = (w.sent || [])[0]?.at || null
  if (lastInAt && firstSent && lastInAt > firstSent) return { act: 'stop', why: 'replied' }
  if (w.step >= steps.length) return { act: 'stop', why: 'done' }
  if (!w.nextAt || w.nextAt > today) return { act: 'wait' }
  const st = steps[w.step]!, nx = steps[w.step + 1]
  return { act: 'send', step: w.step, text: warmText(st, lead.name), nextAt: nx ? addDays(w.startedAt, nx.day) : null }
}
/** מועמד לחימום: ליד פתוח עם נייד, לא בחימום, לא ביקש הסרה, ובלי תזוזה N ימים */
export function warmCandidate(l: { stage?: string; phone?: string; warm?: WarmState | null; waOptOut?: boolean; dupOf?: string | null; deletedAt?: string | null; updatedAt?: string; createdAt?: string; lastCallAt?: string }, today: string, idleDays: number): boolean {
  if (!l || l.deletedAt || l.dupOf || l.waOptOut || (l.warm && l.warm.on) || LEAD_CLOSED.includes(l.stage || 'new')) return false
  if (!/^0?5\d{8}$|^9725\d{8}$/.test(String(l.phone ?? '').replace(/\D/g, ''))) return false
  const last = [l.updatedAt, l.lastCallAt, l.createdAt].filter(Boolean).sort().pop() || ''
  return !!last && last.slice(0, 10) <= addDays(today, -idleDays)
}

/* ── 📵 "אין מענה" — 50 ביום (דן 8/12: "כל יום 50 וואצפים חימום ללידים הטובים ביותר של אין מענה, מהחדש לישן") ──
   הודעה אחת (לא רצף) לליד בסטטוס "אין מענה". אותו מנגנון כמו החימום: lead.warm = { …, seq: 'na' } — נשלח מהשרת בשעות הפעילות,
   תשובה עוצרת ופותחת משימה, "הסר" = הסרה. הבחירה היומית: הסיווג הפנימי קודם (⭐ אבינועם → A → B → C), ובתוך כל סיווג — מהחדש לישן.
   ההגדרות: settings.waNa = { on, perDay, text, lastDay } */
export const NA_TEXT = 'היי {שם},\nהשארת אצלנו פנייה בנוגע להלוואה. ניסינו להשיג אותך, אך לא הצלחנו.\nמתי יהיה לך נוח שנחזור אליך לשיחה?\n\nהר-אל פתרונות מימון'
export interface NaCfg { on: boolean; perDay: number; text: string; lastDay: string | null }
export function naCfg(s: Partial<NaCfg> | null | undefined): NaCfg { return dailyCfg('na', s) }
export const naSteps = (c: NaCfg): WarmStep[] => [{ day: 0, text: c.text }]
export const isNaSeq = (w: WarmState | null | undefined) => !!w && (w as WarmState & { seq?: string }).seq === 'na'
/** מועמד: "אין מענה", נייד, לא בחימום עכשיו, לא קיבל כבר את ההודעה הזו, לא ביקש הסרה, לא נדל״ן (ההודעה על הלוואה) */
export function naCandidate(l: Parameters<typeof dailyCandidate>[1]): boolean { return dailyCandidate('na', l) }
/** הסדר: pri (0 = אבינועם, 1 = A, 2 = B, 3 = C; לא ידוע = 9) ואז מהחדש לישן */
export function naPick<T extends { id: string; createdAt?: string }>(leads: T[], n: number, pri: (l: T) => number = () => 9): T[] {
  return leads.slice().sort((a, b) => pri(a) - pri(b) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0, Math.max(0, n))
}
export const naStart = (today: string): WarmState & { seq: 'na' } => ({ on: true, startedAt: today, step: 0, nextAt: today, sent: [], stopWhy: null, stoppedAt: null, seq: 'na' })

/* ── 🔁 פולו אפ — 20 ביום (דן 8/12: "הודעה לפולו אפ מהחדש לישן 20 ביום") — אותו מנגנון כמו "אין מענה", בלי הסיווג: מהחדש לישן ── */
export const FU_TEXT = 'היי {שם},\nדיברת איתנו בעבר בנוגע להלוואה כנגד נכס. רציתי לבדוק אם זה רלוונטי עבורך?\n\nהר-אל פתרונות מימון חכמים'
export type DailyKind = 'na' | 'fu'
export const DAILY: Record<DailyKind, { stage: string; perDay: number; text: string; grade: boolean; key: 'waNa' | 'waFu'; label: string }> = {
  na: { stage: 'noanswer', perDay: 50, text: NA_TEXT, grade: true, key: 'waNa', label: 'אין מענה' },
  fu: { stage: 'followup', perDay: 20, text: FU_TEXT, grade: false, key: 'waFu', label: 'פולו אפ' },
}
export function dailyCfg(kind: DailyKind, s: Partial<NaCfg> | null | undefined): NaCfg {
  const x = s || {}, D = DAILY[kind]
  return { on: x.on === true, perDay: Math.min(200, Math.max(1, Math.round(Number(x.perDay) || D.perDay))), text: String(x.text || '').trim() || D.text, lastDay: x.lastDay ? String(x.lastDay) : null }
}
type WaSent = Partial<Record<DailyKind | 'new', string>>
/** מועמד להודעה היומית: בסטטוס של ההודעה, נייד, לא נדל״ן, לא בחימום עכשיו, לא קיבל אותה כבר, לא ביקש הסרה */
export function dailyCandidate(kind: DailyKind, l: { stage?: string; phone?: string; warm?: (WarmState & { seq?: string }) | null; waSent?: WaSent | null; waOptOut?: boolean; dupOf?: string | null; deletedAt?: string | null; division?: string | null }): boolean {
  if (!l || l.deletedAt || l.dupOf || l.waOptOut || (l.stage || 'new') !== DAILY[kind].stage || l.division === 'realestate') return false
  if ((l.waSent && l.waSent[kind]) || (l.warm && (l.warm.on || l.warm.seq === kind))) return false
  return /^0?5\d{8}$|^9725\d{8}$/.test(String(l.phone ?? '').replace(/\D/g, ''))
}
export const dailyStart = (kind: DailyKind, today: string) => ({ ...naStart(today), seq: kind })
export const dailySeq = (w: WarmState | null | undefined): DailyKind | null => { const q = (w as (WarmState & { seq?: string }) | null | undefined)?.seq; return q === 'na' || q === 'fu' ? q : null }

/* ── 👋 ליד חדש — הודעת פתיחה אוטומטית (דן 8/12: "כל ליד חדש אוטומטית יקבל את ההודעה בין 8:00-20:00; מה שנכנס אחרי 20:00 — בבוקר") ──
   רק לידים שנכנסו אחרי ההפעלה (since) — לא שולחים לכל המאגר הישן. ההודעה פעם אחת (waSent.new), מהמספר של העסק */
export const NEW_TEXT = 'היי {שם},\nהשארת אצלנו פנייה בנוגע להלוואה.\nנשמח לבדוק עבורך אפשרות להלוואה כנגד נכס, בריבית אטרקטיבית ובסכומים החל מ־200,000 ₪.\n\nההלוואה יכולה לשמש לאיחוד הלוואות או לכל מטרה, ולסייע בריכוז ההחזרים להחזר חודשי אחד, ברור ומסודר.\n\nהאם זה רלוונטי עבורך?'
export interface NewCfg { on: boolean; since: string | null; from: number; to: number; shabbat: boolean; text: string }
export function newCfg(s: Partial<NewCfg> | null | undefined): NewCfg {
  const x = s || {}, h = (v: unknown, d: number) => { const k = Number(v); return Number.isFinite(k) && k >= 0 && k <= 24 ? Math.round(k) : d }
  return { on: x.on === true, since: x.since ? String(x.since) : null, from: h(x.from, 8), to: h(x.to, 20), shabbat: x.shabbat === true, text: String(x.text || '').trim() || NEW_TEXT }
}
/** בתוך חלון השליחה (שעון ישראל): from ≤ שעה < to; בשבת — רק אם סומן */
export function newInWindow(nowIso: string, c: NewCfg): boolean {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', weekday: 'short', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(nowIso)).map((x) => [x.type, x.value]))
  const hr = Number(p.hour) % 24
  return (c.shabbat || p.weekday !== 'Sat') && hr >= c.from && hr < c.to
}
export function newCandidate(l: { stage?: string; phone?: string; warm?: WarmState | null; waSent?: WaSent | null; waOptOut?: boolean; dupOf?: string | null; deletedAt?: string | null; division?: string | null; source?: string | null; createdAt?: string }, c: NewCfg): boolean {
  if (!c.since || !l || l.deletedAt || l.dupOf || l.waOptOut || l.division === 'realestate' || l.source === 'whatsapp') return false
  if (!l.createdAt || l.createdAt < c.since || (l.waSent && l.waSent.new) || (l.warm && l.warm.on) || LEAD_CLOSED.includes(l.stage || 'new')) return false
  return /^0?5\d{8}$|^9725\d{8}$/.test(String(l.phone ?? '').replace(/\D/g, ''))
}

/* ── 🛡️ הדרגה — שהמספר לא ייחסם (דן 8/12: "תעשה בהדרגה שהחשבון לא יחסם, במינון נכון") ──
   כל ההודעות האוטומטיות ללידים (פתיחה, אין מענה, פולו אפ, רצף החימום) חולקות תקרה יומית אחת שעולה בהדרגה מיום ההתחלה:
   יום 1 — start, כל יום עוד step, עד max. ובתוך היום — מתפזרות לאורך השעות (כל ריצה שולחת רק את החלק שלה), לא בבת אחת.
   מספר חדש → "התחל הדרגה מחדש" (since = היום). settings.waRamp = { on, since, start, step, max } */
export interface RampCfg { on: boolean; since: string | null; start: number; step: number; max: number }
export function rampCfg(s: Partial<RampCfg> | null | undefined): RampCfg {
  const x = s || {}, k = (v: unknown, d: number, lo: number, hi: number) => { const q = Number(v); return Number.isFinite(q) && v !== '' && v != null ? Math.min(hi, Math.max(lo, Math.round(q))) : d }
  return { on: x.on !== false, since: x.since ? String(x.since).slice(0, 10) : null, start: k(x.start, 20, 1, 500), step: k(x.step, 10, 0, 200), max: k(x.max, 120, 1, 1000) }
}
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10) + 'T12:00:00Z') - Date.parse(a.slice(0, 10) + 'T12:00:00Z')) / 864e5)
/** התקרה להיום: start + step × (ימים מההתחלה), עד max. בלי הדרגה — אין תקרה */
export function rampCap(c: RampCfg, today: string): number {
  if (!c.on) return Number.POSITIVE_INFINITY
  const d = c.since ? Math.max(0, dayDiff(c.since, today)) : 0
  return Math.min(c.max, c.start + c.step * d)
}
/** כמה לשלוח בריצה הזו: מה שנשאר להיום, מחולק בריצות (כל 15 דקות) שנשארו עד סוף החלון. nowMin = דקות מחצות בשעון ישראל */
export function runQuota(cap: number, sentToday: number, nowMin: number, toHour = 20, everyMin = 15): number {
  const left = Math.max(0, cap - sentToday); if (!left) return 0
  if (!Number.isFinite(left)) return Number.POSITIVE_INFINITY
  const runs = Math.max(1, Math.floor((toHour * 60 - nowMin) / everyMin))
  return Math.min(left, Math.ceil(left / runs))
}
