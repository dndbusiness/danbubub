/**
 * דן 17/12: "מחיקת לקוח / ליד / כספים או שינוי מעבר להוספה — יידרש אישור וסיסמה. המערכת לעולם לא תשכח לקוח / ליד / כסף.
 *  לא משנה איזה שינויים מתבצעים — התוכן לא יכול להשתנות."
 * פונקציה טהורה: הגרסה הקיימת + הגרסה החדשה → אילו שינויים דורשים קוד אישור.
 *   הוספה (מסמך חדש, שדה חדש, שדה שהיה ריק, עוד פריט ברשימה) — תמיד מותרת.
 *   מחיקה — דורשת קוד.
 *   כספים: שינוי של ערך קיים בתנועה / הוצאה (סכום, תאריך, סוג, לקוח, חברה, קטגוריה…) — דורש קוד, חוץ משדות תהליך (אישור תקבול, חשבונית, שידוך).
 *   צפי, שכר, חשבון לידים — טיוטות עבודה: רק מחיקה דורשת קוד.
 *   לקוח / ליד: מחיקה או החלפה של פרטי זיהוי וכסף (שם, טלפון, ת״ז, מייל, שכ״ט, סכום…), או רשימה שהתקצרה
 *   (הגשות, תשלומים, קבצים, יומן) — דורש קוד. שלב, סטטוס, אחראי ותגיות — עבודה רגילה, בלי קוד.
 */
export type Doc = Record<string, unknown>

export const FIN_COLLS = new Set(['transactions', 'reTx', 'planned', 'expenses', 'reExpenses', 'rePlanned', 'private', 'payroll', 'leadBills'])
/** רשומות כסף שקרה (תנועות, הוצאות קבועות) — גם שינוי ערך קיים דורש קוד. צפי, שכר, חשבון לידים ופרייבט (גם סיכומי יום) — רק מחיקה דורשת קוד */
export const FIN_FIELD_COLLS = new Set(['transactions', 'reTx', 'expenses', 'reExpenses'])
export const PEOPLE_COLLS = new Set(['clients', 'leads'])
export const isGuarded = (coll: string) => FIN_COLLS.has(coll) || PEOPLE_COLLS.has(coll)

/** בכספים: שדות שמשתנים בעבודה רגילה ולא משנים כמה כסף, מתי, של מי */
const FIN_FREE = new Set(['updatedAt', 'updatedBy', 'by', 'id', 'confirmed', 'confirmedAt', 'confirmedBy', 'invoice', 'invoiceAt', 'invoiceNo', 'invoiceUrl', 'received', 'receivedDate',
  'settleId', 'splitDecided', 'splitDecidedAt', 'splitDecidedBy', 'linkKey', 'matched', 'matchedAt', 'matchId', 'bankMatch', 'bankTxId', 'notes', 'note', 'receipt', 'receiptFileId', 'files', 'log',
  'restoredAt', 'restoredFrom', 'paidTxId', 'paidAt', 'via', 'movedFromClient', 'txTask', 'createdAt', 'createdBy', 'accrualId', 'at'])
/** בלקוח / ליד: תוכן שאסור שייעלם או יוחלף בלי אישור */
const PEOPLE_CONTENT: Record<string, string> = { name: 'שם', phone: 'טלפון', phone2: 'טלפון נוסף', email: 'מייל', idNumber: 'ת״ז', address: 'כתובת', spouseName: 'בן/בת זוג', spouseId: 'ת״ז בן/בת זוג',
  fee: 'שכ״ט', feePct: 'אחוז שכ״ט', baseAmount: 'סכום', amount: 'סכום', expectedFee: 'שכ״ט צפוי', division: 'חברה', clientId: 'כרטיס לקוח' }
const PEOPLE_LISTS: Record<string, string> = { submissions: 'הגשות', installments: 'פעימות', payments: 'תשלומים', files: 'קבצים', docs: 'מסמכים', scans: 'מסמכים סרוקים', log: 'יומן', calls: 'שיחות', emails: 'מיילים', conds: 'התניות' }
const FIN_LABEL: Record<string, string> = { net: 'סכום', gross: 'סכום כולל מע״מ', amount: 'סכום', vat: 'מע״מ', date: 'תאריך', nature: 'סוג', clientId: 'לקוח', division: 'חברה', deductible: 'מוכר / לא מוכר',
  category: 'קטגוריה', counterparty: 'ספק / משלם', description: 'תיאור', month: 'חודש', kind: 'סוג', label: 'שם' }

const empty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)) ? Number(v) : NaN)
/** 1000 ו-"1000" ו-1000.00 — אותו סכום (לא "שינוי") */
const sameVal = (a: unknown, b: unknown) => same(a, b) || (!isNaN(num(a)) && !isNaN(num(b)) && Math.abs(num(a) - num(b)) < 0.005)

export interface GuardResult { needs: boolean; reasons: string[] }

export function guardChange(coll: string, prev: Doc | null, next: Doc | null, opts: { op: 'set' | 'update' | 'delete'; prevRowDeleted?: boolean }): GuardResult {
  const reasons: string[] = []
  if (!isGuarded(coll)) return { needs: false, reasons }
  const existed = !!prev && !opts.prevRowDeleted && !prev.deletedAt
  if (!existed) return { needs: false, reasons } /* חדש / שחזור של מה שנמחק — הוספה */
  const what = coll === 'clients' ? 'לקוח' : coll === 'leads' ? 'ליד' : 'רשומה כספית'
  if (opts.op === 'delete' || !next || (!!next.deletedAt && !prev!.deletedAt)) return { needs: true, reasons: ['מחיקת ' + what] }
  if (FIN_COLLS.has(coll)) {
    if (!FIN_FIELD_COLLS.has(coll)) return { needs: false, reasons }
    for (const k of Object.keys(prev!)) {
      if (FIN_FREE.has(k) || empty(prev![k])) continue
      if (!(k in next) || !sameVal(prev![k], next[k])) reasons.push((empty(next[k]) ? 'מחיקת ' : 'שינוי ') + (FIN_LABEL[k] ?? k))
    }
  } else {
    for (const [k, label] of Object.entries(PEOPLE_CONTENT)) {
      if (empty(prev![k])) continue
      if (!sameVal(prev![k], next[k])) reasons.push((empty(next[k]) ? 'מחיקת ' : 'שינוי ') + label)
    }
    for (const [k, label] of Object.entries(PEOPLE_LISTS)) {
      const a = prev![k], b = next[k]
      if (Array.isArray(a) && a.length && (!Array.isArray(b) || b.length < a.length)) reasons.push(label + ': ' + a.length + ' ← ' + (Array.isArray(b) ? b.length : 0))
    }
  }
  return { needs: reasons.length > 0, reasons: [...new Set(reasons)] }
}
