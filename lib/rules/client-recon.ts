/**
 * התאמה לבנק ללקוח (דן 22/12: "התאמה לבנק ללקוח" — מתוך הסקירה: "התאמה לבנק ולאשראי, כולל התראה על תשלום בלי חשבונית").
 * דף הבנק של הלקוח מול רשימת החשבוניות שלו: נכנס ↔ חשבונית מכירה, יוצא ↔ חשבונית ספק.
 *   מותאם · לא צריך חשבונית (עמלות / מסים / הלוואות / אשראי / שכר — לפי התיאור, או סימון ידני) · חסרה חשבונית.
 * טהור — אין I/O. הניתוח של הקבצים ב-lib/import, השמירה ב-app/api/crm/client-recon.
 * ההתאמה היא הצעה: כל שורה ניתנת לסימון ידני ("לא צריך" / חיבור לחשבונית אחרת) ומה שסומן גובר.
 */
import { normalizeName } from '@/lib/intake/extract'

export interface ReconBankRow { ref: string; date: string; description: string; amount: number }
export type InvoiceKind = 'sale' | 'purchase'
export interface ClientInvoice {
  id: string; kind: InvoiceKind; date: string; number?: string; party?: string; amount: number; allocation?: string | null
  /** מהקובץ כשיש עמודות כאלה (לסיכום המע"מ — lib/rules/vat-calc.ts): לפני מע"מ · המע"מ · תיאור · חשבונית זיכוי */
  net?: number; vat?: number; desc?: string; credit?: true
}
export interface ReconDecisions { exempt?: Record<string, string>; links?: Record<string, string>; unexempt?: Record<string, true> }

