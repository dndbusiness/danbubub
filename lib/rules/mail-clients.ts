/**
 * מיילים → כרטיס הלקוח (דן 5/12: "סינכרון של מיילים שנכנסים בשם לקוח — לשייך אותם לכרטיס באופן אוטומטי, את התוכן, את העדכונים,
 * שקלוד יעשה ניתוח וידע לומר איפה הדברים עומדים · עדכונים מהקרנות יופיעו ישירות ויתועדו בכרטיס הלקוח").
 * הכללים הטהורים. השרת: lib/crm/mail-clients.ts, הג'וב mail_clients.
 */

export const mailAddr = (s: unknown): string => { const t = String(s ?? ''), m = t.match(/<([^>]+)>/); return (m ? m[1]! : t).trim().toLowerCase() }
const isEmail = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)
const norm = (s: unknown) => String(s ?? '').replace(/[֑-ׇ]/g, '').replace(/["'׳״.,\-–—()]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()

export interface Party { kind: 'client' | 'lead'; id: string; name: string }
export interface MailIndex { byEmail: Map<string, Party>; names: { name: string; key: string; id: string }[] }
interface Person { id: string; name?: string; email?: string; spouseEmail?: string; mailAlias?: string; deletedAt?: string | null; status?: string }

/** כל כתובת → לקוח / ליד (לקוח גובר על ליד), ושמות מלאים של לקוחות לזיהוי בנושא (לעדכונים מגופים) */
export function buildIndex(clients: Person[], leads: Person[]): MailIndex {
  const byEmail = new Map<string, Party>()
  for (const [kind, A] of [['client', clients], ['lead', leads]] as const) for (const x of A) {
    if (!x || x.deletedAt) continue
    for (const e of [x.email, x.spouseEmail, ...String(x.mailAlias ?? '').split(/[,;\n]+/)].map(mailAddr).filter(isEmail))
      if (!byEmail.has(e) || (kind === 'client' && byEmail.get(e)!.kind === 'lead')) byEmail.set(e, { kind, id: x.id, name: x.name ?? '' })
  }
  /* שם מלא (שתי מילים לפחות, 6 תווים) — ושם שמופיע אצל יותר מלקוח אחד לא משמש לזיהוי */
  const cnt = new Map<string, number>(); for (const c of clients) if (!c.deletedAt) { const k = norm(c.name); cnt.set(k, (cnt.get(k) ?? 0) + 1) }
  const names = clients.filter((c) => !c.deletedAt && norm(c.name).split(' ').length >= 2 && norm(c.name).length >= 6 && cnt.get(norm(c.name)) === 1).map((c) => ({ name: c.name!, key: norm(c.name), id: c.id }))
  return { byEmail, names }
}

export interface MailHead { from: string; to: string[]; cc: string[]; subject: string; body?: string }
export type MailMatch = Party & { dir: 'in' | 'out'; via: 'email' | 'name'; other: string }
/**
 * למי המייל שייך. dir: מהכתובת שלנו = יוצא (לפי הנמענים), אחרת נכנס (לפי השולח). בלי כתובת מוכרת — שם מלא של לקוח בנושא
 * (או בשורה הראשונה של הגוף) = עדכון מגוף / עו״ד / שמאי על הלקוח. null = לא שייך לאף אחד.
 */
export function matchMail(m: MailHead, own: string[], ix: MailIndex): MailMatch | null {
  const me = new Set(own.map(mailAddr)), from = mailAddr(m.from), out = me.has(from)
  const others = (out ? [...m.to, ...m.cc] : [from, ...m.cc]).map(mailAddr).filter((e) => e && !me.has(e))
  let best: (Party & { other: string }) | null = null
  for (const e of others) { const h = ix.byEmail.get(e); if (h && (!best || (best.kind === 'lead' && h.kind === 'client'))) best = { ...h, other: e } }
  if (best) return { ...best, dir: out ? 'out' : 'in', via: 'email' }
  const hay = ' ' + norm(m.subject) + ' ' + norm(String(m.body ?? '').split('\n').slice(0, 3).join(' ')) + ' '
  const hit = ix.names.filter((n) => hay.includes(' ' + n.key + ' '))
  if (hit.length === 1) return { kind: 'client', id: hit[0]!.id, name: hit[0]!.name, dir: out ? 'out' : 'in', via: 'name', other: others[0] ?? from }
  return null
}

/** מי השולח ביחס ללקוח: הלקוח עצמו, גוף מימון (לפי דומיין של גוף מוכר), או אחר */
export function partyOf(addr: string, matchedByEmail: boolean, lenderDomains: string[]): 'client' | 'lender' | 'other' {
  if (matchedByEmail) return 'client'
  const d = mailAddr(addr).split('@')[1] ?? ''
  return d && lenderDomains.some((x) => d === x || d.endsWith('.' + x)) ? 'lender' : 'other'
}

export interface MailRec { id: string; threadId: string; at: string; dir: 'in' | 'out'; from: string; to: string; subject: string; snippet: string; via: 'email' | 'name'; party: string; account: string; url: string; files?: string[]; summary?: string; update?: string; actions?: string[] }
/** השורה ביומן הלקוח */
export function mailLogText(r: MailRec): string {
  const who = r.dir === 'out' ? '✉️ נשלח מייל ל' + r.to : r.party === 'lender' ? '🏦 עדכון מהגוף במייל (' + r.from + ')' : r.party === 'other' ? '✉️ מייל על הלקוח מ' + r.from : '✉️ מייל מהלקוח'
  return who + ': ' + (r.subject || '(בלי נושא)') + (r.summary ? '\n🤖 ' + r.summary : r.snippet ? '\n' + r.snippet.slice(0, 200) : '') + (r.update ? '\nמה זה אומר על התיק: ' + r.update : '') +
    (r.actions && r.actions.length ? '\nלעשות: ' + r.actions.join(' · ') : '') + (r.files && r.files.length ? '\n📎 ' + r.files.join(', ') + ' — נשמרו בתיקייה (מהמייל)' : '')
}
/** רשימת המיילים בכרטיס: החדש קודם, בלי כפילויות. דן 17/12: לא נחתך — אף מייל לא נעלם */
export function addMail(list: MailRec[] | null | undefined, r: MailRec, max = Infinity): MailRec[] {
  return [r, ...(list ?? []).filter((x) => x.id !== r.id)].sort((a, b) => b.at.localeCompare(a.at)).slice(0, max)
}
