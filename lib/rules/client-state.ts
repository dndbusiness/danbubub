/**
 * כרטיס לקוח — "מצב אחד ברור" (דן 26/12: "יותר מדי סטטוסים לאותה פעולה"). תצוגה בלבד: הערכים השמורים לא משתנים.
 * כאן: (1) מה כל שדה אומר על התיק — לספירת תיקים שהשדות בהם סותרים (לדן, בלי לתקן), (2) "נדחו בהלוואה מהירה" — לספירה לפני רשימה 4.
 * טהור, בלי I/O.
 */
export type Doc = Record<string, unknown>
export type Signal = 'done' | 'rejected' | 'cancelled'

const s = (v: unknown) => String(v ?? '')
/** מה כל שדה בתיק אומר — רק שדות שאומרים "נסגר" (הסתיים / נדחה / בוטל). פתוח / הוגש / אושר לא נחשבים סתירה */
export function closeSignals(c: Doc, fileStatus?: string): Partial<Record<Signal, string[]>> {
  const out: Partial<Record<Signal, string[]>> = {}, add = (k: Signal, f: string) => { (out[k] ??= []).push(f) }
  const st = s(c.status), ap = s(c.approval), stage = s(c.stage), col = s(c.collectKey), step = s((c.proc as Doc | undefined)?.step)
  if (st === 'won') add('done', 'status'); if (st === 'rejected') add('rejected', 'status'); if (st === 'lost' || st === 'cancelled') add('cancelled', 'status')
  if (ap === 'finished') add('done', 'approval'); if (ap === 'rejected') add('rejected', 'approval'); if (ap === 'cancelled') add('cancelled', 'approval')
  if (stage === 'completed') add('done', 'stage')
  if (col === 'completed') add('done', 'collectKey'); if (col === 'rejected') add('rejected', 'collectKey')
  if (step === 'done') add('done', 'proc.step')
  if (fileStatus === 'הושלם') add('done', 'files.status')
  return out
}
/** סוג הסתירה בתיק, או null. "open_but_closed" = סטטוס התיק פתוח / מדף, ושדה אחר אומר שנסגר */
export function contradiction(c: Doc, fileStatus?: string): string | null {
  const sig = closeSignals(c, fileStatus), kinds = (Object.keys(sig) as Signal[])
  if (kinds.length > 1) return kinds.sort().join('+')
  const st = s(c.status)
  if (kinds.length === 1 && (st === 'open' || st === 'hold' || st === '')) return 'open_but_' + kinds[0]
  return null
}
const live = (d: Doc) => !d.deletedAt
const phone = (v: unknown) => s(v).replace(/\D/g, '').replace(/^972/, '0')
const procType = (c: Doc) => s((c.proc as Doc | undefined)?.type) || (s(c.product) === 'private_loan' ? 'private' : s(c.product) === 'car_loan' ? 'car' : '')
/** "נדחו בהלוואה מהירה" (סעיף 4): לקוח בתהליך private עם approval = rejected, וליד מסוג פרטית ב-fin_checked_inelig. שורה אחת לאדם (לפי טלפון, אחרת המזהה) */
export function rejectedQuick(clients: Doc[], leads: Doc[], kind: 'private' | 'car' = 'private') {
  const people = new Set<string>(), ctype = kind === 'private' ? 'פרטית' : 'רכב'
  let fromClients = 0, fromLeads = 0
  for (const c of clients.filter(live)) if (procType(c) === kind && s(c.approval) === 'rejected') { fromClients++; people.add(phone(c.phone) || 'c:' + s(c.id)) }
  for (const l of leads.filter(live)) if (s(l.stage) === 'fin_checked_inelig' && s(l.ctype) === ctype) { fromLeads++; people.add(phone(l.phone) || 'l:' + s(l.id)) }
  return { fromClients, fromLeads, people: people.size }
}
/** סיכום לספירה בלבד */
export function statusScan(clients: Doc[], files: Map<string, Doc>, tickets: Doc[], leads: Doc[]) {
  const C = clients.filter(live), byKind: Record<string, number> = {}
  for (const c of C) { const k = contradiction(c, s(files.get(s(c.id))?.status) || undefined); if (k) byKind[k] = (byKind[k] ?? 0) + 1 }
  const T = tickets.filter(live)
  return { clients: C.length, contradictory: Object.values(byKind).reduce((a, b) => a + b, 0), byKind,
    tickets: { all: T.length, open: T.filter((t) => s(t.status) !== 'closed').length },
    rejectedQuick: rejectedQuick(clients, leads, 'private'), rejectedCar: rejectedQuick(clients, leads, 'car') }
}