export type RowStatus = 'matched' | 'exempt' | 'missing'
export interface ReconRow extends ReconBankRow {
  status: RowStatus
  invoiceId?: string
  score?: number
  reasons?: string[]
  /** למה לא צריך חשבונית (אוטומטי או ידני) */
  exemptReason?: string
  manual?: boolean
}
export interface ReconResult {
  rows: ReconRow[]
  openInvoices: ClientInvoice[]
  /** חשבוניות ספק מעל סף מספר ההקצאה בלי מספר הקצאה (רק כשברשימה יש עמודה כזו) */
  noAllocation: ClientInvoice[]
  sum: {
    rows: number; matched: number; exempt: number; missing: number
    /** יצא מהבנק בלי חשבונית ספק — הוצאה שאין לה אסמכתא */
    missingOut: number; missingOutCount: number
    /** נכנס לבנק בלי חשבונית מכירה — הכנסה שלא הוצאה עליה חשבונית */
    missingIn: number; missingInCount: number
    /** הערכה: מע"מ תשומות שלא ניתן לקזז בלי החשבוניות החסרות (לפי השיעור בתאריך) */
    vatAtRisk: number
    openSales: number; openPurchases: number
  }
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const days = (a: string, b: string) => (Date.parse(a) - Date.parse(b)) / 86_400_000

/** שיעור המע"מ לפי תאריך: 17% עד 31/12/2024, 18% מ-1/1/2025 */
export const vatRateOn = (d: string) => (d < '2025-01-01' ? 0.17 : 0.18)
/**
 * סף מספר ההקצאה (לפני מע"מ) לפי תאריך החשבונית — מתווה רשות המסים:
 * 2024: 25,000 · 2025: 20,000 · ינואר–מאי 2026: 10,000 · מיוני 2026: 5,000. לאשר מול רואה החשבון.
 */
export function allocationThreshold(d: string): number {
  if (d < '2025-01-01') return 25_000
  if (d < '2026-01-01') return 20_000
  if (d < '2026-06-01') return 10_000
  return 5_000
}

/** תנועות שבדרך כלל אין להן חשבונית — לפי התיאור בדף. הצעה בלבד: אפשר לבטל בשורה. */
export const NO_INVOICE: { re: RegExp; reason: string }[] = [
  { re: /עמל[הות]|דמי ניהול חשבון|דמי כרטיס/, reason: 'עמלת בנק' },
  { re: /ריבית/, reason: 'ריבית' },
  { re: /ביטוח לאומי|בטוח לאומי/, reason: 'ביטוח לאומי' },
  { re: /מס הכנסה|פקיד שומה|מקדמ(ה|ות) מס/, reason: 'מס הכנסה' },
  { re: /מע["״']?מ|מעמ|מס ערך מוסף/, reason: 'תשלום מע"מ' },
  { re: /הלוואה|הלואה|החזר הלו/, reason: 'הלוואה' },
  { re: /משכורת|שכר עבודה|תלוש/, reason: 'שכר' },
  { re: /ישראכרט|לאומי קארד|(^|\s)כאל(\s|$)|מקס איט|\bmax\b|\bvisa\b|ויזה|אמריקן|דיינרס|כרטיס אשראי|כ\.אשראי/i, reason: 'חיוב כרטיס אשראי (מתאימים מול פירוט הכרטיס)' },
  { re: /העברה (בין|לחשבון שלי|עצמית)|בין חשבונות/, reason: 'העברה בין חשבונות' },
  { re: /משיכת מזומן|כספומט|הפקדת מזומן|הפקדה במזומן/, reason: 'מזומן' },
  { re: /פיקדון|פקדון|ני["״']?ע|ניירות ערך|חיסכון|חסכון/, reason: 'פיקדון / השקעה' },
  { re: /שיק חוזר|צ.?ק חוזר|החזרת שיק/, reason: 'שיק חוזר' },
  { re: /ארנונה|עירית|עיריית/, reason: 'ארנונה' },
]
export function autoExempt(description: string): string | null {
  for (const p of NO_INVOICE) if (p.re.test(description)) return p.reason
  return null
}

/** ציון התאמה שורת בנק ↔ חשבונית: סכום ± 1 ₪ (חובה), תאריך — התשלום עד 10 ימים לפני ועד 120 יום אחרי החשבונית, שם בתיאור = בונוס */
export function scorePair(row: ReconBankRow, inv: ClientInvoice): { score: number; reasons: string[] } | null {
  if ((row.amount > 0) !== (inv.kind === 'sale')) return null
  const diff = Math.abs(Math.abs(row.amount) - Math.abs(inv.amount))
  if (diff > 1) return null
  const d = days(row.date, inv.date)
  if (!(d >= -10 && d <= 120)) return null
  const reasons = [diff === 0 ? 'סכום זהה' : `סכום ±${diff.toFixed(2)}`, d === 0 ? 'אותו יום' : d > 0 ? `${Math.round(d)} ימים אחרי החשבונית` : `${Math.round(-d)} ימים לפני החשבונית`]
  let score = 0.55 + (diff === 0 ? 0.15 : 0.05) + (d >= 0 && d <= 45 ? 0.1 : 0) - (d < 0 ? 0.05 : 0)
  const name = normalizeName(inv.party ?? '')
  const hay = normalizeName(row.description)
  if (name.length >= 3 && (hay.includes(name) || name.split(' ').some((w) => w.length >= 3 && hay.includes(w)))) { score += 0.2; reasons.push('השם מופיע בתיאור') }
  if (inv.number && inv.number.length >= 3 && row.description.includes(inv.number)) { score += 0.1; reasons.push('מספר החשבונית בתיאור') }
  return { score: Math.min(1, r2(score)), reasons }
}

export function reconcile(bank: readonly ReconBankRow[], invoices: readonly ClientInvoice[], dec: ReconDecisions = {}): ReconResult {
  const byId = new Map(invoices.map((i) => [i.id, i]))
  const used = new Set<string>()
  const out = new Map<string, ReconRow>()
  // 1. סימון ידני גובר: "לא צריך חשבונית" וחיבור לחשבונית מסוימת
  for (const r of bank) {
    const ex = dec.exempt?.[r.ref]
    if (ex) { out.set(r.ref, { ...r, status: 'exempt', exemptReason: ex, manual: true }); continue }
    const link = dec.links?.[r.ref]
    const inv = link ? byId.get(link) : undefined
    if (inv && !used.has(inv.id)) { used.add(inv.id); out.set(r.ref, { ...r, status: 'matched', invoiceId: inv.id, score: 1, reasons: ['חובר ידנית'], manual: true }) }
  }
  // 2. שיבוץ אוטומטי: כל הזוגות האפשריים מהציון הגבוה לנמוך, כל שורה וכל חשבונית פעם אחת
  const pairs: { r: ReconBankRow; inv: ClientInvoice; score: number; reasons: string[] }[] = []
  for (const r of bank) {
    if (out.has(r.ref)) continue
    for (const inv of invoices) {
      if (used.has(inv.id)) continue
      const s = scorePair(r, inv)
      if (s) pairs.push({ r, inv, ...s })
    }
  }
  pairs.sort((a, b) => b.score - a.score || Math.abs(days(a.r.date, a.inv.date)) - Math.abs(days(b.r.date, b.inv.date)) || a.r.ref.localeCompare(b.r.ref))
  for (const p of pairs) {
    if (out.has(p.r.ref) || used.has(p.inv.id)) continue
    used.add(p.inv.id); out.set(p.r.ref, { ...p.r, status: 'matched', invoiceId: p.inv.id, score: p.score, reasons: p.reasons })
  }
  // 3. מה שנשאר: לא צריך חשבונית (לפי התיאור, אלא אם בוטל) או חסרה חשבונית
  for (const r of bank) {
    if (out.has(r.ref)) continue
    const auto = dec.unexempt?.[r.ref] ? null : autoExempt(r.description)
    out.set(r.ref, auto ? { ...r, status: 'exempt', exemptReason: auto } : { ...r, status: 'missing' })
  }
  const rows = bank.map((r) => out.get(r.ref)!)
  const miss = rows.filter((r) => r.status === 'missing')
  const mOut = miss.filter((r) => r.amount < 0), mIn = miss.filter((r) => r.amount > 0)
  const openInvoices = invoices.filter((i) => !used.has(i.id))
  const hasAlloc = invoices.some((i) => i.allocation !== undefined)
  const noAllocation = hasAlloc ? invoices.filter((i) => i.kind === 'purchase' && !String(i.allocation ?? '').trim() && Math.abs(i.amount) / (1 + vatRateOn(i.date)) > allocationThreshold(i.date)) : []
  return {
    rows, openInvoices, noAllocation,
    sum: {
      rows: rows.length, matched: rows.filter((r) => r.status === 'matched').length, exempt: rows.filter((r) => r.status === 'exempt').length, missing: miss.length,
      missingOut: r2(mOut.reduce((s, r) => s - r.amount, 0)), missingOutCount: mOut.length,
      missingIn: r2(mIn.reduce((s, r) => s + r.amount, 0)), missingInCount: mIn.length,
      vatAtRisk: r2(mOut.reduce((s, r) => { const v = vatRateOn(r.date); return s + (-r.amount) * v / (1 + v) }, 0)),
      openSales: openInvoices.filter((i) => i.kind === 'sale').length, openPurchases: openInvoices.filter((i) => i.kind === 'purchase').length,
    },
  }
}

/** נוסח בקשה ללקוח — רשימת התשלומים שחסרה להם חשבונית ספק (להעתקה; לא נשלח לבד) */
export function missingRequestText(res: ReconResult, clientFirstName = ''): string {
  const out = res.rows.filter((r) => r.status === 'missing' && r.amount < 0)
  const inn = res.rows.filter((r) => r.status === 'missing' && r.amount > 0)
  if (!out.length && !inn.length) return ''
  const d = (s: string) => s.slice(8, 10) + '/' + s.slice(5, 7)
  const f = (n: number) => Math.abs(Math.round(n)).toLocaleString('en-US')
  return [
    `שלום${clientFirstName ? ' ' + clientFirstName : ''}, בהתאמה של דף הבנק חסרות לנו אסמכתאות:`,
    ...(out.length ? ['', 'חשבוניות מספקים על התשלומים האלה:', ...out.map((r) => `• ${d(r.date)} — ${r.description} — ${f(r.amount)} ₪`)] : []),
    ...(inn.length ? ['', 'התקבולים האלה — על מה הם? (אם הוצאה חשבונית, נא לשלוח עותק):', ...inn.map((r) => `• ${d(r.date)} — ${r.description} — ${f(r.amount)} ₪`)] : []),
    '', 'אפשר לשלוח צילום או PDF כאן בוואטסאפ. תודה!',
  ].join('\n')
}
