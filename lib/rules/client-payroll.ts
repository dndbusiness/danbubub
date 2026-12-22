/**
 * שכר ללקוחות של הר-אל (דן 22/12: "תוכנה לחשב שכר … הרו״ח שלי מגיע לעבוד איתי במשרד החדש"). כלי עבודה פנימי —
 * הדיווחים הרשמיים (102 / 126 / 106) מוגשים במערכות של רשות המסים וב"ל, או מתוכנה רשומה. טהור — אין I/O.
 *   מעסיק (הלקוח) + עובדים עם רכיבים קבועים → הרצה חודשית: רכיבים משתנים (שעות, בונוס, היעדרות, חופשה / מחלה)
 *   → תלוש לכל עובד (PayslipInput, החישוב ב-cpa-reports.payslipCalc — מצטבר כשיש תלושים קודמים באותה שנה)
 *   → סיכום לדיווח 102 (מס הכנסה + ב"ל ובריאות, עובד ומעסיק).
 */
import { payslipCalc, type Deduction, type PayLine, type PayslipCalc, type PayslipInput, type PayslipYtd } from './cpa-reports'

export interface ClientEmployer { name: string; companyId: string; deductionsFile: string; blFile?: string; address?: string }
export interface ClientEmployee {
  id: string; active: boolean
  name: string; idNumber: string; number?: string; address?: string; startDate?: string; jobPct?: number; department?: string; maritalStatus?: string; bank?: string
  salaryBasis?: string; jobType?: string; blJob?: string; resident?: boolean; rank?: string; grade?: string; controlling?: boolean; payMethod?: string
  creditPoints?: number; hoursPerDay?: number
  /** רכיבים קבועים בכל חודש (משכורת, נסיעות, שווי רכב…) */
  fixed: PayLine[]
  pensionFunds: Deduction[]; voluntary: Deduction[]
  employerPension?: number; employerHishtalmut?: number; employerSeverance?: number
  insuredSalary?: number; hishtalmutBase?: number; severanceTaxFree?: number
  /** צבירה חודשית בימים (משרה מלאה: חופשה לפי הוותק, מחלה 1.5) */
  vacationAccrual?: number; sickAccrual?: number
  /** יתרות פתיחה (כשמתחילים באמצע — לפני התלוש הראשון במערכת) */
  vacationOpening?: number; sickOpening?: number
}
export interface MonthVars { workDays?: number; workHours?: number; absenceHours?: number; extra?: PayLine[]; vacationUsed?: number; sickUsed?: number; skip?: boolean }
export interface StoredSlip { empId: string; month: string; input: PayslipInput; calc: PayslipCalc; status: 'draft' | 'approved' }

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
/** "08/2026" → "2026-08" למיון */
export const monthKey = (m: string) => m.slice(3) + '-' + m.slice(0, 2)
export const monthOk = (m: string) => /^(0[1-9]|1[0-2])\/\d{4}$/.test(m)

/** המצטבר עד החודש הקודם מהתלושים השמורים של העובד (אותה שנה, לפני החודש) */
export function ytdFromSlips(prior: StoredSlip[], empId: string, month: string): PayslipYtd | undefined {
  const yr = month.slice(3), k = monthKey(month), seen = new Set<string>()
  const out: PayslipYtd = { months: 0, gross: 0, taxValues: 0, incomeTax: 0, bl: 0, health: 0, pension: 0, net: 0, blBase: 0, funds: {} }
  for (const s of [...prior].sort((a, b) => monthKey(b.month).localeCompare(monthKey(a.month)))) {
    if (s.empId !== empId || s.month.slice(3) !== yr || monthKey(s.month) >= k || seen.has(s.month)) continue
    seen.add(s.month)
    const c = s.calc
    out.months++; out.gross += c.gross; out.taxValues += c.taxValues; out.incomeTax += c.incomeTax; out.bl += c.bl; out.health += c.health; out.pension += c.pension; out.net += c.net; out.blBase! += c.blBase
    for (const f of s.input.pensionFunds ?? []) out.funds![f.label] = r2((out.funds![f.label] ?? 0) + num(f.amount))
  }
  if (!out.months) return undefined
  for (const f of ['gross', 'taxValues', 'incomeTax', 'bl', 'health', 'pension', 'net', 'blBase'] as const) out[f] = r2(num(out[f]))
  return out
}

