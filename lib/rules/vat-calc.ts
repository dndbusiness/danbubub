/**
 * סיכום דיווחי מע"מ מהחשבוניות של הלקוח (דן 22/12: "שהמערכת תלמד לחשב את אלה באסנא: פטורות · אפס · מס תשומות ציוד · מס תשומות אחרות").
 * כל חשבונית מסווגת:
 *   מכירה — חייבת / פטורה / אפס.   ספק — תשומות ציוד / תשומות אחרות / בלי מע"מ לקיזוז.
 * סדר ההחלטה: מה שנלמד (סיווג ידני לאותו לקוח / ספק, או לחשבונית) → עמודת המע"מ בקובץ → מילים בשם ובתיאור → ברירת מחדל.
 * כל סיווג ניתן לתיקון, והתיקון נשמר לשם הצד ("נלמד") וחל על כל החשבוניות שלו מעכשיו. הצעה — רואה החשבון חותם.
 * טהור — אין I/O. השמירה ב-app/api/crm/vat-calc.
 */
import type { ClientInvoice, InvoiceKind } from './client-recon'
import { vatRateOn } from './client-recon'

export type SaleClass = 'taxable' | 'exempt' | 'zero'
export type PurchaseClass = 'equip' | 'other' | 'none'
export type VatClass = SaleClass | PurchaseClass
export const VAT_CLASS_LABEL: Record<VatClass, string> = { taxable: 'חייבת', exempt: 'פטורה', zero: 'אפס', equip: 'תשומות ציוד', other: 'תשומות אחרות', none: 'בלי מע״מ לקיזוז' }
export const SALE_CLASSES: SaleClass[] = ['taxable', 'exempt', 'zero']
export const PURCHASE_CLASSES: PurchaseClass[] = ['equip', 'other', 'none']
export const classFits = (kind: InvoiceKind, c: string): c is VatClass => (kind === 'sale' ? (SALE_CLASSES as string[]) : (PURCHASE_CLASSES as string[])).includes(c)

export interface VatRule { cls: VatClass; at: string; by?: string }
/** מה שהמערכת למדה ללקוח אחד: לפי שם הצד (מכירה / ספק בנפרד) ולפי חשבונית בודדת */
export interface VatRules { parties?: Record<string, VatRule>; invoices?: Record<string, VatRule> }

export type VatSource = 'invoice' | 'learned' | 'vatcol' | 'words' | 'default'
export const VAT_SOURCE_LABEL: Record<VatSource, string> = { invoice: 'סומן לחשבונית', learned: 'נלמד', vatcol: 'לפי עמודת המע״מ', words: 'לפי השם / התיאור', default: 'ברירת מחדל' }

