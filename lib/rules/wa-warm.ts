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
export const isOptOut = (text: string | null | undefined) => /^\s*(הסר|הסירו|הסרה|תסירו|stop|unsubscribe|לא מעוניין|לא מעוניינת|אל תשלחו)\s*[.!]*\s*$/i.test(String(text ?? ''))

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
