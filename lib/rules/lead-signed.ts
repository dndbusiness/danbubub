/**
 * ליד שחתם על הסכם → לקוח בתפעול, לבד (דן 17/12: "אם מסמך נחתם — הלקוח מועבר ישירות ללקוחות ולא מתעניינים.
 * אין 'הכר את הלקוח' בהלוואה מהירה — רק את הפרטים. השכ״ט לפי הטופס, כמה שהחתימו אותו: סכום מבוקש ואחוז ממנו /
 * סכום קבוע — מעביר לתפעול וממלא את השכ״ט הצפוי").
 * פונקציה טהורה: מה נכתב בכרטיס הלקוח. הכתיבה — lib/crm/lead-signed.ts, ברגע שהחותם האחרון חתם.
 */
type Doc = Record<string, unknown>

/** מה נשלח לחתימה — נשמר בליד ברגע השליחה (signSnap[מזהה המעטפה]), כדי שהשכ״ט יהיה בדיוק מה שנחתם */
export interface SignSnap { amount?: number | null; feeMode?: 'pct' | 'fixed' | null; feePct?: number | null; feeFixed?: number | null; ctype?: string | null }

export const TYPE_PRODUCT: Record<string, string> = { 'פרטית': 'private_loan', 'רכב': 'car_loan', 'עסקים': 'business_nonbank', 'נכסים': 'nonbank_mortgage' }
const SHORT: Record<string, 'private' | 'car'> = { private_loan: 'private', car_loan: 'car' }
const num = (v: unknown) => { const x = Number(String(v ?? '').replace(/[^\d.-]/g, '')); return Number.isFinite(x) && x > 0 ? x : 0 }
const r2 = (x: number) => Math.round(x * 100) / 100

/** השכ״ט שנחתם: אחוז מהסכום המבוקש, או סכום קבוע. fee = בש״ח לפני מע״מ (השכ״ט הצפוי בכרטיס) */
export function signedFee(s: SignSnap | null | undefined): { fee: number; feePct: number | null; feeFixed: number | null; baseAmount: number | null; text: string } {
  const amount = num(s?.amount) || null
  if (s?.feeMode === 'fixed') {
    const fixed = num(s.feeFixed)
    return { fee: fixed, feePct: null, feeFixed: fixed || null, baseAmount: amount, text: fixed ? fixed.toLocaleString('he-IL') + ' ₪ סכום קבוע + מע״מ' : 'סכום קבוע — לא מולא' }
  }
  const pct = num(s?.feePct)
  const fee = pct && amount ? Math.round(amount * pct / 100) : 0
  return { fee, feePct: pct ? r2(pct) / 100 : null, feeFixed: null, baseAmount: amount,
    text: pct ? r2(pct) + '%' + (amount ? ' מ-' + amount.toLocaleString('he-IL') + ' ₪ = ' + fee.toLocaleString('he-IL') + ' ₪ + מע״מ' : ' (בלי סכום מבוקש)') : 'לא נקבע בטופס' }
}

/** סוג התיק: מה שנבחר בהסכם (💳 / 🚗 / 💼 / 🏠), אחרת מהליד */
export function signedProduct(lead: Doc, snap: SignSnap | null | undefined, intakeKind?: string | null): { ctype: string | null; product: string } {
  const ctype = (snap?.ctype || (lead.ctype as string) || null) || null
  const byKind: Record<string, string> = { private: 'private_loan', car: 'car_loan', business: 'business_nonbank', property: 'nonbank_mortgage' }
  return { ctype, product: (ctype && TYPE_PRODUCT[ctype]) || (intakeKind && byKind[intakeKind]) || 'nonbank_mortgage' }
}

/** כרטיס הלקוח החדש. id = מזהה הליד (כמו "חתם — העבר לתפעול" ב"הכר את הלקוח", כך שהקליטה והמסמכים עוברים איתו) */
export function clientFromSignedLead(lead: Doc, snap: SignSnap | null | undefined, opts: { envId: string; signedAt: string; pdfUrl?: string | null; title: string; intakeKind?: string | null; at: string; addDays3: string }): Doc {
  const id = String(lead.id)
  const S0 = (lead.sign as Doc | undefined) ?? {}
  const f = signedFee(snap ?? { amount: num(S0.amount), feeMode: (S0.feeMode as 'pct' | 'fixed') ?? 'pct', feePct: num(S0.feePct), feeFixed: num(S0.feeFixed) })
  const { ctype, product } = signedProduct(lead, snap, opts.intakeKind)
  const short = SHORT[product]
  const hist = { open: { done: opts.at, by: 'sign' }, sign: { done: opts.signedAt, by: 'sign' }, submit: { start: opts.at } }
  return {
    id, name: lead.name || lead.phone || 'לקוח', phone: lead.phone || '', email: lead.email || '', ...(lead.idNumber ? { idNumber: lead.idNumber } : {}), ...(lead.address ? { address: lead.address } : {}),
    ...(S0.spouse && S0.spouseName ? { spouseName: S0.spouseName, spousePhone: S0.spousePhone || '' } : {}),
    source: lead.platform || lead.campaign || lead.source || '', leadId: id, division: 'finance', status: 'open', stage: 'signed_collecting_docs', approval: 'pending',
    product, ...(ctype ? { ctype } : {}),
    fee: f.fee, feePct: f.feePct, feeFixed: f.feeFixed, baseAmount: f.baseAmount, ...(f.baseAmount ? { requestAmount: f.baseAmount } : {}),
    tags: [], checklist: [], submissions: [], signDate: opts.signedAt.slice(0, 10),
    agreementStatus: 'signed', agreementSignedAt: opts.signedAt, agreementSignId: opts.envId, ...(opts.pdfUrl ? { agreementPdfUrl: opts.pdfUrl } : {}),
    resp: short ? (lead.resp || 'nissim') : 'hadas',
    nextAction: { text: short ? 'העברה לגורם המממן' : 'איסוף מסמכים', date: opts.addDays3 },
    ...(short ? { proc: { type: short, step: 'submit', hist } } : {}),
    convertedBy: 'sign', convertPending: true,
    log: [{ at: opts.at, by: 'sign', who: 'חתימה', auto: true, text: '✍️ חתם על "' + opts.title + '" — עבר ללקוחות (לא מתעניין) · שכ״ט צפוי: ' + f.text + (short ? ' · הלוואה ' + (short === 'private' ? 'מהירה' : 'רכב') + ': בלי "הכר את הלקוח"' : '') }],
    createdAt: opts.at, updatedAt: opts.at,
  }
}
