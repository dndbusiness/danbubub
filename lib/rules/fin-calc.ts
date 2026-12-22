/**
 * מחשבונים (דן 22/12: "כל כלי הנהלת החשבונות עם התחשיבים"): שכר ברוטו → נטו, עצמאי — רווח → נטו, מע״מ לתקופה,
 * תמהיל משכנתא ומגבלות בנק ישראל, הכנסה מוכרת וכושר החזר. פונקציות טהורות; התוצאה מוצגת במסך עם פירוק לכל שורה.
 * אין כאן הפקת מסמכים (תלוש / דוח) — רק חישוב. המקדמים לשנת המס בטבלה אחת למטה — לאישור רואה החשבון.
 */

export interface TaxYear {
  year: number
  /** מדרגות מס הכנסה שנתיות: עד limit בשיעור rate */
  brackets: { limit: number; rate: number }[]
  creditPointMonthly: number
  /** ביטוח לאומי + מס בריאות: עד low בשיעור מופחת, מעליו מלא, עד max */
  bl: { low: number; max: number; emp: { blLow: number; blHigh: number; hLow: number; hHigh: number }; employer: { low: number; high: number }; self: { blLow: number; blHigh: number; hLow: number; hHigh: number } }
  /** זיכוי על הפרשת עובד לפנסיה: 35% מההפרשה, עד 7% מהשכר המבוטח עד התקרה */
  pensionCredit: { rate: number; pctCap: number; salaryCap: number }
  vatRate: number
}

/** 2026 — המדרגות ונקודת הזיכוי מוקפאות 2025–2027; ב"ל לפי 2025 עם תקרה מעודכנת. לאישור רו״ח לפני שימוש מול לקוח. */
export const TAX_2026: TaxYear = {
  year: 2026,
  brackets: [
    { limit: 84120, rate: 0.10 }, { limit: 120720, rate: 0.14 }, { limit: 193800, rate: 0.20 }, { limit: 269280, rate: 0.31 },
    { limit: 560280, rate: 0.35 }, { limit: 721560, rate: 0.47 }, { limit: Infinity, rate: 0.50 },
  ],
  creditPointMonthly: 242,
  bl: {
    low: 7522, max: 51910,
    emp: { blLow: 0.0104, blHigh: 0.07, hLow: 0.0323, hHigh: 0.0517 },
    employer: { low: 0.0451, high: 0.076 },
    self: { blLow: 0.0447, blHigh: 0.1283, hLow: 0.0323, hHigh: 0.0517 },
  },
  pensionCredit: { rate: 0.35, pctCap: 0.07, salaryCap: 9700 },
  vatRate: 0.18,
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }

export interface TaxLine { from: number; to: number; rate: number; amount: number }
/** מס שנתי לפני זיכויים, עם פירוק לפי מדרגה */
export function incomeTaxAnnual(taxable: number, C: TaxYear = TAX_2026): { tax: number; lines: TaxLine[]; marginal: number } {
  const t = Math.max(0, num(taxable)), lines: TaxLine[] = []
  let prev = 0, tax = 0, marginal = C.brackets[0]?.rate ?? 0
  for (const b of C.brackets) {
    if (t <= prev) break
    const top = Math.min(t, b.limit), amount = (top - prev) * b.rate
    lines.push({ from: prev, to: top, rate: b.rate, amount: r2(amount) })
    tax += amount; marginal = b.rate; prev = b.limit
  }
  return { tax: r2(tax), lines, marginal }
}

/** ב"ל ובריאות על בסיס חודשי (עד התקרה) */
function blSplit(base: number, rates: { blLow: number; blHigh: number; hLow: number; hHigh: number }, C: TaxYear) {
  const b = Math.min(Math.max(0, base), C.bl.max), lo = Math.min(b, C.bl.low), hi = Math.max(0, b - C.bl.low)
  return { bl: r2(lo * rates.blLow + hi * rates.blHigh), health: r2(lo * rates.hLow + hi * rates.hHigh) }
}