/** יתרות חופשה / מחלה: היתרה החדשה בתלוש הקודם (או יתרת הפתיחה) + צבירה − ניצול */
function balances(prior: StoredSlip[], e: ClientEmployee, month: string, v: MonthVars) {
  const last = prior.filter((s) => s.empId === e.id && monthKey(s.month) < monthKey(month)).sort((a, b) => monthKey(b.month).localeCompare(monthKey(a.month)))[0]
  const nb = (b?: { prev: number; accrued: number; used: number }) => (b ? num(b.prev) + num(b.accrued) - num(b.used) : null)
  const vp = nb(last?.input.vacation) ?? num(e.vacationOpening), sp = nb(last?.input.sick) ?? num(e.sickOpening)
  return {
    vacation: { prev: r2(vp), accrued: num(e.vacationAccrual), used: num(v.vacationUsed) },
    sick: { prev: r2(sp), accrued: e.sickAccrual == null ? 1.5 : num(e.sickAccrual), used: num(v.sickUsed) },
  }
}

export function buildPayslip(er: ClientEmployer, e: ClientEmployee, month: string, v: MonthVars, prior: StoredSlip[]): PayslipInput {
  return {
    month, employer: { ...er },
    employee: { name: e.name, idNumber: e.idNumber, number: e.number, address: e.address, startDate: e.startDate, jobPct: e.jobPct, department: e.department, maritalStatus: e.maritalStatus, bank: e.bank,
      salaryBasis: e.salaryBasis, jobType: e.jobType, blJob: e.blJob, resident: e.resident, rank: e.rank, grade: e.grade, controlling: e.controlling, payMethod: e.payMethod },
    creditPoints: e.creditPoints, workDays: v.workDays, workHours: v.workHours, hoursPerDay: e.hoursPerDay, absenceHours: v.absenceHours,
    payments: [...(e.fixed ?? []), ...(v.extra ?? [])].filter((l) => l && String(l.label ?? '').trim()),
    pensionFunds: e.pensionFunds ?? [], voluntary: e.voluntary ?? [],
    employerPension: e.employerPension, employerHishtalmut: e.employerHishtalmut, employerSeverance: e.employerSeverance,
    insuredSalary: e.insuredSalary, hishtalmutBase: e.hishtalmutBase, severanceTaxFree: e.severanceTaxFree,
    ytdPrev: ytdFromSlips(prior, e.id, month), ...balances(prior, e, month, v),
  }
}

export interface RunResult { slips: { empId: string; name: string; input: PayslipInput; calc: PayslipCalc; problems: string[] }[]; r102: Report102; skipped: string[] }
export function payrollRun(er: ClientEmployer, emps: ClientEmployee[], month: string, vars: Record<string, MonthVars>, prior: StoredSlip[]): RunResult {
  const slips: RunResult['slips'] = [], skipped: string[] = []
  for (const e of emps) {
    if (!e.active) continue
    const v = vars[e.id] ?? {}
    if (v.skip) { skipped.push(e.name); continue }
    const input = buildPayslip(er, e, month, v, prior), problems: string[] = []
    if (!input.payments.length) problems.push('אין רכיבי שכר')
    if (!/^\d{5,9}$/.test(String(e.idNumber ?? ''))) problems.push('מספר זהות לא תקין')
    slips.push({ empId: e.id, name: e.name, input, calc: payslipCalc(input), problems })
  }
  return { slips, r102: report102(slips.map((s) => s.calc)), skipped }
}

/** דיווח 102: מס הכנסה שנוכה + ב"ל ובריאות (עובד ומעסיק) לחודש */
export interface Report102 { employees: number; taxable: number; incomeTax: number; blBase: number; blEmployee: number; healthEmployee: number; blEmployer: number; blTotal: number }
export function report102(calcs: PayslipCalc[]): Report102 {
  const s = (f: (c: PayslipCalc) => number) => r2(calcs.reduce((a, c) => a + f(c), 0))
  const blEmployee = s((c) => c.bl), healthEmployee = s((c) => c.health), blEmployer = s((c) => c.employerBl)
  return { employees: calcs.length, taxable: s((c) => c.taxable), incomeTax: s((c) => c.incomeTax), blBase: s((c) => c.blBase), blEmployee, healthEmployee, blEmployer, blTotal: r2(blEmployee + healthEmployee + blEmployer) }
}
