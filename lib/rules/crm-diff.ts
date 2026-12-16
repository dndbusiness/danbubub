/**
 * מה אבד בשינוי של מסמך ב-CRM (דן 17/12: "נראה לי שנמחק מידע — חוסר בכספים ובנתוני הלקוחות. איך משחזרים ומבינים איפה הפערים").
 * משווה את הגרסה הקודמת לחדשה (מיומן השינויים, audit_log) ומחזיר רק מה שאבד: מחיקה, שדה שנעלם / התרוקן,
 * רשימה שהתקצרה, סכום שירד. פונקציה טהורה.
 */

export type Doc = Record<string, unknown>
export interface Loss { key: string; kind: 'deleted' | 'removed' | 'emptied' | 'shrunk' | 'money'; from: string; to: string }

/** שדות כסף — ירידה בהם = חשד לאובדן */
export const MONEY_KEYS = ['fee', 'paidBefore', 'baseAmount', 'amount', 'net', 'gross', 'vat', 'expectedPayAmount', 'value'] as const
/** שדות שמשתנים כל הזמן ואינם מידע */
const NOISE = new Set(['updatedAt', 'updatedBy', 'seq', 'lastActive', 'lastSeen', 'unread', 'syncedAt', 'readAt', 'at'])

const isEmpty = (v: unknown) => v == null || v === '' || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length === 0)
const show = (v: unknown) => { if (v == null) return '—'; if (Array.isArray(v)) return v.length + ' פריטים'; if (typeof v === 'object') return Object.keys(v as object).length + ' שדות'; const s = String(v); return s.length > 60 ? s.slice(0, 57) + '…' : s }
const num = (v: unknown) => (v === '' || v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null)

export function docLosses(oldData: Doc | null | undefined, newData: Doc | null | undefined, opts: { oldDeleted?: boolean; newDeleted?: boolean } = {}): Loss[] {
  const o = oldData || {}, n = newData || {}
  const out: Loss[] = []
  const wasAlive = !opts.oldDeleted && !o.deletedAt
  if (wasAlive && (opts.newDeleted || (!!n.deletedAt && !o.deletedAt))) out.push({ key: '*', kind: 'deleted', from: 'קיים', to: 'נמחק' })
  for (const k of Object.keys(o)) {
    if (NOISE.has(k) || k === 'deletedAt') continue
    const a = o[k], b = n[k]
    if (isEmpty(a)) continue
    if (!(k in n)) { out.push({ key: k, kind: 'removed', from: show(a), to: '—' }); continue }
    if (isEmpty(b)) { out.push({ key: k, kind: 'emptied', from: show(a), to: show(b) }); continue }
    if (Array.isArray(a) && Array.isArray(b) && b.length < a.length) { out.push({ key: k, kind: 'shrunk', from: a.length + ' פריטים', to: b.length + ' פריטים' }); continue }
    if ((MONEY_KEYS as readonly string[]).includes(k)) { const x = num(a), y = num(b); if (x != null && y != null && y < x) out.push({ key: k, kind: 'money', from: String(x), to: String(y) }) }
  }
  return out
}

/** כמה חמור: מחיקה / כסף > שדה שנעלם > רשימה שהתקצרה (יומן ארוך שנחתך ל-300 — לא חמור) */
export function lossScore(ls: Loss[], coll: string): number {
  let s = 0
  for (const l of ls) {
    if (l.kind === 'deleted') s += ['clients', 'transactions', 'expenses', 'planned', 'private', 'reTx', 'reExpenses'].includes(coll) ? 10 : 4
    else if (l.kind === 'money') s += 6
    else if (l.kind === 'removed' || l.kind === 'emptied') s += ['log', 'notes', 'note'].includes(l.key) ? 1 : 3
    else if (l.kind === 'shrunk') s += l.key === 'log' ? 0 : ['submissions', 'installments', 'checklist', 'scans', 'payments', 'tranches'].includes(l.key) ? 4 : 1
  }
  return s
}
