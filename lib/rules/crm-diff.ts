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

/* ── "לא למחוק כלום" (דן 17/12): הגנה בכל כתיבה ──────────────────────────────────────────────
   כל כתיבה (מהדף, מג'וב, מ-webhook) עוברת כאן לפני שנשמרת:
   1. יומן (log) והיסטוריית סטטוסים (stHist) — רק מתווספים. רשומה שהייתה נשארת, גם כשהכותב
      החזיק עותק ישן או קיצץ ל-300. לפי מפתח (id, ואם אין — זמן + כותב + טקסט); הגרסה החדשה גוברת.
   2. שיחות (calls) — לפי id: מתווספות ומתעדכנות, לא נעלמות.
   3. שדות שהשרת כותב (סקירת מסמכים, דוחות, AI, מיילים) — set שלא כולל אותם לא מוחק אותם. */
export const APPEND_ONLY = ['log', 'stHist', 'calls', 'srcHist'] as const /* srcHist — היסטוריית השיוך של ליד (דן 25/12, lib/rules/lead-origin.ts) */
export const SERVER_KEYS = ['docReview', 'repAuto', 'reports', 'ai', 'mails', 'log', 'stHist', 'calls', 'cnotes', 'origin', 'srcHist'] as const

type Ent = Record<string, unknown>
const entKey = (e: unknown, byId: boolean): string => {
  if (!e || typeof e !== 'object') return 'v:' + JSON.stringify(e)
  const x = e as Ent
  if (x.id != null && x.id !== '') return 'i:' + String(x.id)
  if (byId) return 'j:' + JSON.stringify(x)
  return 'k:' + String(x.at ?? '') + '|' + String(x.by ?? x.who ?? '') + '|' + String(x.text ?? x.kind ?? '')
}
const atOf = (e: unknown) => (e && typeof e === 'object' ? String((e as Ent).at ?? (e as Ent).date ?? '') : '')

/** איחוד בלי איבוד: מה שבחדש (בסדר שלו) + מה שהיה בישן ונעלם, ממוין לפי הסדר של הרשימה (חדש-ראשון או ישן-ראשון) */
export function mergeAppendOnly(prev: unknown, next: unknown, byId = false): unknown {
  if (!Array.isArray(prev) || !prev.length) return next
  if (!Array.isArray(next)) return next === undefined ? prev : next
  const seen = new Set(next.map((e) => entKey(e, byId)))
  const lost = prev.filter((e) => !seen.has(entKey(e, byId)))
  if (!lost.length) return next
  const all = [...next, ...lost]
  const ref = next.length >= 2 ? next : prev
  const desc = ref.length >= 2 && atOf(ref[0]) >= atOf(ref[ref.length - 1])
  return all.map((e, i) => [e, i] as const).sort((a, b) => {
    const x = atOf(a[0]), y = atOf(b[0])
    if (x === y) return a[1] - b[1]
    return (x < y ? -1 : 1) * (desc ? -1 : 1)
  }).map(([e]) => e)
}

/** לידים ולקוחות (שם נמצא האובדן — היסטוריה, שיחות, שיוך): כתיבה מלאה (set) לא מורידה שדה. להוריד = null / ריק במפורש (נרשם כשינוי).
    לא בשאר האוספים: שם מסמכים במזהה קבוע (אישור, שכר, התחייבות) נכתבים מחדש בכוונה כדי לאפס מצב */
const DEL_KEYS = new Set(['deletedAt', 'deletedBy', 'deleteApprovedBy'])
export const KEEP_ABSENT = new Set(['leads', 'clients'])

/** המסמך שיישמר: next, עם מה שאסור שייעלם מ-prev. keepAbsent — כל שדה שהיה ולא נשלח נשאר (set בנתונים עסקיים) */
export function protectDoc(prev: Doc | null | undefined, next: Doc, keepAbsent = false): Doc {
  if (!prev) return next
  const out: Doc = { ...next }
  /* "נמחק" לא נשמר מעצמו: כתיבה מלאה = יצירה מחדש (מסמך שנמחק ונוצר שוב באותו מזהה — נוכחות, "הכר את הלקוח", שכר) */
  if (keepAbsent) for (const [k, v] of Object.entries(prev)) if (!(k in out) && v !== undefined && !DEL_KEYS.has(k)) out[k] = v
  for (const k of SERVER_KEYS) if (!(k in out) && prev[k] !== undefined && !isEmpty(prev[k])) out[k] = prev[k]
  for (const k of APPEND_ONLY) if (k in out) out[k] = mergeAppendOnly(prev[k], out[k], k === 'calls')
  return out
}
