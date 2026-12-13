/**
 * מסמכים בוואטסאפ → כרטיס הלקוח ודרייב (דן 30/11). פונקציות טהורות; השמירה ב-lib/crm/wa-docs.ts.
 *   לקוח שולח מסמך — מזוהה לפי הטלפון ונשמר בתיקייה שלו בדרייב.
 *   איש צוות (דן / הדס / ניסים…) שולח — מזוהה לפי הכיתוב (שם או טלפון של הלקוח); אם לא — המערכת שואלת "לאיזה כרטיס לקוח לשייך?".
 */
export interface ClientLite { id: string; name?: string; phone?: string; spousePhone?: string; status?: string; deletedAt?: string | null }

const digits = (s: unknown) => String(s ?? '').replace(/\D/g, '')
/** 05… / 972… / +972… → 05… */
export function localPhone(s: unknown): string {
  let d = digits(s); if (d.startsWith('972')) d = '0' + d.slice(3); return d
}
const norm = (s: unknown) => String(s ?? '').replace(/[֑-ׇ]/g, '').replace(/["'׳״.,\-–—()]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()

/** לקוחות שמתאימים לטקסט: טלפון (9+ ספרות) או שם — כל המילים שבטקסט מופיעות בשם, או השם המלא בתוך הטקסט. שם מלא זהה — קודם */
export function matchClients(clients: ClientLite[], query: string): ClientLite[] {
  const live = clients.filter((c) => c && !c.deletedAt && c.status !== 'cancelled')
  const q = String(query ?? '').trim(), d = localPhone(q)
  if (d.length >= 9) return live.filter((c) => [c.phone, c.spousePhone].some((p) => p && localPhone(p) === d))
  const nq = norm(q); if (nq.length < 2) return []
  const words = nq.split(' ').filter((w) => w.length >= 2)
  const hit = live.filter((c) => { const n = norm(c.name); if (!n) return false; return words.length && words.every((w) => n.split(' ').some((x) => x.startsWith(w))) || (n.length >= 4 && nq.includes(n)) })
  return hit.sort((a, b) => Number(norm(b.name) === nq) - Number(norm(a.name) === nq) || String(a.name).localeCompare(String(b.name), 'he'))
}

/** תשובה "2" מתוך רשימה ממוספרת → המזהה; אחרת null */
export function pickChoice(text: string, options: string[]): string | null {
  const m = String(text ?? '').trim().match(/^(\d{1,2})\.?$/); if (!m) return null
  const i = Number(m[1]) - 1; return i >= 0 && i < options.length ? options[i]! : null
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf', 'video/mp4': 'mp4', 'audio/ogg': 'ogg',
  'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.ms-excel': 'xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx' }
const KIND: Record<string, string> = { image: 'תמונה', document: 'מסמך', video: 'וידאו', audio: 'הקלטה', sticker: 'מדבקה' }
/** שם הקובץ בדרייב: "<לקוח> — <כיתוב / שם הקובץ / סוג> — YYYY-MM-DD HH.MM.<ext>" (שעון ישראל) */
export function docFileName(clientName: string, m: { type: string; text?: string; media?: { filename?: string; mime?: string; caption?: string } | null }, atIso: string): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(atIso))
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? '00', when = `${g('year')}-${g('month')}-${g('day')} ${g('hour')}.${g('minute')}`
  const fn = String(m.media?.filename ?? ''), ext = (fn.match(/\.([A-Za-z0-9]{1,5})$/)?.[1] ?? EXT[String(m.media?.mime ?? '').split(';')[0]!] ?? 'bin').toLowerCase()
  /* שם קובץ — רק למסמך (בתמונה זה מזהה אקראי של וואטסאפ) */
  const label = String(m.media?.caption || m.text || '').trim() || (m.type === 'document' ? fn.replace(/\.[A-Za-z0-9]{1,5}$/, '').trim() : '') || KIND[m.type] || 'קובץ'
  const clean = (s: string) => s.replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim()
  return clean(`${clientName || 'לקוח'} — ${label.slice(0, 80)} — ${when}`) + '.' + ext
}

/** הודעת וואטסאפ שהיא מסמך (לא טקסט, לא מדבקה) */
export const isDoc = (m: { type: string; media?: { url?: string } | null }) => ['image', 'document', 'video', 'audio'].includes(m.type) && !!m.media?.url