export interface VatLine {
  id: string; kind: InvoiceKind; date: string; period: string; number?: string; party?: string; amount: number
  cls: VatClass; source: VatSource; reason: string
  /** סכום לפני מע"מ ומע"מ (שליליים בזיכוי) */
  net: number; vat: number
  /** לבדוק עם רואה החשבון (רכב, מע"מ שלא תואם לשיעור…) */
  check?: string
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const norm = (s: unknown) => String(s ?? '').replace(/[׳״'"]+/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase()
/** מפתח הלמידה: סוג + שם הצד מנורמל ("sale|acme ltd") */
export const partyKey = (kind: InvoiceKind, party: string | undefined) => { const p = norm(party); return p ? kind + '|' + p : '' }

/** לקוח בחו"ל / יצוא — מועמד לאפס */
const FOREIGN = /\b(ltd|limited|inc|llc|gmbh|b\.?v|s\.?a|s\.?r\.?l|ag|plc|corp|co)\b|יצוא|ייצוא|export|חו.?ל|תושב חוץ|אילת/i
/** ציוד — רכוש קבוע */
const EQUIP = /מחשב|לפטופ|מסך|מדפסת|שרת|ציוד|ריהוט|רהיט|כיסא|כסא|שולחן|ארון|מזגן|מכונה|מכונות|טאבלט|אייפד|אייפון|מצלמ|כלי עבודה|\b(ksp|ivory|bug|lenovo|dell|apple|macbook|iphone|ipad|asus|acer|samsung|logitech)\b|איבורי|באג|מחסני חשמל/i
/** מתכלים — לא רכוש קבוע גם כשכתוב "ציוד" */
const CONSUMABLE = /ציוד משרדי|כלי כתיבה|ציוד מתכלה|חומרי ניקוי/
const CAR = /רכב|ליסינג|מכונית|דלק|פז |סונול|דור אלון|delek|ten |yellow/i

export function periodOf(date: string, freq: 'monthly' | 'bimonthly'): string {
  const m = Number(date.slice(5, 7)), y = date.slice(0, 4)
  const e = freq === 'monthly' ? m : m + (m % 2)
  return String(e).padStart(2, '0') + '/' + y
}

export function classifyInvoice(inv: ClientInvoice, rules: VatRules = {}): Omit<VatLine, 'period'> {
  const rate = vatRateOn(inv.date), sign = inv.credit ? -1 : 1
  const gross = Math.abs(Number(inv.amount) || 0)
  const hasVat = inv.vat !== undefined && inv.vat !== null && Number.isFinite(Number(inv.vat))
  const vatCol = hasVat ? Math.abs(Number(inv.vat)) : null
  const text = (inv.party ?? '') + ' ' + (inv.desc ?? '')
  const k = partyKey(inv.kind, inv.party)
  let cls: VatClass, source: VatSource, reason: string, check: string | undefined
  const byInv = rules.invoices?.[inv.id], byParty = k ? rules.parties?.[k] : undefined
  if (byInv && classFits(inv.kind, byInv.cls)) { cls = byInv.cls; source = 'invoice'; reason = 'סומן ידנית לחשבונית הזו' }
  else if (byParty && classFits(inv.kind, byParty.cls)) { cls = byParty.cls; source = 'learned'; reason = 'נלמד: כל החשבוניות של ' + (inv.party ?? '') }
  else if (inv.kind === 'sale') {
    if (vatCol !== null && vatCol > 0.5) { cls = 'taxable'; source = 'vatcol'; reason = 'יש מע״מ בחשבונית' }
    else if (vatCol !== null) { const f = FOREIGN.test(text); cls = f ? 'zero' : 'exempt'; source = f ? 'words' : 'vatcol'; reason = f ? 'בלי מע״מ, לקוח בחו״ל / יצוא' : 'בלי מע״מ בחשבונית' }
    else if (FOREIGN.test(text)) { cls = 'zero'; source = 'words'; reason = 'לקוח בחו״ל / יצוא' }
    else { cls = 'taxable'; source = 'default'; reason = 'אין עמודת מע״מ — הסכום כולל מע״מ' }
  } else {
    if (vatCol !== null && vatCol <= 0.5) { cls = 'none'; source = 'vatcol'; reason = 'אין מע״מ בחשבונית' }
    else if (EQUIP.test(text) && !CONSUMABLE.test(text)) { cls = 'equip'; source = 'words'; reason = 'ציוד לפי השם / התיאור' }
    else { cls = 'other'; source = vatCol !== null ? 'vatcol' : 'default'; reason = vatCol !== null ? 'יש מע״מ בחשבונית' : 'אין עמודת מע״מ — הסכום כולל מע״מ' }
  }
  let net: number, vat: number
  if (cls === 'exempt' || cls === 'zero' || cls === 'none') { net = inv.net !== undefined ? Math.abs(inv.net) : gross; vat = 0 }
  else if (vatCol !== null && vatCol > 0.5) { vat = vatCol; net = inv.net !== undefined ? Math.abs(inv.net) : r2(gross - vatCol) }
  else { net = r2(gross / (1 + rate)); vat = r2(gross - net) }
  if (vatCol !== null && vatCol > 0.5 && net > 0 && Math.abs(vat - net * rate) > Math.max(1, net * rate * 0.02)) check = `המע״מ בחשבונית (${vat}) לא ${Math.round(rate * 100)}% מהסכום לפני מע״מ`
  if (inv.kind === 'purchase' && cls !== 'none' && CAR.test(text)) check = 'רכב / דלק — לרוב קיזוז חלקי בלבד, לאשר מול רואה החשבון'
  return { id: inv.id, kind: inv.kind, date: inv.date, number: inv.number, party: inv.party, amount: r2(sign * gross), cls, source, reason, net: r2(sign * net), vat: r2(sign * vat), ...(check ? { check } : {}) }
}

export interface VatCalcPeriod { period: string; taxable: number; exempt: number; zero: number; inputEquip: number; inputOther: number; vatOut: number; count: number }
export interface VatCalcResult {
  /** לטופס סיכום המע"מ: עסקאות חייבות (לפני מע"מ) · פטורות · אפס · מס תשומות ציוד · מס תשומות אחרות */
  periods: VatCalcPeriod[]
  lines: VatLine[]
  /** חשבוניות מחוץ לשנה */
  outside: number
  sum: { sales: number; purchases: number; learned: number; checks: number; byClass: Record<VatClass, number> }
}

export function vatFromInvoices(invoices: ClientInvoice[], rules: VatRules, year: number, freq: 'monthly' | 'bimonthly'): VatCalcResult {
  const keys = (freq === 'monthly' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [2, 4, 6, 8, 10, 12]).map((m) => String(m).padStart(2, '0') + '/' + year)
  const P = new Map<string, VatCalcPeriod>(keys.map((k) => [k, { period: k, taxable: 0, exempt: 0, zero: 0, inputEquip: 0, inputOther: 0, vatOut: 0, count: 0 }]))
  const seen = new Set<string>(), lines: VatLine[] = []
  let outside = 0
  for (const inv of invoices) {
    if (!inv || seen.has(inv.id)) continue
    seen.add(inv.id)
    if (String(inv.date).slice(0, 4) !== String(year)) { outside++; continue }
    const l = { ...classifyInvoice(inv, rules), period: periodOf(inv.date, freq) }
    lines.push(l)
    const p = P.get(l.period)!
    p.count++
    if (l.cls === 'taxable') { p.taxable += l.net; p.vatOut += l.vat }
    else if (l.cls === 'exempt') p.exempt += l.net
    else if (l.cls === 'zero') p.zero += l.net
    else if (l.cls === 'equip') p.inputEquip += l.vat
    else if (l.cls === 'other') p.inputOther += l.vat
  }
  const periods = [...P.values()].map((p) => ({ ...p, taxable: r2(p.taxable), exempt: r2(p.exempt), zero: r2(p.zero), inputEquip: r2(p.inputEquip), inputOther: r2(p.inputOther), vatOut: r2(p.vatOut) }))
  lines.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind))
  const byClass = { taxable: 0, exempt: 0, zero: 0, equip: 0, other: 0, none: 0 } as Record<VatClass, number>
  for (const l of lines) byClass[l.cls]++
  return { periods, lines, outside, sum: { sales: lines.filter((l) => l.kind === 'sale').length, purchases: lines.filter((l) => l.kind === 'purchase').length, learned: lines.filter((l) => l.source === 'learned' || l.source === 'invoice').length, checks: lines.filter((l) => l.check).length, byClass } }
}

/** לימוד: סיווג לשם הצד (כל החשבוניות שלו), או לחשבונית אחת כשאין שם. מחזיר כללים חדשים. */
export function learnVat(rules: VatRules, inv: ClientInvoice, cls: VatClass, at: string, by?: string, onlyThis = false): VatRules {
  if (!classFits(inv.kind, cls)) return rules
  const k = partyKey(inv.kind, inv.party), rule: VatRule = { cls, at, ...(by ? { by } : {}) }
  const invoices = { ...(rules.invoices ?? {}) }, parties = { ...(rules.parties ?? {}) }
  if (onlyThis || !k) invoices[inv.id] = rule
  else { parties[k] = rule; delete invoices[inv.id] }
  return { parties, invoices }
}
