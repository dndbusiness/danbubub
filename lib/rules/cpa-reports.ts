/**
 * דוחות רו"ח (דן 22/12): רווח והפסד · סיכום דיווחי מע״מ לשנה · תלוש שכר — במבנה המקובל של דוחות הנהלת החשבונות
 * (אותם סעיפים, סדר, עמודות, סכומי ביניים בסוגריים, ניתוח באחוזים), על נייר המכתבים של רואה החשבון של הלקוח,
 * ונחתמים על ידו בקוד ב-SMS (מערכת החתימות + עמוד תיעוד). בלי שם / סימן / מספר אישור של תוכנה אחרת ובלי חותמת כתמונה.
 * פונקציות טהורות: חישוב, בדיקה, HTML ומיקום שדות החתימה לכל סוג.
 */
import { incomeTaxAnnual, TAX_2026, type TaxYear } from './fin-calc.js'

export interface CpaProfile { id?: string; name: string; license: string; office?: string; address?: string; phone?: string; email?: string }
export type ReportKind = 'pnl' | 'vat' | 'payslip' | 'balance' | 'letter'
export const REPORT_LABEL: Record<ReportKind, string> = { pnl: 'דוח רווח והפסד', vat: 'סיכום דיווחי מע״מ', payslip: 'תלוש שכר', balance: 'מאזן', letter: 'אישור רואה חשבון' }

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
  payslip: { x: 0.06, y: 0.845, w: 0.26, h: 0.035 }, /* בתחתית, כמו בתלוש מתוכנה (דן 22/12) */
  vat: { x: 0.05, y: 0.74, w: 0.28, h: 0.10 },
  balance: { x: 0.07, y: 0.80, w: 0.36, h: 0.075 },
  letter: { x: 0.07, y: 0.72, w: 0.36, h: 0.075 },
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
function sheet(kind: ReportKind, cpa: CpaProfile, body: string, meta: Meta, landscape = false, extraPages: string[] = [], opt: { noLetterhead?: boolean; footLeft?: string } = {}): string {
  const B = SIGN_BOX[kind], line = kind === 'vat' ? 0.04 : 0.026
  const W = landscape ? '297mm' : '210mm', H = landscape ? '210mm' : '297mm'
  const lh = `<div class="lh"><div><b>${esc(cpa.office || ('רו"ח ' + cpa.name))}</b><small>רו"ח ${esc(cpa.name)} · מ.ר. ${esc(cpa.license)}</small>${cpa.address ? `<small>${esc(cpa.address)}</small>` : ''}</div>
<div style="text-align:left">${cpa.phone ? `<small dir="ltr">${esc(cpa.phone)}</small>` : ''}${cpa.email ? `<small dir="ltr">${esc(cpa.email)}</small>` : ''}</div></div>`
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>${esc(REPORT_LABEL[kind])}</title><style>
@page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:0}*{box-sizing:border-box}html,body{margin:0}
body{width:${W};font:10pt/1.4 'DejaVu Sans',Arial,sans-serif;color:#000}
.page{width:${W};height:${H};position:relative;overflow:hidden;page-break-after:always;break-after:page}.page:last-child{page-break-after:auto;break-after:auto}
.lh{padding:9mm 14mm 4mm;border-bottom:1.5px solid #1f3a5f;display:flex;justify-content:space-between;align-items:flex-end;gap:8mm}
.lh b{font-size:13pt;color:#1f3a5f;display:block}.lh small{color:#333;display:block;font-size:8.5pt}
.n{direction:ltr;text-align:left;font-variant-numeric:tabular-nums;white-space:nowrap}
.sig{position:absolute;left:${B.x * 100}%;top:${B.y * 100}%;width:${B.w * 100}%;height:${(B.h + 0.02 + 2 * line) * 100}%;border:1px dashed #9aa;border-radius:2mm;font-size:8pt;color:#667;padding:1mm 2mm}
.foot{position:absolute;bottom:6mm;left:14mm;right:14mm;font-size:7.5pt;color:#444;border-top:1px solid #bbb;padding-top:1.5mm;display:flex;justify-content:space-between;gap:6mm}
</style></head><body>
${[body, ...extraPages].map((pg, i) => `<div class="page">${opt.noLetterhead ? '' : lh}${pg}${i === 0 ? `<div class="sig">חתימת רו"ח ${esc(cpa.name)}</div>` : ''}
<div class="foot"><span>${opt.footLeft ? opt.footLeft + ' · ' : ''}הוכן ע"י ${esc(meta.preparedBy)} · ${dmy(meta.createdAt.slice(0, 10))} · מס׳ ${esc(meta.reportId)}${extraPages.length ? ` · עמוד ${i + 1} מתוך ${extraPages.length + 1}` : ''}</span><span>תקף רק עם חתימת רואה החשבון ועמוד התיעוד המצורף</span></div></div>`).join('')}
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
export interface PayLine { code?: string; label: string; amount: number; taxValue?: number; qty?: number; rate?: number; /** גילום */ grossUp?: number }
export interface Deduction { label: string; amount: number }
export interface PayslipInput {
  month: string // MM/YYYY
  employer: { name: string; companyId: string; deductionsFile: string; blFile?: string; address?: string }
  employee: {
    name: string; idNumber: string; number?: string; address?: string; startDate?: string; jobPct?: number; department?: string; maritalStatus?: string; bank?: string
    /** סוג משרה ("יחידה" / "נוספת") · משרה בב"ל (עיקרית / משנית) · תושב · בסיס השכר (חודשי / שעתי / יומי) · דירוג · דרגה · בעל שליטה · אופן תשלום */
    jobType?: string; blJob?: string; resident?: boolean; salaryBasis?: string; rank?: string; grade?: string; controlling?: boolean; payMethod?: string
  }
  hoursPerDay?: number; absenceHours?: number
  /** שכר מבוטח (לפנסיה) · בסיס קרן השתלמות · הפרשה לפיצויים שלא חויבה במס — מהקלט; ריק = לא מוצג */
  insuredSalary?: number; hishtalmutBase?: number; severanceTaxFree?: number
  creditPoints?: number; workDays?: number; workHours?: number
  payments: PayLine[]
  /** קופות גמל / פנסיה — חלק העובד (ניכויי חובה) */
  pensionFunds?: Deduction[]
  voluntary?: Deduction[]
  /** חלק המעביד לגמל ולקרן השתלמות — מוצג בנתונים הנוספים */
  employerPension?: number; employerHishtalmut?: number; employerSeverance?: number
  /** מצטבר מינואר עד החודש הקודם (ידני, או מהתלושים הקודמים במערכת — payslipYtdFrom) */
  ytdPrev?: PayslipYtd
  vacation?: { prev: number; accrued: number; used: number }; sick?: { prev: number; accrued: number; used: number }
}
export interface PayslipYtd { months: number; gross: number; taxValues: number; incomeTax: number; bl: number; health: number; pension: number; net: number; blBase?: number; /** מצטבר לכל קופה (חלק העובד) */ funds?: Record<string, number> }
export interface PayslipCalc {
  gross: number; taxValues: number; taxable: number; blBase: number
  incomeTax: number; bl: number; health: number; pension: number; mandatory: number; voluntary: number; net: number
  marginal: number; pointsCredit: number; pensionCredit: number; employerBl: number
  /** חישוב מצטבר: המס לחודש = המס על ההכנסה מינואר − המס שכבר נוכה (כשיש נתונים מצטברים) */
  cumulative: boolean; grossUp: number
}
/** שכר מינימום מ-1/4/2026 — לאישור רו"ח */
export const MIN_WAGE = { month: 6443.85, hour: 35.4 }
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
  let incomeTax = r2(Math.max(0, yr.tax / 12 - pointsCredit - pensionCredit)), marginal = yr.marginal
  const Y = p.ytdPrev, cumulative = !!(Y && Y.months > 0)
  if (cumulative) { /* חישוב מצטבר: מדרגות × n/12, נקודות × n, זיכוי פנסיה על המצטבר — פחות מה שכבר נוכה */
    const n = Y!.months + 1, cumTaxable = num(Y!.gross) + num(Y!.taxValues) + taxable, cumGross = num(Y!.gross) + gross, cumPension = num(Y!.pension) + pension
    const ann = incomeTaxAnnual(cumTaxable * 12 / n, C)
    const cumPensionCredit = C.pensionCredit.rate * Math.min(cumPension, C.pensionCredit.pctCap * Math.min(cumGross, C.pensionCredit.salaryCap * n))
    incomeTax = r2(Math.max(0, ann.tax * n / 12 - pts * C.creditPointMonthly * n - cumPensionCredit - num(Y!.incomeTax)))
    marginal = ann.marginal
  }
  const grossUp = r2(p.payments.reduce((s, l) => s + num(l.grossUp), 0))
  const lo = Math.min(blBase, C.bl.low), hi = Math.max(0, blBase - C.bl.low)
  const bl = r2(lo * C.bl.emp.blLow + hi * C.bl.emp.blHigh), health = r2(lo * C.bl.emp.hLow + hi * C.bl.emp.hHigh)
  const employerBl = r2(lo * C.bl.employer.low + hi * C.bl.employer.high)
  const mandatory = r2(incomeTax + bl + health + pension), voluntary = r2((p.voluntary ?? []).reduce((s, d) => s + num(d.amount), 0))
  return { gross, taxValues, taxable, blBase, incomeTax, bl, health, pension, mandatory, voluntary, net: r2(gross - mandatory - voluntary), marginal, pointsCredit, pensionCredit, employerBl, cumulative, grossUp }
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
const HEB_MONTH = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר']
/** ותק עד סוף חודש התלוש: "4 שנים ו-8 חודשים" */
export function seniority(start: string | undefined, month: string): string {
  if (!start || !DATE.test(start) || !/^\d{2}\/\d{4}$/.test(month)) return ''
  const total = (Number(month.slice(3)) - Number(start.slice(0, 4))) * 12 + Number(month.slice(0, 2)) - Number(start.slice(5, 7)) + 1
  if (total <= 0) return ''
  const y = Math.floor(total / 12), m = total % 12
  return [y ? (y === 1 ? 'שנה' : y + ' שנים') : '', m ? (m === 1 ? 'חודש' : m + ' חודשים') : ''].filter(Boolean).join(' ו-')
}
/** המצטבר עד החודש הקודם מהתלושים הקודמים במערכת: אותו עובד, אותה שנה, חודש אחד לכל חודש (האחרון שנשלח) */
export function payslipYtdFrom(prior: PriorReport[], p: PayslipInput): PayslipYtd | undefined {
  const id = String(p.employee?.idNumber ?? ''), yr = p.month.slice(3), mo = Number(p.month.slice(0, 2))
  const seen = new Set<string>(), out: PayslipYtd = { months: 0, gross: 0, taxValues: 0, incomeTax: 0, bl: 0, health: 0, pension: 0, net: 0 }
  for (const r of prior) {
    if (r.kind !== 'payslip') continue
    const i = r.input as PayslipInput
    if (!i?.month || String(i.employee?.idNumber ?? '') !== id || i.month.slice(3) !== yr || Number(i.month.slice(0, 2)) >= mo || seen.has(i.month)) continue
    seen.add(i.month)
    const c = payslipCalc(i)
    out.months++; out.gross += c.gross; out.taxValues += c.taxValues; out.incomeTax += c.incomeTax; out.bl += c.bl; out.health += c.health; out.pension += c.pension; out.net += c.net; out.blBase = (out.blBase ?? 0) + c.blBase
    for (const f of i.pensionFunds ?? []) { const F = (out.funds = out.funds ?? {}); F[f.label] = r2((F[f.label] ?? 0) + num(f.amount)) }
  }
  if (!out.months) return undefined
  for (const k of ['gross', 'taxValues', 'incomeTax', 'bl', 'health', 'pension', 'net'] as const) out[k] = r2(out[k])
  if (out.blBase != null) out.blBase = r2(out.blBase)
  return out
}
/**
 * תלוש שכר בפריסה המקובלת בתוכנות שכר (דן 22/12: "התלוש צריך להתאים כמו כל תלוש אחר שיוצא מתוכנה"):
 * המעסיק בראש התלוש (לא נייר המכתבים של רואה החשבון) · פרטי העובד בתאים · תשלומים עם כמות / תעריף / שווי למס ·
 * ניכויי חובה ורשות · שורת סיכום · נתונים נוספים · הפרשות מעסיק · מצטבר מינואר · חופשה / מחלה.
 * בלי שם / סמל / מספר רישום של תוכנה אחרת: בתחתית "הופק ע"י <משרד רואה החשבון>" וחתימתו (עמוד התיעוד מצורף).
 */
export function payslipHtml(p: PayslipInput, cpa: CpaProfile, meta: Meta): string {
  const c = payslipCalc(p), E = p.employer, W = p.employee
  const mi = Number(p.month.slice(0, 2)), yr = p.month.slice(3), monthName = (HEB_MONTH[mi - 1] ?? '') + ' ' + yr
  const v = (x: number | undefined | null) => (x == null || !num(x) ? '' : f2(num(x)))
  const qn = (x: number | undefined) => (x == null || !num(x) ? '' : (Math.round(num(x) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }))
  const cellsRow = (a: [string, string][]) => a.map(([k, x]) => `<div class="c"><small>${esc(k)}</small><b>${x === '' ? '&nbsp;' : esc(x)}</b></div>`).join('')
  const pad = (rows: string, have: number, want: number, cols: number) => rows + Array.from({ length: Math.max(0, want - have) }, () => `<tr>${'<td>&nbsp;</td>'.repeat(cols)}</tr>`).join('')
  const kv = (rows: [string, string][]) => rows.map(([k, x]) => `<tr><td>${esc(k)}</td><td class="n">${x === '' ? '' : esc(x)}</td></tr>`).join('')
  const kv4 = (rows: [string, string][]) => { let o = ''; for (let i = 0; i < rows.length; i += 2) { const [a, b] = [rows[i]!, rows[i + 1] ?? ['', '']]; o += `<tr><td>${esc(a[0])}</td><td class="n">${esc(a[1])}</td><td>${esc(b[0])}</td><td class="n">${esc(b[1])}</td></tr>` } return o }
  const pay = p.payments.map((l, i) => `<tr><td class="n">${esc(l.code || String(i + 1).padStart(3, '0'))}</td><td>${esc(l.label)}</td><td class="n">${qn(l.qty)}</td><td class="n">${v(l.rate)}</td><td class="n">${v(l.grossUp)}</td><td class="n">${v(l.taxValue)}</td><td class="n">${v(l.amount)}</td></tr>`).join('')
  const yn = (b: boolean | undefined) => (b == null ? '' : b ? 'כן' : 'לא')
  const dedRows: [string, number][] = [['מס הכנסה', c.incomeTax], ['ביטוח לאומי', c.bl], ['מס בריאות', c.health], ...(p.pensionFunds ?? []).map((d) => [d.label, num(d.amount)] as [string, number])]
  const ded = dedRows.map(([k, x]) => `<tr><td>${esc(k)}</td><td class="n">${f2(x)}</td></tr>`).join('')
  const vol = (p.voluntary ?? []).map((d) => `<tr><td>${esc(d.label)}</td><td class="n">${f2(num(d.amount))}</td></tr>`).join('')
  const netSalary = r2(c.gross - c.mandatory)
  const Y = p.ytdPrev, ytd = (k: keyof PayslipYtd, cur: number) => f2(r2((Y ? num(Y[k]) : 0) + cur))
  const bal = (b?: { prev: number; accrued: number; used: number }) => b ? [qn(b.prev) || '0', qn(b.accrued) || '0', qn(b.used) || '0', qn(num(b.prev) + num(b.accrued) - num(b.used)) || '0'] : ['', '', '', '']
  const va = bal(p.vacation), si = bal(p.sick)
  const body = `<style>
.ps{padding:8mm 10mm 0;font-size:8.3pt}.ps b{font-weight:700}
.hd{display:flex;justify-content:space-between;align-items:flex-start;border:1.2px solid #000;padding:2.5mm 3mm}
.hd .er b{font-size:12pt;display:block}.hd .er div{font-size:8pt}.hd .tt{text-align:left}.hd .tt b{font-size:14pt;display:block}.hd .tt div{font-size:10pt;font-weight:700}.hd .tt small{font-size:7.5pt}
.grid{display:grid;grid-template-columns:repeat(6,1fr);border:1px solid #000;border-top:0}.grid .c{border-left:1px solid #999;border-top:1px solid #999;padding:0.6mm 1.5mm;min-height:8.5mm}.grid .c:nth-child(6n){border-left:0}
.grid small{display:block;font-size:6.8pt;color:#333}.grid b{font-size:8.3pt}
.t{width:100%;border-collapse:collapse;border:1px solid #000}.t th{background:#e4e4e4;border-bottom:1px solid #000;font-size:7.6pt;padding:0.6mm 1.5mm;text-align:right}.t td{padding:0.35mm 1.5mm;border-left:1px solid #ccc}.t td:last-child{border-left:0}
.t .tot td{border-top:1px solid #000;font-weight:700;background:#f2f2f2}.sec{margin-top:2.2mm}.two{display:grid;grid-template-columns:1fr 1fr;gap:2.5mm}.three{display:grid;grid-template-columns:1fr 1fr 1fr;gap:2.5mm}
.sum{display:grid;grid-template-columns:repeat(5,1fr);border:1.2px solid #000;margin-top:2.2mm}.sum div{padding:1.2mm 2mm;border-left:1px solid #000;text-align:center}.sum div:last-child{border-left:0;background:#e4e4e4}
.sum small{display:block;font-size:7pt}.sum b{font-size:10pt}.sum div:last-child b{font-size:12pt}
.bank{border:1px solid #000;border-top:0;padding:0.8mm 2mm;font-size:8pt}
</style><div class="ps">
<div class="hd"><div class="er"><b>${esc(E.name)}</b>${E.address ? `<div>${esc(E.address)}</div>` : ''}<div>מספר תאגיד / ח.פ <span class="n">${esc(E.companyId)}</span> · תיק ניכויים <span class="n">${esc(E.deductionsFile)}</span>${E.blFile ? ` · תיק ב"ל <span class="n">${esc(E.blFile)}</span>` : ''}</div></div>
<div class="tt"><b>תלוש שכר</b><div>לחודש ${esc(monthName)}</div><small>תאריך הפקה ${dmy(meta.createdAt.slice(0, 10))} · דף 1 מתוך 1</small></div></div>
<div class="grid">${cellsRow([['מספר עובד', W.number || ''], ['שם העובד', W.name], ['מספר זהות', W.idNumber], ['מחלקה', W.department || ''], ['תחילת עבודה', W.startDate && DATE.test(W.startDate) ? dmy(W.startDate) : ''], ['ותק', seniority(W.startDate, p.month)],
    ['בסיס השכר', W.salaryBasis || ''], ['סוג משרה', W.jobType || ''], ['משרה בב"ל', W.blJob || ''], ['תושב', yn(W.resident)], ['דירוג / דרגה', [W.rank, W.grade].filter(Boolean).join(' / ')], ['בעל שליטה', yn(W.controlling)],
    ['חלקיות משרה', W.jobPct != null && num(W.jobPct) ? qn(num(W.jobPct) <= 1 ? num(W.jobPct) * 100 : num(W.jobPct)) + '%' : ''], ['מצב משפחתי', W.maritalStatus || ''], ['נקודות זיכוי', qn(p.creditPoints ?? 2.25)], ['אופן תשלום', W.payMethod || ''], ['בנק / חשבון', W.bank || ''], ['כתובת', W.address || '']])}</div>
<table class="t sec"><thead><tr><th style="width:8%">סמל</th><th>תאור התשלום</th><th style="width:9%">כמות</th><th style="width:11%">תעריף</th><th style="width:11%">גילום</th><th style="width:13%">שווי למס</th><th style="width:14%">סכום</th></tr></thead>
<tbody>${pad(pay, p.payments.length, 8, 7)}<tr class="tot"><td></td><td>סה"כ תשלומים</td><td></td><td></td><td class="n">${v(c.grossUp)}</td><td class="n">${v(c.taxValues)}</td><td class="n">${f2(c.gross)}</td></tr></tbody></table>
<div class="two sec"><table class="t"><thead><tr><th>ניכויי חובה</th><th style="width:30%">סכום</th></tr></thead><tbody>${pad(ded, dedRows.length, 6, 2)}<tr class="tot"><td>סה"כ ניכויי חובה</td><td class="n">${f2(c.mandatory)}</td></tr></tbody></table>
<table class="t"><thead><tr><th>ניכויי רשות</th><th style="width:30%">סכום</th></tr></thead><tbody>${pad(vol, (p.voluntary ?? []).length, 6, 2)}<tr class="tot"><td>סה"כ ניכויי רשות</td><td class="n">${f2(c.voluntary)}</td></tr></tbody></table></div>
<div class="sum"><div><small>סה"כ תשלומים</small><b class="n">${f2(c.gross)}</b></div><div><small>ניכויי חובה</small><b class="n">${f2(c.mandatory)}</b></div><div><small>שכר נטו</small><b class="n">${f2(netSalary)}</b></div><div><small>ניכויי רשות</small><b class="n">${f2(c.voluntary)}</b></div><div><small>נטו לתשלום</small><b class="n">${f2(c.net)}</b></div></div>
${W.bank ? `<div class="bank">הועבר לחשבון: <span class="n">${esc(W.bank)}</span></div>` : ''}
<div class="three sec" style="grid-template-columns:1.8fr 1.1fr 1.1fr"><table class="t"><thead><tr><th colspan="4">נתונים נוספים</th></tr></thead><tbody>${kv4([['ימי עבודה', qn(p.workDays)], ['שכר חייב מס', f2(c.taxable)], ['שעות עבודה', qn(p.workHours)], ['שכר ב. לאומי', f2(c.blBase)], ['שעות ליום', qn(p.hoursPerDay)], ['שכר מבוטח', v(p.insuredSalary)],
    ['שעות היעדרות', qn(p.absenceHours)], ['בסיס קרן השתלמות', v(p.hishtalmutBase)], ['אחוז מס שולי', Math.round(c.marginal * 100) + '%'], ['זיכוי נקודות', f2(c.pointsCredit)], ['חישוב מצטבר', c.cumulative ? 'כן' : 'לא'], ['זיכוי פנסיה', v(c.pensionCredit)],
    ['שכר מינימום לחודש', f2(MIN_WAGE.month)], ['שכר מינימום לשעה', f2(MIN_WAGE.hour)]])}</tbody></table>
<table class="t"><thead><tr><th colspan="2">הפרשות מעסיק</th></tr></thead><tbody>${kv([['ב. לאומי מעסיק', f2(c.employerBl)], ['גמל / פנסיה מעסיק', v(p.employerPension)], ['פיצויים', v(p.employerSeverance)], ['לפיצ׳ — לא חויב מס', v(p.severanceTaxFree)], ['קרה״ש מעסיק', v(p.employerHishtalmut)]])}</tbody></table>
<table class="t"><thead><tr><th colspan="2">מצטבר ${mi > 1 ? 'ינואר–' + esc(HEB_MONTH[mi - 1] ?? '') : esc(HEB_MONTH[0])} ${esc(yr)}</th></tr></thead><tbody>${kv([['ברוטו', ytd('gross', c.gross)], ['שווי למס', ytd('taxValues', c.taxValues)], ['שכר ב. לאומי', f2(r2((Y?.blBase ?? 0) + c.blBase))], ['מס הכנסה', ytd('incomeTax', c.incomeTax)], ['ביטוח לאומי', ytd('bl', c.bl)], ['מס בריאות', ytd('health', c.health)],
    ...(p.pensionFunds ?? []).map((f) => [f.label, f2(r2((Y?.funds?.[f.label] ?? 0) + num(f.amount)))] as [string, string]), ['נטו', ytd('net', c.net)]])}</tbody></table></div>
<table class="t sec"><thead><tr><th style="width:24%"></th><th>יתרה קודמת</th><th>צבירה</th><th>ניצול</th><th>יתרה</th></tr></thead><tbody>
<tr><td><b>חופשה (ימים)</b></td>${va.map((x) => `<td class="n">${x}</td>`).join('')}</tr><tr><td><b>מחלה (ימים)</b></td>${si.map((x) => `<td class="n">${x}</td>`).join('')}</tr></tbody></table>
</div>`
  return sheet('payslip', cpa, body, meta, false, [], { noLetterhead: true, footLeft: `הופק ע"י ${esc(cpa.office || ('רו"ח ' + cpa.name))}` })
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

/* ══ מאזן (דן 22/12: "מאזן מבוקר") ══
   "מבוקר" רק כשרואה החשבון ביקר בפועל: אז העמוד הראשון הוא דוח רואה החשבון המבקר והחתימה שלו עליו — החתימה היא ההצהרה שלו.
   בלי ביקורת: המאזן מסומן "לא מבוקר" בכותרת, והחתימה = שרואה החשבון ערך אותו על סמך הנתונים שנמסרו. */
export interface BalLine { label: string; amount: number; prev?: number | null }
export interface BalanceInput {
  businessName: string; idNumber: string; ownerName?: string; businessType?: string
  /** תאריך המאזן YYYY-MM-DD; prevDate — עמודת השוואה (לא חובה) */
  date: string; prevDate?: string
  currentAssets: BalLine[]; fixedAssets: BalLine[]
  currentLiabilities: BalLine[]; longTermLiabilities: BalLine[]; equity: BalLine[]
  audited: boolean
  /** פסקת הפניית תשומת לב / הסתייגות — כתובה על ידי רואה החשבון (לא חובה) */
  emphasis?: string
}
const sumB = (a: BalLine[], prev = false) => a.reduce((s, l) => s + ils(prev ? l.prev : l.amount), 0)
export function balanceTotals(b: Pick<BalanceInput, 'currentAssets' | 'fixedAssets' | 'currentLiabilities' | 'longTermLiabilities' | 'equity'>, prev = false) {
  const ca = sumB(b.currentAssets, prev), fa = sumB(b.fixedAssets, prev), cl = sumB(b.currentLiabilities, prev), ll = sumB(b.longTermLiabilities, prev), eq = sumB(b.equity, prev)
  return { ca, fa, assets: ca + fa, cl, ll, eq, liabEq: cl + ll + eq, diff: ca + fa - (cl + ll + eq) }
}
export function balanceProblems(b: BalanceInput, cpa: Partial<CpaProfile> | null | undefined): string[] {
  const out: string[] = []
  if (cpaMissing(cpa)) out.push(CPA_MSG)
  if (!String(b.businessName ?? '').trim()) out.push('חסר שם העסק')
  if (!/^\d{5,9}$/.test(String(b.idNumber ?? '').trim())) out.push('מספר זהות / ח"פ לא תקין')
  if (!DATE.test(b.date)) out.push('תאריך המאזן לא תקין')
  if (b.prevDate && (!DATE.test(b.prevDate) || b.prevDate >= b.date)) out.push('תאריך ההשוואה לא תקין')
  const all = [...b.currentAssets, ...b.fixedAssets, ...b.currentLiabilities, ...b.longTermLiabilities, ...b.equity]
  if (!b.currentAssets.length && !b.fixedAssets.length) out.push('אין נכסים')
  if (!b.equity.length) out.push('אין הון')
  if (all.some((l) => !String(l.label ?? '').trim())) out.push('יש שורה בלי שם')
  if (all.some((l) => !Number.isFinite(Number(l.amount)))) out.push('יש סכום לא תקין')
  if (all.length > 26) out.push('עד 26 שורות במאזן (עמוד אחד)')
  const t = balanceTotals(b)
  if (t.diff) out.push(`המאזן לא מאוזן: נכסים ${fmtIls(t.assets)} מול התחייבויות והון ${fmtIls(t.liabEq)} (הפרש ${fmtIls(t.diff)})`)
  if (b.prevDate) { const p = balanceTotals(b, true); if (p.diff) out.push(`עמודת ההשוואה לא מאוזנת (הפרש ${fmtIls(p.diff)})`) }
  return out
}
export function balanceHtml(b: BalanceInput, cpa: CpaProfile, meta: Meta): string {
  const t = balanceTotals(b), P = b.prevDate ? balanceTotals(b, true) : null, cmp = !!b.prevDate
  const row = (label: string, v: number | null, pv: number | null, cls = '') => `<tr class="${cls}"><td class="lbl">${esc(label)}</td><td class="n t">${v == null ? '' : fmtIls(v)}</td>${cmp ? `<td class="n t pv">${pv == null ? '' : fmtIls(pv)}</td>` : ''}</tr>`
  const head = (s: string) => `<tr class="h"><td colspan="${cmp ? 3 : 2}">${esc(s)}</td></tr>`
  const grp = (title: string, a: BalLine[], tot: number, ptot: number | null) => a.length ? head(title) + a.map((l) => row(l.label, ils(l.amount), cmp ? ils(l.prev) : null)).join('') + row('', tot, ptot, 'sum') : ''
  const title = b.audited ? 'מאזן' : 'מאזן (לא מבוקר)'
  const body = `<style>
.hd{padding:4mm 14mm 0;font-size:9.5pt}.hd div{margin:0.5mm 0}
h1{text-align:center;font-size:15pt;margin:4mm 0 0}.sub{text-align:center;font-size:9pt;margin:0.5mm 0}
table{width:150mm;margin:3mm auto 0;border-collapse:collapse}td{padding:0.7mm 1.5mm}.lbl{padding-inline-start:4mm}.t{width:32mm}.pv{color:#333}
.h td{font-size:10.5pt;padding-top:2mm;font-weight:700}.sum .t{border-top:1px solid #000}
.tot td{font-size:11pt;font-weight:700;padding-top:2mm}.tot .t{border-top:1px solid #000;border-bottom:3px double #000}
.colh td{font-size:8.5pt;text-decoration:underline}.sec td{font-size:11.5pt;font-weight:700;padding-top:3mm;border-bottom:1px solid #1f3a5f}
.note{margin:3mm 14mm 0;font-size:8.5pt;color:#333}
</style>
<div class="hd"><div>שם העסק : ${esc(b.businessName)}</div><div>מספר עוסק / ח"פ : <span dir="ltr">${esc(b.idNumber)}</span></div>${b.ownerName ? `<div>בעל העסק : ${esc(b.ownerName)}</div>` : ''}${b.businessType ? `<div>סוג העסק : ${esc(b.businessType)}</div>` : ''}</div>
<h1>${title} ליום ${dmy(b.date)}</h1><div class="sub">בש"ח</div>
<table><tr class="colh"><td></td><td class="n t">${dmy(b.date)}</td>${cmp ? `<td class="n t">${dmy(String(b.prevDate))}</td>` : ''}</tr>
<tr class="sec"><td colspan="${cmp ? 3 : 2}">נכסים</td></tr>
${grp('נכסים שוטפים', b.currentAssets, t.ca, P && P.ca)}${grp('רכוש קבוע, נטו', b.fixedAssets, t.fa, P && P.fa)}
${row('סה"כ נכסים', t.assets, P && P.assets, 'tot')}
<tr class="sec"><td colspan="${cmp ? 3 : 2}">התחייבויות והון</td></tr>
${grp('התחייבויות שוטפות', b.currentLiabilities, t.cl, P && P.cl)}${grp('התחייבויות לזמן ארוך', b.longTermLiabilities, t.ll, P && P.ll)}${grp('הון', b.equity, t.eq, P && P.eq)}
${row('סה"כ התחייבויות והון', t.liabEq, P && P.liabEq, 'tot')}</table>
<div class="note">${b.audited ? 'דוח רואה החשבון המבקר המצורף מהווה חלק בלתי נפרד מהמאזן.' : 'המאזן לא בוקר ולא נסקר. הוא נערך על ידי רואה החשבון על סמך הנתונים והמסמכים שנמסרו לו.'}</div>`
  if (!b.audited) return sheet('balance', cpa, body, meta)
  /* העמוד הראשון — דוח רואה החשבון המבקר; עליו החתימה */
  const opinion = `<style>.op{padding:8mm 18mm 0;font-size:10.5pt;line-height:1.75}.op h1{font-size:14pt;text-align:center;margin:0 0 6mm}.op p{margin:0 0 3.5mm;text-align:justify}</style>
<div class="op"><h1>דוח רואה החשבון המבקר</h1>
<p>לכבוד ${esc(b.ownerName || b.businessName)} — ${esc(b.businessName)} (<span dir="ltr">${esc(b.idNumber)}</span>)</p>
<p>ביקרתי את המאזן המצורף של ${esc(b.businessName)} ליום ${dmy(b.date)}. המאזן הוא באחריות ${b.businessType === 'חברה' ? 'הדירקטוריון וההנהלה' : 'בעל העסק'}. אחריותי היא לחוות דעה על המאזן בהתבסס על ביקורתי.</p>
<p>ערכתי את ביקורתי בהתאם לתקני ביקורת מקובלים בישראל. על פי תקנים אלה נדרש ממני לתכנן את הביקורת ולבצעה במטרה להשיג מידה סבירה של ביטחון שאין במאזן הצגה מוטעית מהותית. ביקורת כוללת בדיקה מדגמית של ראיות התומכות בסכומים ובמידע שבמאזן, וכן בחינה של כללי החשבונאות שיושמו ושל האומדנים המשמעותיים. אני סבור שביקורתי מספקת בסיס נאות לחוות דעתי.</p>
<p>לדעתי, המאזן הנ"ל משקף באופן נאות, מכל הבחינות המהותיות, את המצב הכספי של ${esc(b.businessName)} ליום ${dmy(b.date)}, בהתאם לכללי חשבונאות מקובלים בישראל.</p>
${b.emphasis ? `<p>${esc(b.emphasis)}</p>` : ''}
<p>${esc(cpa.office || '')}${cpa.office ? ' · ' : ''}רואה חשבון ${esc(cpa.name)}</p></div>`
  return sheet('balance', cpa, opinion, meta, false, [body])
}

/* ══ אישור רואה חשבון (דן 22/12) — מחזור ורווח לשנים, לבנק / לגוף ══ */
export type LetterBasis = 'audited' | 'filed' | 'books'
export const LETTER_BASIS: Record<LetterBasis, string> = { audited: 'הדוחות הכספיים המבוקרים', filed: 'הדוחות שהוגשו למס הכנסה', books: 'ספרי החשבונות של העסק' }
export interface LetterYear { year: number; turnover: number; profit: number }
export interface LetterInput { to: string; businessName: string; idNumber: string; ownerName?: string; businessType?: string; basis: LetterBasis; years: LetterYear[]; date: string }
export function letterProblems(l: LetterInput, cpa: Partial<CpaProfile> | null | undefined): string[] {
  const out: string[] = []
  if (cpaMissing(cpa)) out.push(CPA_MSG)
  if (!String(l.to ?? '').trim()) out.push('חסר למי האישור (לכבוד)')
  if (!String(l.businessName ?? '').trim()) out.push('חסר שם העסק')
  if (!/^\d{5,9}$/.test(String(l.idNumber ?? '').trim())) out.push('מספר זהות / ח"פ לא תקין')
  if (!(l.basis in LETTER_BASIS)) out.push('חסר על סמך מה האישור')
  if (!DATE.test(l.date)) out.push('תאריך לא תקין')
  if (!l.years.length || l.years.length > 5) out.push('בין שנה אחת לחמש שנים')
  if (l.years.some((y) => !(y.year >= 2000 && y.year <= Number(l.date.slice(0, 4))) || !Number.isFinite(Number(y.turnover)) || !Number.isFinite(Number(y.profit)))) out.push('שנה או סכום לא תקינים')
  if (new Set(l.years.map((y) => y.year)).size !== l.years.length) out.push('שנה מופיעה פעמיים')
  return out
}
export function letterHtml(l: LetterInput, cpa: CpaProfile, meta: Meta): string {
  const ys = [...l.years].sort((a, b) => b.year - a.year)
  const body = `<style>.lt{padding:8mm 18mm 0;font-size:10.5pt;line-height:1.75}.lt p{margin:0 0 3.5mm}.lt h1{font-size:13pt;text-align:center;margin:3mm 0 5mm;text-decoration:underline}
.lt table{border-collapse:collapse;margin:2mm auto 4mm;min-width:120mm}.lt th,.lt td{border:1px solid #444;padding:1.2mm 4mm}.lt th{background:#eef1f5;font-size:9.5pt}</style>
<div class="lt"><p style="text-align:left">${dmy(l.date)}</p>
<p>לכבוד<br><b>${esc(l.to)}</b></p>
<h1>הנדון: אישור רואה חשבון — ${esc(l.businessName)}</h1>
<p>לבקשת ${esc(l.ownerName || l.businessName)}${l.businessType ? ` (${esc(l.businessType)})` : ''}, מספר עוסק / ח"פ <span dir="ltr">${esc(l.idNumber)}</span>, ועל סמך ${LETTER_BASIS[l.basis]}, הריני לאשר כי המחזור והרווח לפני מס של העסק היו כדלקמן (בש"ח, לא כולל מע"מ):</p>
<table><tr><th>שנה</th><th>מחזור</th><th>רווח לפני מס</th></tr>${ys.map((y) => `<tr><td class="n" style="text-align:center">${y.year}</td><td class="n">${fmtIls(ils(y.turnover))}</td><td class="n">${fmtIls(ils(y.profit))}</td></tr>`).join('')}</table>
<p>אישור זה ניתן על סמך המסמכים שפורטו לעיל בלבד, לבקשת הלקוח ולצורך הצגתו בפני ${esc(l.to)}. אין באישור זה משום חוות דעת על הדוחות הכספיים${l.basis === 'audited' ? ' מעבר לחוות הדעת שניתנה עליהם' : ''}.</p>
<p>בכבוד רב,<br>${esc(cpa.office || '')}${cpa.office ? '<br>' : ''}רואה חשבון ${esc(cpa.name)}</p></div>`
  return sheet('letter', cpa, body, meta)
}

/* ══ בדיקה הצולבת (דן 22/12: "תקין ותואם") — דוח מול הדוחות האחרים של אותו לקוח ואותה שנה. לא חוסם: נכתב בהערות לרואה החשבון ובמסך ══ */
export interface PriorReport { kind: ReportKind; input: unknown; createdAt?: string }
const near = (a: number, b: number, pct = 0.02) => Math.abs(a - b) <= Math.max(1000, Math.abs(b) * pct)
export function crossCheck(kind: ReportKind, input: unknown, prior: PriorReport[]): string[] {
  const out: string[] = []
  const latest = (k: ReportKind, year: number) => prior.filter((r) => r.kind === k).find((r) => {
    const i = r.input as Record<string, unknown>
    return k === 'vat' ? Number(i.year) === year : k === 'pnl' ? String(i.to ?? '').slice(0, 4) === String(year) && String(i.from ?? '').slice(0, 4) === String(year) : false
  })
  const vatSales = (year: number) => { const r = latest('vat', year); if (!r) return null; const t = vatReport(r.input as VatInput).total; return t.taxable + t.exempt + t.zero }
  if (kind === 'pnl') {
    const p = input as PnlInput, y = Number(p.to.slice(0, 4))
    if (p.from.slice(0, 4) === p.to.slice(0, 4)) {
      const rev = pnlTotals(p).revenue, v = vatSales(y)
      if (v != null && !near(rev, v)) out.push(`הכנסות ${y} בדוח (${fmtIls(rev)}) שונות מסה"כ העסקאות בדיווחי המע"מ (${fmtIls(v)})`)
    }
  }
  if (kind === 'vat') {
    const v = input as VatInput, t = vatReport(v).total, sales = t.taxable + t.exempt + t.zero, pr = latest('pnl', v.year)
    if (pr) { const rev = pnlTotals(pr.input as PnlInput).revenue; if (!near(rev, sales)) out.push(`סה"כ העסקאות ${v.year} (${fmtIls(sales)}) שונה מההכנסות בדוח רווח והפסד (${fmtIls(rev)})`) }
  }
  if (kind === 'letter') {
    for (const y of (input as LetterInput).years) {
      const pr = latest('pnl', y.year)
      if (pr) { const t = pnlTotals(pr.input as PnlInput); if (!near(ils(y.turnover), t.revenue)) out.push(`מחזור ${y.year} באישור (${fmtIls(ils(y.turnover))}) שונה מהדוח (${fmtIls(t.revenue)})`); if (!near(ils(y.profit), t.net)) out.push(`רווח ${y.year} באישור (${fmtIls(ils(y.profit))}) שונה מהדוח (${fmtIls(t.net)})`) }
      const v = vatSales(y.year); if (v != null && !near(ils(y.turnover), v)) out.push(`מחזור ${y.year} באישור (${fmtIls(ils(y.turnover))}) שונה מדיווחי המע"מ (${fmtIls(v)})`)
    }
  }
  return out
}