export interface SalaryInput { gross: number; taxBenefits?: number; creditPoints?: number; pensionPct?: number; employerPensionPct?: number; severancePct?: number }
export interface SalaryResult {
  gross: number; taxable: number; taxBeforeCredits: number; creditPoints: number; pointsCredit: number; pensionCredit: number; incomeTax: number
  bl: number; health: number; pension: number; net: number; marginal: number; brackets: TaxLine[]
  employer: { bl: number; pension: number; severance: number; cost: number }
}
/** שכר חודשי ברוטו → נטו (בקירוב, לבדיקה ולתכנון; לא תלוש) */
export function salaryNet(i: SalaryInput, C: TaxYear = TAX_2026): SalaryResult {
  const gross = Math.max(0, num(i.gross)), ben = Math.max(0, num(i.taxBenefits)), taxable = gross + ben
  const pts = i.creditPoints == null || (i.creditPoints as unknown) === '' ? 2.25 : Math.max(0, num(i.creditPoints))
  const pPct = i.pensionPct == null ? 0.06 : Math.max(0, num(i.pensionPct))
  const yr = incomeTaxAnnual(taxable * 12, C), taxBefore = r2(yr.tax / 12)
  const pointsCredit = r2(pts * C.creditPointMonthly)
  const pension = r2(gross * pPct)
  const pensionCredit = r2(C.pensionCredit.rate * Math.min(pension, C.pensionCredit.pctCap * Math.min(gross, C.pensionCredit.salaryCap)))
  const incomeTax = r2(Math.max(0, taxBefore - pointsCredit - pensionCredit))
  const { bl, health } = blSplit(taxable, C.bl.emp, C)
  const net = r2(gross - incomeTax - bl - health - pension)
  const eb = Math.min(taxable, C.bl.max), ebl = r2(Math.min(eb, C.bl.low) * C.bl.employer.low + Math.max(0, eb - C.bl.low) * C.bl.employer.high)
  const ep = r2(gross * (i.employerPensionPct == null ? 0.065 : num(i.employerPensionPct))), es = r2(gross * (i.severancePct == null ? 0.0833 : num(i.severancePct)))
  return { gross, taxable, taxBeforeCredits: taxBefore, creditPoints: pts, pointsCredit, pensionCredit, incomeTax, bl, health, pension, net, marginal: yr.marginal, brackets: yr.lines,
    employer: { bl: ebl, pension: ep, severance: es, cost: r2(gross + ebl + ep + es) } }
}

export interface SelfResult { profit: number; bl: number; health: number; blDeduction: number; taxable: number; taxBeforeCredits: number; pointsCredit: number; incomeTax: number; net: number; monthlyNet: number; marginal: number; brackets: TaxLine[] }
/** עצמאי: רווח שנתי → נטו. 52% מדמי הביטוח הלאומי (בלי בריאות) מותרים בניכוי. */
export function selfEmployedNet(annualProfit: number, creditPoints = 2.25, extraDeductions = 0, C: TaxYear = TAX_2026): SelfResult {
  const profit = Math.max(0, num(annualProfit)), m = blSplit(profit / 12, C.bl.self, C)
  const bl = r2(m.bl * 12), health = r2(m.health * 12), blDeduction = r2(bl * 0.52)
  const taxable = Math.max(0, r2(profit - blDeduction - Math.max(0, num(extraDeductions))))
  const yr = incomeTaxAnnual(taxable, C), pointsCredit = r2(Math.max(0, num(creditPoints)) * C.creditPointMonthly * 12)
  const incomeTax = r2(Math.max(0, yr.tax - pointsCredit)), net = r2(profit - incomeTax - bl - health)
  return { profit, bl, health, blDeduction, taxable, taxBeforeCredits: yr.tax, pointsCredit, incomeTax, net, monthlyNet: r2(net / 12), marginal: yr.marginal, brackets: yr.lines }
}