/** הצוות לפי הטלפון: הנייד של דן (ownerPhone), טלפוני ההתראות (notifyPhones) והטלפון של כל משתמש. לא נפתח להם ליד */
export interface StaffSettings { ownerPhone?: string; notifyPhones?: Record<string, string>; users?: { username?: string; resp?: string; label?: string; phone?: string; deletedAt?: string | null }[] }
const RESP: Record<string, string> = { dan: 'דן', hadas: 'הדס', nissim: 'ניסים' }
export function staffOf(s: StaffSettings | null | undefined, phone: string): { key: string; label: string } | null {
  const p = localPhone(phone); if (p.length < 9 || !s) return null
  const users = (s.users ?? []).filter((u) => u && !u.deletedAt), keyOf = (u: { resp?: string; username?: string }) => u.resp || String(u.username ?? '').trim().toLowerCase()
  const label = (k: string) => users.find((u) => keyOf(u) === k)?.label || RESP[k] || k
  if (s.ownerPhone && localPhone(s.ownerPhone) === p) return { key: 'dan', label: label('dan') }
  for (const [k, v] of Object.entries(s.notifyPhones ?? {})) if (v && localPhone(v) === p) return { key: k, label: label(k) }
  for (const u of users) if (u.phone && localPhone(u.phone) === p) return { key: keyOf(u), label: u.label || label(keyOf(u)) }
  return null
}

/** ההודעה ששואלת את איש הצוות לאיזה לקוח לשייך */
export function askText(n: number, options: ClientLite[], query = ''): string {
  const what = n === 1 ? 'המסמך' : n + ' המסמכים'
  if (options.length) return (query ? 'מצאתי כמה לקוחות ל"' + query + '"' : 'לאיזה כרטיס לקוח לשייך את ' + what + '?') + '\n' +
    options.map((c, i) => (i + 1) + '. ' + (c.name || 'ללא שם') + (c.phone ? ' · ' + localPhone(c.phone) : '')).join('\n') + '\nשלח את המספר מהרשימה, או שם / טלפון של הלקוח. "ביטול" — להשאיר בתיבת הוואטסאפ.'
  return (query ? 'לא מצאתי לקוח "' + query + '". ' : '') + 'לאיזה כרטיס לקוח לשייך את ' + what + '? שלח שם או טלפון של הלקוח. "ביטול" — להשאיר בתיבת הוואטסאפ.'
}

/** כל אנשי הצוות עם טלפון (דן 5/12 — וואטסאפ כמנהל המשרד): אותו זיהוי כמו staffOf, מפתח אחד לכל אחד */
export function staffAll(s: StaffSettings | null | undefined): { key: string; label: string; phone: string }[] {
  if (!s) return []
  const users = (s.users ?? []).filter((u) => u && !u.deletedAt), keyOf = (u: { resp?: string; username?: string }) => u.resp || String(u.username ?? '').trim().toLowerCase()
  const label = (k: string) => users.find((u) => keyOf(u) === k)?.label || RESP[k] || k
  const out = new Map<string, { key: string; label: string; phone: string }>(), add = (key: string, lab: string, ph: unknown) => { const p = localPhone(ph); if (key && p.length >= 9 && !out.has(key)) out.set(key, { key, label: lab, phone: p }) }
  if (s.ownerPhone) add('dan', label('dan'), s.ownerPhone)
  for (const [k, v] of Object.entries(s.notifyPhones ?? {})) add(k, label(k), v)
  for (const u of users) add(keyOf(u), u.label || label(keyOf(u)), u.phone)
  return [...out.values()]
}

/**
 * דן 13/12: "הדס לא תהיה חשופה לכלל הנתונים — רק דברים טכניים, בלי כספים, בוואטסאפ".
 * שיחה פנימית = עם טלפון של איש צוות אחר (דן, ניסים…): שם מגיעים סיכום היום עם הכספים, שאלות הגבייה, הדוחות. מי שאין לו גישה לכספים לא מקבל אותן מהשרת.
 * השיחה של הצופה עצמו (מה שנשלח אליו) — כן.
 */
export function waInternalFor(s: StaffSettings | null | undefined, doc: { phone?: unknown; staff?: unknown } | null | undefined, viewerKey: string): boolean {
  if (!doc) return false
  const st = staffOf(s, String(doc.phone ?? ''))
  if (st) return st.key !== viewerKey
  return !!doc.staff && String(doc.staff) !== viewerKey
}
/** סכומים בטקסט שיוצא לאיש צוות בלי גישה לכספים: "15,000 ₪" / "₪15,000" / "15000 ש״ח" → [סכום] */
export const noMoney = (t: string) => String(t ?? '').replace(/₪\s?-?[\d][\d,.]*(?:\s?(?:אלף|K|k))?|-?\d[\d,.]*\s?(?:אלף\s?)?(?:₪|ש["״]ח|שקלים|שקל|ש'ח|NIS)/g, '[סכום]')
