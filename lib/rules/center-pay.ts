/**
 * שכר ועמלות לנציג מוקד (דן 16/12 — רמי על לידי אפטר יו). פונקציות טהורות; החודש וה"עכשיו" — ארגומנטים.
 *
 *  · שעות: 45 ₪ לשעה לפי שעון הנוכחות.
 *  · הלוואה מהירה (פרטית) / רכב — עמלה רק על מה שנגבה בפועל, מהשכ״ט לפני מע״מ:
 *      10% מהעסקה הראשונה; 20 עסקאות בחודש (1–30) → 15% רטרו על כל עסקאות החודש. הספירה מתאפסת כל חודש.
 *      "עסקה בחודש" = תיק שנגבה ממנו כסף בחודש.
 *  · ליד לנכס שהנציג העביר (🔥 ליד רותח) — מהעסקה הראשונה: נחתם = 300 · בוצע כנגד גבייה (הגבייה הראשונה) = 1,500.
 */

export interface CenterTerms { hourly: number; quickPct: number; quickPctTop: number; quickTop: number; propSign: number; propExec: number }
export const CENTER_TERMS: CenterTerms = { hourly: 45, quickPct: 10, quickPctTop: 15, quickTop: 20, propSign: 300, propExec: 1500 }

export type DealKind = 'quick' | 'property' | 'other'
export interface PayDeal {
  id: string; name: string; kind: DealKind
  signedAt: string | null              /* ISO — כשנפתח התיק (נחתם) */
  income: { date: string; net: number }[] /* גבייה מהלקוח, לפני מע״מ */
}
export interface AttDay { date: string; inAt?: string | null; outAt?: string | null; lastActive?: string | null }

export interface PayLine { dealId: string; name: string; kind: DealKind; what: string; base: number; rate: number | null; amount: number }
export interface CenterPay {
  month: string; hours: number; hoursPay: number
  quickDeals: number; quickRate: number; quickCollected: number; quickPay: number
  propSigned: number; propExecuted: number; propPay: number
  lines: PayLine[]; total: number
  toTop: number /* כמה עסקאות עוד חסרות ל-15% החודש */
}

const r2 = (x: number) => Math.round(x * 100) / 100
const inMonth = (iso: string | null | undefined, month: string) => !!iso && String(iso).slice(0, 7) === month

/** דקות עבודה ביום: כניסה → יציאה (או הפעילות האחרונה כשאין יציאה). שלילי / חסר = 0 */
export function dayMinutes(d: AttDay): number {
  const a = d.inAt ? Date.parse(d.inAt) : NaN, b = Date.parse(String(d.outAt || d.lastActive || ''))
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0
  return Math.round((b - a) / 60000)
}

export function centerPay(month: string, deals: PayDeal[], days: AttDay[], t: CenterTerms = CENTER_TERMS): CenterPay {
  const minutes = days.filter((d) => inMonth(d.date, month)).reduce((s, d) => s + dayMinutes(d), 0)
  const hours = r2(minutes / 60), hoursPay = r2(hours * t.hourly)
  const lines: PayLine[] = []

  /* מהירה / רכב: מה שנגבה החודש */
  const quick = deals.filter((d) => d.kind === 'quick').map((d) => ({ d, got: r2(d.income.filter((x) => inMonth(x.date, month)).reduce((s, x) => s + (Number(x.net) || 0), 0)) })).filter((x) => x.got > 0)
  const quickDeals = quick.length, quickRate = quickDeals >= t.quickTop ? t.quickPctTop : t.quickPct
  for (const x of quick) lines.push({ dealId: x.d.id, name: x.d.name, kind: 'quick', what: 'נגבה החודש', base: x.got, rate: quickRate, amount: r2(x.got * quickRate / 100) })
  const quickCollected = r2(quick.reduce((s, x) => s + x.got, 0))
  const quickPay = r2(lines.filter((l) => l.kind === 'quick').reduce((s, l) => s + l.amount, 0))

  /* ליד לנכס: נחתם החודש = 300 · הגבייה הראשונה החודש = 1,500 */
  let propSigned = 0, propExecuted = 0
  for (const d of deals.filter((x) => x.kind === 'property')) {
    if (inMonth(d.signedAt, month)) { propSigned++; lines.push({ dealId: d.id, name: d.name, kind: 'property', what: 'נחתם', base: 0, rate: null, amount: t.propSign }) }
    const first = d.income.filter((x) => (Number(x.net) || 0) > 0).map((x) => x.date).sort()[0]
    if (inMonth(first, month)) { propExecuted++; lines.push({ dealId: d.id, name: d.name, kind: 'property', what: 'בוצע ונגבה', base: 0, rate: null, amount: t.propExec }) }
  }
  const propPay = r2(propSigned * t.propSign + propExecuted * t.propExec)

  return { month, hours, hoursPay, quickDeals, quickRate, quickCollected, quickPay, propSigned, propExecuted, propPay, lines,
    total: r2(hoursPay + quickPay + propPay), toTop: Math.max(0, t.quickTop - quickDeals) }
}

/** סוג העסקה לעמלה: ליד שהנציג העביר כרותח = נכס; הלוואה פרטית / רכב שהוא החתים = מהירה; אחרת — לא בתוכנית */
export function dealKind(product: string | null | undefined, hotByMe: boolean): DealKind {
  if (hotByMe) return 'property'
  return ['private_loan', 'car_loan', 'vehicle_lien'].includes(String(product || '')) ? 'quick' : 'other'
}