/** מע״מ לתקופה: עסקאות ותשומות לפני מע״מ (או כולל — incl) */
export function vatPeriod(i: { sales: number; purchases: number; equipment?: number; incl?: boolean }, C: TaxYear = TAX_2026) {
  const v = C.vatRate, base = (x: unknown) => i.incl ? num(x) / (1 + v) : num(x)
  const sales = r2(base(i.sales)), purchases = r2(base(i.purchases)), equipment = r2(base(i.equipment))
  const out = r2(sales * v), inOther = r2(purchases * v), inEquip = r2(equipment * v)
  return { rate: v, sales, purchases, equipment, out, inOther, inEquip, payable: r2(out - inOther - inEquip) }
}

/* ── משכנתא ── */
export const TRACKS = {
  prime: { label: 'פריים', fixed: false, linked: false },
  fixed_unlinked: { label: 'קבועה לא צמודה', fixed: true, linked: false },
  fixed_linked: { label: 'קבועה צמודה', fixed: true, linked: true },
  var5_unlinked: { label: 'משתנה כל 5 לא צמודה', fixed: false, linked: false },
  var5_linked: { label: 'משתנה כל 5 צמודה', fixed: false, linked: true },
} as const
export type TrackKind = keyof typeof TRACKS
export interface Track { kind: TrackKind; amount: number; ratePct: number; years: number }

/** החזר חודשי בשפיצר */
export function monthlyPayment(principal: number, ratePct: number, years: number): number {
  const p = Math.max(0, num(principal)), n = Math.max(1, Math.round(num(years) * 12)), r = num(ratePct) / 100 / 12
  return r2(r === 0 ? p / n : p * r / (1 - Math.pow(1 + r, -n)))
}
/** כמה קרן אפשר לקחת בהחזר חודשי נתון */
export function principalFor(payment: number, ratePct: number, years: number): number {
  const m = Math.max(0, num(payment)), n = Math.max(1, Math.round(num(years) * 12)), r = num(ratePct) / 100 / 12
  return r2(r === 0 ? m * n : m * (1 - Math.pow(1 + r, -n)) / r)
}

export type BuyerKind = 'single' | 'replace' | 'investor'
export const LTV_MAX: Record<BuyerKind, number> = { single: 0.75, replace: 0.70, investor: 0.50 }
export const BUYER_LABEL: Record<BuyerKind, string> = { single: 'דירה יחידה', replace: 'משפר דיור (דירה חלופית)', investor: 'דירה נוספת / משקיע' }

export interface MixCheck { ok: boolean | 'warn'; label: string }
export interface MixResult {
  total: number; monthly: number; totalPaid: number; interest: number
  tracks: (Track & { label: string; monthly: number; share: number })[]
  shares: { fixed: number; prime: number; variable: number }
  ltv: number | null; pti: number | null; checks: MixCheck[]
}
/**
 * תמהיל: החזר לכל מסלול (בלי הצמדה למדד — ריבית נוכחית), והבדיקות של בנק ישראל (הוראה 329):
 * לפחות שליש בריבית קבועה · עד שני שלישים בריבית משתנה (פריים ומשתנה) · עד 30 שנה · אחוז מימון לפי סוג הרוכש · יחס החזר עד 50% (40% ומטה — תקין).
 */
