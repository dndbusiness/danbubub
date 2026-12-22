/**
 * דוחות רו"ח (דן 22/12): רווח והפסד · סיכום דיווחי מע״מ לשנה · תלוש שכר — במבנה המקובל של דוחות הנהלת החשבונות
 * (אותם סעיפים, סדר, עמודות, סכומי ביניים בסוגריים, ניתוח באחוזים), על נייר המכתבים של רואה החשבון של הלקוח,
 * ונחתמים על ידו בקוד ב-SMS (מערכת החתימות + עמוד תיעוד). בלי שם / סימן / מספר אישור של תוכנה אחרת ובלי חותמת כתמונה.
 * פונקציות טהורות: חישוב, בדיקה, HTML ומיקום שדות החתימה לכל סוג.
 */
import { incomeTaxAnnual, TAX_2026, type TaxYear } from './fin-calc.js'

export interface CpaProfile { id?: string; name: string; license: string; office?: string; address?: string; phone?: string; email?: string }
export type ReportKind = 'pnl' | 'vat' | 'payslip'
export const REPORT_LABEL: Record<ReportKind, string> = { pnl: 'דוח רווח והפסד', vat: 'סיכום דיווחי מע״מ', payslip: 'תלוש שכר' }

/* ── עזרים ── */
const ils = (n: unknown) => { const v = Number(n); return Number.isFinite(v) ? Math.round(v) : 0 }
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
const DATE = /^\d{4}-\d{2}-\d{2}$/
const dmy = (d: string) => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4)
/** 1,234 · שלילי בסוגריים (1,234) */
export function fmtIls(n: number): string { const v = Math.round(n), s = Math.abs(v).toLocaleString('en-US'); return v < 0 ? '(' + s + ')' : s }
const f2 = (n: number) => (Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const cpaMissing = (cpa: Partial<CpaProfile> | null | undefined) => !String(cpa?.name ?? '').trim() || !String(cpa?.license ?? '').trim()
const CPA_MSG = 'חסרים פרטי רואה החשבון (שם ומספר רישיון) — הגדרות ← רואי חשבון'

/** שדות החתימה של רואה החשבון (יחסי לעמוד, ראשית שמאל-למעלה) — תואם לתיבה שה-HTML מצייר */
export interface SignBox { x: number; y: number; w: number; h: number }
export const SIGN_BOX: Record<ReportKind, SignBox> = {
  pnl: { x: 0.07, y: 0.80, w: 0.36, h: 0.075 },
  payslip: { x: 0.07, y: 0.82, w: 0.34, h: 0.07 },
  vat: { x: 0.05, y: 0.74, w: 0.28, h: 0.10 },
}
export function reportSignFields(kind: ReportKind = 'pnl') {
  const b = SIGN_BOX[kind], line = kind === 'vat' ? 0.04 : 0.026
  return [
    { id: 'cpa-sig', page: 0, x: b.x, y: b.y, w: b.w, h: b.h, kind: 'signature' as const, signer: 1, label: 'חתימת רו"ח', required: true },
    { id: 'cpa-name', page: 0, x: b.x, y: b.y + b.h + 0.012, w: b.w, h: line, kind: 'name' as const, signer: 1, label: 'שם', required: true },
    { id: 'cpa-date', page: 0, x: b.x, y: b.y + b.h + 0.016 + line, w: b.w, h: line, kind: 'date' as const, signer: 1, label: 'תאריך', required: true },
  ]
}
export const cpaSignFields = () => reportSignFields('pnl')

interface Meta { reportId: string; preparedBy: string; createdAt: string }
/** עמוד: נייר המכתבים של רואה החשבון למעלה, תיבת החתימה, ושורת תחתית אחידה */
function sheet(kind: ReportKind, cpa: CpaProfile, body: string, meta: Meta, landscape = false): string {
  const B = SIGN_BOX[kind], line = kind === 'vat' ? 0.04 : 0.026
  const W = landscape ? '297mm' : '210mm', H = landscape ? '210mm' : '297mm'
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>${esc(REPORT_LABEL[kind])}</title><style>
@page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:0}*{box-sizing:border-box}html,body{margin:0}
body{width:${W};height:${H};position:relative;font:10pt/1.4 'DejaVu Sans',Arial,sans-serif;color:#000}
.lh{padding:9mm 14mm 4mm;border-bottom:1.5px solid #1f3a5f;display:flex;justify-content:space-between;align-items:flex-end;gap:8mm}
.lh b{font-size:13pt;color:#1f3a5f;display:block}.lh small{color:#333;display:block;font-size:8.5pt}
.n{direction:ltr;text-align:left;font-variant-numeric:tabular-nums;white-space:nowrap}
.sig{position:absolute;left:${B.x * 100}%;top:${B.y * 100}%;width:${B.w * 100}%;height:${(B.h + 0.02 + 2 * line) * 100}%;border:1px dashed #9aa;border-radius:2mm;font-size:8pt;color:#667;padding:1mm 2mm}
.foot{position:absolute;bottom:6mm;left:14mm;right:14mm;font-size:7.5pt;color:#444;border-top:1px solid #bbb;padding-top:1.5mm;display:flex;justify-content:space-between;gap:6mm}
</style></head><body>
<div class="lh"><div><b>${esc(cpa.office || ('רו"ח ' + cpa.name))}</b><small>רו"ח ${esc(cpa.name)} · מ.ר. ${esc(cpa.license)}</small>${cpa.address ? `<small>${esc(cpa.address)}</small>` : ''}</div>
<div style="text-align:left">${cpa.phone ? `<small dir="ltr">${esc(cpa.phone)}</small>` : ''}${cpa.email ? `<small dir="ltr">${esc(cpa.email)}</small>` : ''}</div></div>
${body}
<div class="sig">חתימת רו"ח ${esc(cpa.name)}</div>
<div class="foot"><span>הוכן ע"י ${esc(meta.preparedBy)} · ${dmy(meta.createdAt.slice(0, 10))} · מס׳ ${esc(meta.reportId)}</span><span>תקף רק עם חתימת רואה החשבון ועמוד התיעוד המצורף</span></div>
</body></html>`
}

/* ══ רווח והפסד ══ */
export interface PnlLine { label: string; amount: number }
export interface PnlInput {
  businessName: string; ownerName: string; idNumber: string; fileNumber?: string
  /** יחיד / חברה / שותפות */
  businessType?: string
  from: string; to: string
  revenue: PnlLine[]; openingInv: number; purchases: PnlLine[]; closingInv: number; expenses: PnlLine[]
}
export interface PnlTotals { revenue: number; purchases: number; cogs: number; gross: number; expenses: number; net: number }
const sumL = (a: PnlLine[]) => a.reduce((s, l) => s + ils(l.amount), 0)

/** עלות המכר = מלאי פתיחה + קניות − מלאי סגירה; רווח גולמי = הכנסות − עלות המכר; נקי = גולמי − הוצאות */
export function pnlTotals(p: Pick<PnlInput, 'revenue' | 'openingInv' | 'purchases' | 'closingInv' | 'expenses'>): PnlTotals {
  const revenue = sumL(p.revenue), purchases = sumL(p.purchases)
  const cogs = ils(p.openingInv) + purchases - ils(p.closingInv)
  const gross = revenue - cogs, expenses = sumL(p.expenses)
  return { revenue, purchases, cogs, gross, expenses, net: gross - expenses }
}
export const MAX_LINES = 22

export function pnlProblems(p: PnlInput, cpa: Partial<CpaProfile> | null | undefined): string[] {
  const out: string[] = []
  if (cpaMissing(cpa)) out.push(CPA_MSG)
  if (!String(p.businessName ?? '').trim()) out.push('חסר שם העסק')
  if (!String(p.ownerName ?? '').trim()) out.push('חסר שם בעל העסק')
  if (!/^\d{5,9}$/.test(String(p.idNumber ?? '').trim())) out.push('מספר זהות / ח"פ לא תקין')
  if (!DATE.test(p.from) || !DATE.test(p.to) || p.from > p.to) out.push('התקופה לא תקינה')
  const all = [...p.revenue, ...p.purchases, ...p.expenses]
  if (!p.revenue.length) out.push('אין שורת הכנסות')
  if (all.some((l) => !String(l.label ?? '').trim())) out.push('יש שורה בלי שם')
  if (all.some((l) => !Number.isFinite(Number(l.amount)))) out.push('יש סכום לא תקין')
  if (all.length > MAX_LINES) out.push(`עד ${MAX_LINES} שורות בדוח (עמוד אחד)`)
  return out
}

/** אחוז מההכנסות, שתי ספרות: 13.66 % · שלילי -13.66 % */
const pctOf = (v: number, base: number) => base ? (Math.round((v / base) * 10000) / 100).toFixed(2) + ' %' : ''

export function pnlHtml(p: PnlInput, cpa: CpaProfile, meta: Meta): string {
  const t = pnlTotals(p), R = t.revenue, yearEnd = p.to.slice(5) === '12-31', year = p.to.slice(0, 4)
  const row = (label: string, detail: number | null, total: number | null, pctVal: number | null, cls = '') =>
    `<tr class="${cls}"><td class="lbl">${esc(label)}</td><td class="n d">${detail == null ? '' : fmtIls(detail)}</td><td class="n t">${total == null ? '' : fmtIls(total)}</td><td class="n p">${pctVal == null ? '' : pctOf(pctVal, R)}</td></tr>`
  const head = (s: string) => `<tr class="h"><td colspan="4">${esc(s)}</td></tr>`
  /* שורת פירוט: האחוז חיובי; רק סכום הקבוצה בסוגריים ובמינוס (כמו בדוח הרגיל) */
  const lines = (a: PnlLine[]) => a.map((l) => row(l.label, ils(l.amount), null, ils(l.amount))).join('')
  /* שורה אחת בקבוצה — הסכום ישר לעמודת הסה"כ, כמו בדוח הרגיל */
  const group = (title: string, a: PnlLine[], sign: number, total: number) => a.length === 1 && a[0] ? head(title) + row(a[0].label, null, sign * ils(a[0].amount), sign * ils(a[0].amount))
    : head(title) + lines(a) + row('', null, sign * total, sign * total, 'sum')
  const hasCogs = !!(p.purchases.length || ils(p.openingInv) || ils(p.closingInv))
  const cogsRows = hasCogs ? head('עלות המכר') + (ils(p.openingInv) ? row('מלאי פתיחה', ils(p.openingInv), null, -ils(p.openingInv)) : '') + lines(p.purchases) +
    (ils(p.closingInv) ? row('מלאי סגירה', -ils(p.closingInv), null, ils(p.closingInv)) : '') + row('', null, -t.cogs, -t.cogs, 'sum') + row('רווח גולמי', null, t.gross, t.gross, 'big') : ''
  const body = `<style>
.hd{display:flex;justify-content:space-between;padding:4mm 14mm 0;font-size:9.5pt}.hd div div{margin:0.6mm 0}
h1{text-align:center;font-size:15pt;margin:5mm 0 0}.sub{text-align:center;font-size:9pt;margin:0.5mm 0}
table{width:182mm;margin:3mm 14mm 0;border-collapse:collapse}td{padding:0.9mm 1.5mm}.lbl{padding-inline-start:4mm}.d{width:30mm}.t{width:30mm}.p{width:24mm;color:#222}
.h td{font-size:11pt;padding-top:2.5mm}.sum .t{border-top:1px solid #000}.big td{font-size:11pt;padding-top:2mm}.big .t{border-top:1px solid #000}
.net td{font-size:11.5pt;font-weight:700;padding-top:2.5mm}.net .t{border-top:1px solid #000;border-bottom:3px double #000}
.colh td{font-size:8.5pt}.colh .t,.colh .d{text-decoration:underline}
</style>
<div class="hd"><div><div>שם העסק : ${esc(p.businessName)}</div><div>סוג העסק : ${esc(p.businessType || 'יחיד')}</div><div>מספר עוסק : <span dir="ltr">${esc(p.idNumber)}</span></div>${p.fileNumber ? `<div>מספר תיק : <span dir="ltr">${esc(p.fileNumber)}</span></div>` : ''}<div>בעל העסק : ${esc(p.ownerName)}</div></div>
<div style="text-align:left"><div><b>שנה : ${esc(year)}</b></div><div>עמוד : 1</div></div></div>
<h1>דו"ח רווח והפסד ${yearEnd ? 'לשנה שנסתיימה ב' : 'לתקופה שנסתיימה ב'} ${dmy(p.to)}</h1>
<div class="sub">לתאריכים : ${dmy(p.from)} - ${dmy(p.to)}</div><div class="sub">לא כולל מע"מ · בש"ח</div>
<table><tr class="colh"><td></td><td class="n d">שנת ${esc(year)}</td><td></td><td class="p" style="text-align:left;text-decoration:underline">ניתוח ב-%</td></tr>
${group('הכנסות', p.revenue, 1, t.revenue)}
${cogsRows}
${p.expenses.length ? group('הוצאות כלליות', p.expenses, -1, t.expenses) : ''}
${row('רווח נקי', null, t.net, t.net, 'net')}</table>`
  return sheet('pnl', cpa, body, meta)
}

/* ══ סיכום דיווחי מע״מ לשנה ══ */
export interface VatRow { period: string; taxable: number; exempt?: number; zero?: number; inputEquip?: number; inputOther?: number }
export interface VatInput { businessName: string; idNumber: string; year: number; freq: 'monthly' | 'bimonthly'; rows: VatRow[] }
export interface VatCalcRow { period: string; taxable: number; rate: number; exempt: number; zero: number; sales: number; vatOut: number; inputEquip: number; inputOther: number; inputTotal: number; payable: number; salesIncl: number }
/** לכל תקופה: מס עסקאות = חייבות × שיעור; סה"כ תשומות = ציוד + אחרות (סכומי המס); לתשלום = מס עסקאות − תשומות */
export function vatReport(v: VatInput, C: TaxYear = TAX_2026): { rows: VatCalcRow[]; total: VatCalcRow } {
  const rate = C.vatRate
  const rows = v.rows.filter((r) => /^\d{2}\/\d{4}$/.test(r.period)).sort((a, b) => a.period.localeCompare(b.period)).map((r) => {
    const taxable = ils(r.taxable), exempt = ils(r.exempt), zero = ils(r.zero), vatOut = ils(taxable * rate), inputEquip = ils(r.inputEquip), inputOther = ils(r.inputOther)
    return { period: r.period, taxable, rate, exempt, zero, sales: taxable + exempt + zero, vatOut, inputEquip, inputOther, inputTotal: inputEquip + inputOther, payable: vatOut - inputEquip - inputOther, salesIncl: taxable + exempt + zero + vatOut }
  })
  const s = (k: keyof VatCalcRow) => rows.reduce((a, r) => a + (r[k] as number), 0)
  return { rows, total: { period: 'סה"כ', taxable: s('taxable'), rate, exempt: s('exempt'), zero: s('zero'), sales: s('sales'), vatOut: s('vatOut'), inputEquip: s('inputEquip'), inputOther: s('inputOther'), inputTotal: s('inputTotal'), payable: s('payable'), salesIncl: s('salesIncl') } }
}
export function vatProblems(v: VatInput, cpa: Partial<CpaProfile> | null | undefined): string[] {
  const out: string[] = []
  if (cpaMissing(cpa)) out.push(CPA_MSG)
  if (!String(v.businessName ?? '').trim()) out.push('חסר שם העסק')
  if (!/^\d{5,9}$/.test(String(v.idNumber ?? '').trim())) out.push('מספר עוסק לא תקין')
  if (!(v.year >= 2000 && v.year <= 2100)) out.push('שנה לא תקינה')
  const ok = v.rows.filter((r) => /^\d{2}\/\d{4}$/.test(r.period))
  if (!ok.length) out.push('אין תקופות')
  if (ok.some((r) => r.period.slice(3) !== String(v.year))) out.push('יש תקופה משנה אחרת')
  if (new Set(ok.map((r) => r.period)).size !== ok.length) out.push('תקופה מופיעה פעמיים')
  return out
}
export function vatHtml(v: VatInput, cpa: CpaProfile, meta: Meta): string {
  const { rows, total } = vatReport(v), by = new Map(rows.map((r) => [r.period, r]))
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0') + '/' + v.year)
  const cells = (r: VatCalcRow | undefined) => r ? [r.salesIncl, r.taxable, Math.round(r.rate * 1000) / 10 + '%', r.exempt, r.zero, r.sales, r.vatOut, r.inputEquip, r.inputOther, r.inputTotal, r.payable]
    .map((x) => `<td class="n">${typeof x === 'number' ? fmtIls(x) : x}</td>`).join('') : '<td></td>'.repeat(11)
  const body = `<style>
h1{text-align:center;font-size:14pt;margin:4mm 0 0}.sub{text-align:center;font-size:9.5pt;margin:0.5mm 0}
table{width:269mm;margin:4mm 14mm 0;border-collapse:collapse;font-size:8.5pt}th,td{border:1px solid #000;padding:1mm 1.2mm}th{background:#e6e6e6;font-weight:700;font-size:8pt;text-align:center;line-height:1.15}
.tot td{font-weight:700;background:#f2f2f2}.per{text-align:center;white-space:nowrap}
</style>
<h1>סיכום דיווחי מע"מ — ${esc(v.businessName)} · <span dir="ltr">${esc(v.idNumber)}</span></h1>
<div class="sub">עבור שנת ${v.year} · ${v.freq === 'monthly' ? 'דיווח חודשי' : 'דיווח דו-חודשי'} · בש"ח</div>
<table><thead><tr><th>תקופה</th><th>עסקאות כולל מע"מ</th><th>עסקאות חייבות</th><th>שיעור מס</th><th>עסקאות פטורות</th><th>עסקאות אפס</th><th>סה"כ עסקאות</th><th>מס עסקאות</th><th>מס תשומות ציוד</th><th>מס תשומות אחרות</th><th>סה"כ מס תשומות</th><th>תשלום / (החזר)</th></tr></thead>
<tbody><tr class="tot"><td class="per">סה"כ</td>${cells(total)}</tr>${months.map((m) => `<tr><td class="per">${m}</td>${cells(by.get(m))}</tr>`).join('')}</tbody></table>`
  return sheet('vat', cpa, body, meta, true)
}

/* ══ תלוש שכר ══ */
export interface PayLine { code?: string; label: string; amount: number; taxValue?: number }
export interface Deduction { label: string; amount: number }
export interface PayslipInput {
  month: string // MM/YYYY
  employer: { name: string; companyId: string; deductionsFile: string; blFile?: string; address?: string }
  employee: { name: string; idNumber: string; number?: string; address?: string; startDate?: string; jobPct?: number; department?: string; maritalStatus?: string; bank?: string }
  creditPoints?: number; workDays?: number; workHours?: number
  payments: PayLine[]
  /** קופות גמל / פנסיה — חלק העובד (ניכויי חובה) */
  pensionFunds?: Deduction[]
  voluntary?: Deduction[]
  /** חלק המעביד לגמל ולקרן השתלמות — מוצג בנתונים הנוספים */
  employerPension?: number; employerHishtalmut?: number
  vacation?: { prev: number; accrued: number; used: number }; sick?: { prev: number; accrued: number; used: number }
}
export interface PayslipCalc {
  gross: number; taxValues: number; taxable: number; blBase: number
  incomeTax: number; bl: number; health: number; pension: number; mandatory: number; voluntary: number; net: number
  marginal: number; pointsCredit: number; pensionCredit: number; employerBl: number
}
/** חישוב חודשי (לא מצטבר): מס לפי מדרגות שנתיות ÷ 12 − נקודות − זיכוי פנסיה; ב"ל ובריאות על השכר החייב עד התקרה */
export function payslipCalc(p: PayslipInput, C: TaxYear = TAX_2026): PayslipCalc {
  const gross = r2(p.payments.reduce((s, l) => s + num(l.amount), 0))
  const taxValues = r2(p.payments.reduce((s, l) => s + num(l.taxValue), 0))
  const taxable = r2(gross + taxValues), blBase = r2(Math.min(taxable, C.bl.max))
  const pension = r2((p.pensionFunds ?? []).reduce((s, d) => s + num(d.amount), 0))
  const yr = incomeTaxAnnual(taxable * 12, C)
  const pts = p.creditPoints == null ? 2.25 : Math.max(0, num(p.creditPoints))
  const pointsCredit = r2(pts * C.creditPointMonthly)
  const pensionCredit = r2(C.pensionCredit.rate * Math.min(pension, C.pensionCredit.pctCap * Math.min(gross, C.pensionCredit.salaryCap)))
  const incomeTax = r2(Math.max(0, yr.tax / 12 - pointsCredit - pensionCredit))
  const lo = Math.min(blBase, C.bl.low), hi = Math.max(0, blBase - C.bl.low)
  const bl = r2(lo * C.bl.emp.blLow + hi * C.bl.emp.blHigh), health = r2(lo * C.bl.emp.hLow + hi * C.bl.emp.hHigh)
  const employerBl = r2(lo * C.bl.employer.low + hi * C.bl.employer.high)
  const mandatory = r2(incomeTax + bl + health + pension), voluntary = r2((p.voluntary ?? []).reduce((s, d) => s + num(d.amount), 0))
  return { gross, taxValues, taxable, blBase, incomeTax, bl, health, pension, mandatory, voluntary, net: r2(gross - mandatory - voluntary), marginal: yr.marginal, pointsCredit, pensionCredit, employerBl }
}
export function payslipProblems(p: PayslipInput, cpa: Partial<CpaProfile> | null | undefined): string[] {
  const out: string[] = []
  if (cpaMissing(cpa)) out.push(CPA_MSG)
  if (!/^(0[1-9]|1[0-2])\/\d{4}$/.test(p.month)) out.push('חודש לא תקין (MM/YYYY)')
  if (!String(p.employer?.name ?? '').trim()) out.push('חסר שם המעסיק')
  if (!/^\d{8,9}$/.test(String(p.employer?.deductionsFile ?? ''))) out.push('תיק ניכויים לא תקין')
  if (!String(p.employee?.name ?? '').trim()) out.push('חסר שם העובד')
  if (!/^\d{5,9}$/.test(String(p.employee?.idNumber ?? ''))) out.push('מספר זהות של העובד לא תקין')
  if (!p.payments.length) out.push('אין רכיבי תשלום')
  if (p.payments.some((l) => !String(l.label ?? '').trim() || !Number.isFinite(Number(l.amount)))) out.push('יש רכיב תשלום בלי שם או סכום')
  if (p.payments.length > 14) out.push('עד 14 רכיבי תשלום')
  return out
}
export function payslipHtml(p: PayslipInput, cpa: CpaProfile, meta: Meta): string {
  const c = payslipCalc(p), E = p.employer, W = p.employee
  const box = (title: string, inner: string, cls = '') => `<div class="box ${cls}"><div class="bh">${esc(title)}</div>${inner}</div>`
  const kv = (rows: [string, string][]) => rows.filter(([, v]) => v !== '').map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><span class="n">${esc(v)}</span></div>`).join('')
  const pay = p.payments.map((l, i) => `<tr><td>${esc(l.code || String(i + 1).padStart(3, '0'))}</td><td>${esc(l.label)}</td><td class="n">${l.taxValue ? f2(num(l.taxValue)) : ''}</td><td class="n">${num(l.amount) ? f2(num(l.amount)) : ''}</td></tr>`).join('')
  const ded = [['מס הכנסה', c.incomeTax], ['ביטוח לאומי', c.bl], ['מס בריאות', c.health], ...(p.pensionFunds ?? []).map((d) => [d.label, num(d.amount)] as [string, number])]
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${f2(v as number)}</td></tr>`).join('')
  const vol = (p.voluntary ?? []).map((d) => `<tr><td>${esc(d.label)}</td><td class="n">${f2(num(d.amount))}</td></tr>`).join('')
  const bal = (b?: { prev: number; accrued: number; used: number }) => b ? kv([['יתרה קודמת', f2(num(b.prev))], ['צבירה', f2(num(b.accrued))], ['ניצול', f2(num(b.used))], ['יתרה חדשה', f2(num(b.prev) + num(b.accrued) - num(b.used))]]) : '<div class="kv"><span>—</span></div>'
  const body = `<style>
.ps{padding:3mm 12mm 0;font-size:8.6pt}.top{display:grid;grid-template-columns:1.4fr 1fr;gap:3mm}.box{border:1px solid #000;margin-top:2.5mm}.bh{background:#e6e6e6;border-bottom:1px solid #000;font-weight:700;text-align:center;padding:0.6mm}
.kv{display:flex;justify-content:space-between;gap:3mm;padding:0.3mm 2mm}.in{padding:1mm 2mm}.g2{display:grid;grid-template-columns:1fr 1fr;column-gap:4mm}
table{width:100%;border-collapse:collapse}th{background:#e6e6e6;border-bottom:1px solid #000;font-size:8pt;padding:0.6mm 1.5mm;text-align:right}td{padding:0.4mm 1.5mm}
.mid{display:grid;grid-template-columns:1.7fr 1fr;gap:3mm}.tall{min-height:58mm}.tot{border-top:1px solid #000;font-weight:700}
.bot{display:grid;grid-template-columns:1.6fr 1fr;gap:3mm}.net{font-size:11pt;font-weight:700;display:flex;justify-content:space-between;padding:2mm 3mm}
h1{font-size:12pt;margin:0}
</style><div class="ps">
<div class="top"><div class="box in">${kv([['מעסיק', E.name], ['מספר תאגיד', E.companyId], ['תיק ניכויים', E.deductionsFile], ['תיק ב"ל', E.blFile || ''], ['כתובת', E.address || '']])}</div>
<div class="box in"><h1>תלוש שכר לחודש ${esc(p.month)}</h1>${kv([['הופק בתאריך', dmy(meta.createdAt.slice(0, 10))], ['דף', '1 מתוך 1']])}</div></div>
<div class="top"><div class="box">${'<div class="bh">פרטים אישיים</div><div class="in g2">' + kv([['שם העובד', W.name], ['מספר זהות', W.idNumber], ['מספר העובד', W.number || ''], ['תחילת עבודה', W.startDate && DATE.test(W.startDate) ? dmy(W.startDate) : ''], ['חלקיות משרה', W.jobPct != null ? String(W.jobPct) : ''], ['מחלקה', W.department || ''], ['מצב משפחתי', W.maritalStatus || ''], ['בנק / חשבון', W.bank || '']]) + '</div>'}</div>
<div class="box in"><div>לכבוד</div><b>${esc(W.name)}</b><div>${esc(W.address || '')}</div></div></div>
<div class="mid"><div class="box tall"><table><thead><tr><th>סמל</th><th>תאור התשלום</th><th class="n">שווי למס</th><th class="n">התשלום</th></tr></thead><tbody>${pay}</tbody></table></div>
<div class="box tall"><table><thead><tr><th>ניכויי חובה</th><th class="n">הניכוי</th></tr></thead><tbody>${ded}</tbody></table></div></div>
<div class="mid"><div class="box"><table><tr class="tot"><td>סה"כ תשלומים</td><td class="n">${f2(c.taxValues)}</td><td class="n">${f2(c.gross)}</td></tr></table></div>
<div class="box"><table><tr class="tot"><td>ניכויי חובה</td><td class="n">${f2(c.mandatory)}</td></tr></table></div></div>
<div class="bot"><div class="box"><div class="bh">נתונים נוספים</div><div class="in g2">${kv([['ימי עבודה', p.workDays != null ? String(p.workDays) : ''], ['שעות עבודה', p.workHours != null ? String(p.workHours) : ''],
    ['נקודות זיכוי', String(p.creditPoints ?? 2.25)], ['אחוז מס שולי', Math.round(c.marginal * 100) + '%'], ['שכר חייב מס', f2(c.taxable)], ['שכר ב.לאומי', f2(c.blBase)],
    ['ב.לאומי מעסיק', f2(c.employerBl)], ['גמל מעסיק', p.employerPension ? f2(num(p.employerPension)) : ''], ['קרה"ש מעסיק', p.employerHishtalmut ? f2(num(p.employerHishtalmut)) : '']])}</div>
  <div class="g2"><div><div class="bh" style="border-top:1px solid #000">חשבון חופשה</div><div class="in">${bal(p.vacation)}</div></div><div><div class="bh" style="border-top:1px solid #000">חשבון מחלה</div><div class="in">${bal(p.sick)}</div></div></div></div>
<div><div class="box net"><span>שכר נטו</span><span class="n">${f2(r2(c.gross - c.mandatory))}</span></div>
<div class="box"><table><thead><tr><th>ניכויי רשות</th><th class="n">הניכוי</th></tr></thead><tbody>${vol || '<tr><td>&nbsp;</td><td></td></tr>'}<tr class="tot"><td>ניכויי רשות</td><td class="n">${f2(c.voluntary)}</td></tr></tbody></table></div>
<div class="box net"><span>לתשלום</span><span class="n">${f2(c.net)}</span></div></div></div>
<div style="font-size:7.5pt;margin-top:2mm;color:#333">חישוב חודשי · מקדמי מס ${TAX_2026.year}</div></div>`
  return sheet('payslip', cpa, body, meta)
}

/* ══ כמה רואי חשבון (דן 22/12: "יש לנו עוד כמה רואי חשבון — כל אחד נותן דוחות על הלקוחות שלו") ══ */
/** הרשימה: settings.cpas; settings.cpa הישן (רואה חשבון יחיד) = הראשון כשאין רשימה */
export function cpaList(st: { cpa?: Partial<CpaProfile> | null; cpas?: Partial<CpaProfile>[] | null } | null | undefined): Partial<CpaProfile>[] {
  const list = (st?.cpas ?? []).filter((c) => c && (String(c.name ?? '').trim() || String(c.license ?? '').trim()))
  if (list.length) return list.map((c, i) => ({ ...c, id: c.id || 'cpa' + (i + 1) }))
  return st?.cpa && String(st.cpa.name ?? '').trim() ? [{ ...st.cpa, id: st.cpa.id || 'cpa1' }] : []
}
/** רואה החשבון לדוח: לפי המזהה; אחרת הראשון */
export function cpaOf(st: Parameters<typeof cpaList>[0], id?: string | null): Partial<CpaProfile> | null {
  const L = cpaList(st)
  return (id ? L.find((c) => c.id === id) : undefined) ?? L[0] ?? null
}
