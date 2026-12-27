/**
 * סימולטור הלוואה מהירה (דן 26/12, הדוגמה שלו):
 *   סכום ההלוואה (נטו) 50,000 · 96 חודשים · ריבית קבועה 9% לשנה · עמלת הקמה (BTB) 8% + מע״מ = 4,720, מתווספת לקרן
 *   → סכום ההלוואה המלא 54,720 · החזר חודשי (קרן וריבית) 801.66
 * שכר הטרחה שלנו (דן): "לא יורד מההלוואה או מההחזר החודשי — הלקוח מקבל ביד אחרי העלות שלנו", "באחוזים מסכום ההלוואה ללא עמלת BTB", ועוד מע״מ.
 *   50,000 × 10% = 5,000 + מע״מ = 5,900 → ביד 44,100.
 * פונקציה טהורה; אותו חישוב בדף (qlQuote ב-crm/harel-crm.html) — tests/quick-loan.test.ts משווה ביניהם.
 */
export type QuickLoanInput = { loan: number; months: number; ratePct: number; btbPct: number; feePct: number; vatRate: number }
export type QuickLoanQuote = { loan: number; months: number; btbFee: number; gross: number; monthly: number; total: number; feeBase: number; ours: number; hand: number; feeTooHigh: boolean }

const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100

/** החזר חודשי קבוע (שפיצר) על קרן P, ריבית שנתית r%, n חודשים */
export function monthlyPayment(principal: number, annualRatePct: number, months: number): number {
  if (!(principal > 0) || !(months > 0)) return 0
  const i = annualRatePct / 100 / 12
  if (!i) return r2(principal / months)
  return r2((principal * i) / (1 - Math.pow(1 + i, -months)))
}

export function quickLoanQuote(x: QuickLoanInput): QuickLoanQuote {
  const loan = Math.max(0, x.loan || 0), months = Math.max(1, Math.min(96, Math.round(x.months || 0))), vat = x.vatRate || 0
  const btbFee = r2(loan * ((x.btbPct || 0) / 100) * (1 + vat)), gross = r2(loan + btbFee)
  const monthly = monthlyPayment(gross, x.ratePct || 0, months), total = r2(monthly * months)
  const feeBase = r2(loan * ((x.feePct || 0) / 100)), ours = r2(feeBase * (1 + vat)), hand = r2(loan - ours)
  return { loan, months, btbFee, gross, monthly, total, feeBase, ours, hand, feeTooHigh: ours > loan }
}

/** ברירות המחדל שבסימולטור — כולן ניתנות לשינוי במסך */
export const QUICK_LOAN_DEFAULTS = { months: 96, ratePct: 9, btbPct: 8, feePct: 10 } as const