export function mixCheck(tracks: Track[], ctx: { propertyValue?: number; buyer?: BuyerKind; netIncome?: number; otherMonthly?: number } = {}): MixResult {
  const T = tracks.filter((t) => num(t.amount) > 0 && t.kind in TRACKS)
  const total = r2(T.reduce((s, t) => s + num(t.amount), 0))
  const rows = T.map((t) => ({ ...t, label: TRACKS[t.kind].label, monthly: monthlyPayment(t.amount, t.ratePct, t.years), share: total ? num(t.amount) / total : 0 }))
  const monthly = r2(rows.reduce((s, t) => s + t.monthly, 0))
  const totalPaid = r2(rows.reduce((s, t) => s + t.monthly * Math.round(num(t.years) * 12), 0))
  const sh = (f: (k: TrackKind) => boolean) => total ? rows.filter((t) => f(t.kind)).reduce((s, t) => s + num(t.amount), 0) / total : 0
  const shares = { fixed: sh((k) => TRACKS[k].fixed), prime: sh((k) => k === 'prime'), variable: sh((k) => !TRACKS[k].fixed) }
  const buyer = ctx.buyer ?? 'single', pv = num(ctx.propertyValue), inc = num(ctx.netIncome)
  const ltv = pv > 0 ? total / pv : null, pti = inc > 0 ? (monthly + Math.max(0, num(ctx.otherMonthly))) / inc : null
  const pct = (x: number) => Math.round(x * 100) + '%'
  const checks: MixCheck[] = []
  if (total) {
    checks.push(shares.fixed + 1e-9 >= 1 / 3 ? { ok: true, label: 'ריבית קבועה ' + pct(shares.fixed) + ' — לפחות שליש' } : { ok: false, label: 'ריבית קבועה ' + pct(shares.fixed) + ' — פחות משליש' })
    checks.push(shares.variable <= 2 / 3 + 1e-9 ? { ok: true, label: 'ריבית משתנה (כולל פריים) ' + pct(shares.variable) + ' — עד שני שלישים' } : { ok: false, label: 'ריבית משתנה ' + pct(shares.variable) + ' — מעל שני שלישים' })
    const maxY = Math.max(...rows.map((t) => num(t.years)))
    checks.push(maxY <= 30 ? { ok: true, label: 'תקופה עד ' + maxY + ' שנה' } : { ok: false, label: 'תקופה ' + maxY + ' שנה — מעל 30' })
  }
  if (ltv != null) checks.push(ltv <= LTV_MAX[buyer] + 1e-9 ? { ok: true, label: 'אחוז מימון ' + pct(ltv) + ' — עד ' + pct(LTV_MAX[buyer]) + ' (' + BUYER_LABEL[buyer] + ')' } : { ok: false, label: 'אחוז מימון ' + pct(ltv) + ' — מעל ' + pct(LTV_MAX[buyer]) + ' (' + BUYER_LABEL[buyer] + ')' })
  if (pti != null) checks.push(pti <= 0.4 ? { ok: true, label: 'יחס החזר ' + pct(pti) + ' — תקין' } : pti <= 0.5 ? { ok: 'warn', label: 'יחס החזר ' + pct(pti) + ' — בין 40% ל-50%' } : { ok: false, label: 'יחס החזר ' + pct(pti) + ' — מעל 50%' })
  return { total, monthly, totalPaid, interest: r2(totalPaid - total), tracks: rows, shares, ltv, pti, checks }
}

export interface IncomeSource { label: string; monthly: number; pct: number }
/** הכנסה מוכרת: כל מקור × האחוז שהבנק מכיר (ברירת מחדל: שכר 100%, עצמאי — ממוצע שנתיים 100%, שכירות 80%) */
export function recognizedIncome(src: IncomeSource[]) {
  const rows = src.filter((s) => num(s.monthly) > 0).map((s) => ({ ...s, recognized: r2(num(s.monthly) * Math.max(0, Math.min(1, num(s.pct)))) }))
  return { rows, total: r2(rows.reduce((s, x) => s + x.recognized, 0)) }
}
/** כושר החזר: כמה משכנתא אפשר בהחזר עד X% מההכנסה המוכרת, אחרי התחייבויות קיימות, ובגבול אחוז המימון */
export function capacity(i: { income: number; otherMonthly: number; ptiPct: number; ratePct: number; years: number; propertyValue?: number; buyer?: BuyerKind }) {
  const pay = r2(Math.max(0, num(i.income) * num(i.ptiPct) - Math.max(0, num(i.otherMonthly))))
  const byPti = principalFor(pay, i.ratePct, i.years)
  const byLtv = num(i.propertyValue) > 0 ? r2(num(i.propertyValue) * LTV_MAX[i.buyer ?? 'single']) : null
  return { payment: pay, byPti, byLtv, max: byLtv == null ? byPti : Math.min(byPti, byLtv), limitedBy: byLtv != null && byLtv < byPti ? 'ltv' as const : 'pti' as const }
}
