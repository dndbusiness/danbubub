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
/** כמו procType במסך: proc.type → המוצר → הסיווג (פרטית / רכב) → משכנתא */
const PROC_OF_PRODUCT: Record<string, string> = { private_loan: 'private', car_loan: 'car', vehicle_lien: 'car', business_nonbank: 'business', state_guarantee: 'business', business_credit: 'business' }
export const procTypeOf = (c: Doc) => s((c.proc as Doc | undefined)?.type) || PROC_OF_PRODUCT[s(c.product)] || ({ 'פרטית': 'private', 'רכב': 'car' } as Record<string, string>)[s(c.ctype)] || 'mortgage'
/** כמו leadType במסך: ctype → טבלה של אבינועם (לא ידנית) = נכסים → לפי קמפיין / מודעה / פלטפורמה */
export function leadTypeOf(l: Doc, sheets: Doc[] = []): string {
  if (l.ctype) return s(l.ctype)
  const src = sheets.find((x) => l.srcKey ? s(x.key || s(x.fileId).slice(0, 12)) === s(l.srcKey) : s(x.label || 'טבלת לידים') === s(l.sheet))
  const manual = !!(src && (src.manual || src.marketer === 'ידני'))
  if (l.source === 'sheet' && (!l.marketer || l.marketer === 'אבינועם') && !manual) return 'נכסים'
  const t = [l.campaign, l.ad, l.platform].map(s).join(' ')
  return /רכב/.test(t) ? 'רכב' : /עסק/.test(t) ? 'עסקים' : /נכס|משכנתא|דירה/.test(t) ? 'נכסים' : ''
}
/** "נבדק — לא זכאי" נשמר כ-stage = ineligible + sub = fin_checked_inelig (stagePatch) */
export const isCheckedInelig = (l: Doc) => s(l.sub) === 'fin_checked_inelig' || s(l.stage) === 'fin_checked_inelig'
export type RejKind = 'private' | 'car'
/** סעיף 4 (דן 26/12: "גם רכב"): לקוח בתהליך private / car עם approval = rejected · ליד פרטית / רכב ב"נבדק — לא זכאי". שורה אחת לאדם (טלפון, אחרת המזהה) + ממה נדחה */
export function rejectedPeople(clients: Doc[], leads: Doc[], sheets: Doc[] = []) {
  const people = new Map<string, { key: string; kinds: Set<RejKind>; clientIds: string[]; leadIds: string[] }>()
  const at = (k: string) => { let p = people.get(k); if (!p) people.set(k, p = { key: k, kinds: new Set(), clientIds: [], leadIds: [] }); return p }
  for (const c of clients.filter(live)) { const t = procTypeOf(c); if ((t === 'private' || t === 'car') && s(c.approval) === 'rejected') { const p = at(phone(c.phone) || 'c:' + s(c.id)); p.kinds.add(t); p.clientIds.push(s(c.id)) } }
  for (const l of leads.filter(live)) { if (!isCheckedInelig(l)) continue; const t = leadTypeOf(l, sheets), k: RejKind | null = t === 'פרטית' ? 'private' : t === 'רכב' ? 'car' : null
    if (k) { const p = at(phone(l.phone) || 'l:' + s(l.id)); p.kinds.add(k); p.leadIds.push(s(l.id)) } }
  return [...people.values()]
}
/** ספירה בלבד */
export function rejectedQuick(clients: Doc[], leads: Doc[], sheets: Doc[] = []) {
  const P = rejectedPeople(clients, leads, sheets)
  return { people: P.length, private: P.filter((p) => p.kinds.has('private')).length, car: P.filter((p) => p.kinds.has('car')).length,
    fromClients: P.reduce((a, p) => a + p.clientIds.length, 0), fromLeads: P.reduce((a, p) => a + p.leadIds.length, 0) }
}
/** סיכום לספירה בלבד */
export function statusScan(clients: Doc[], files: Map<string, Doc>, tickets: Doc[], leads: Doc[], sheets: Doc[] = []) {
  const C = clients.filter(live), byKind: Record<string, number> = {}
  for (const c of C) { const k = contradiction(c, s(files.get(s(c.id))?.status) || undefined); if (k) byKind[k] = (byKind[k] ?? 0) + 1 }
  const T = tickets.filter(live)
  return { clients: C.length, contradictory: Object.values(byKind).reduce((a, b) => a + b, 0), byKind,
    tickets: { all: T.length, open: T.filter((t) => s(t.status) !== 'closed').length },
    rejected: rejectedQuick(clients, leads, sheets) }
}
