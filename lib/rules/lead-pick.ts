/**
 * בחירת לידים לנציג (דן 17/12: "תעביר כעת לרמי 100 לידים — אלה שרוצים עד 100,000, מתחילת החודש, מהחדש לישן").
 * אותם כללים כמו בדף (leadSupOf / leadFacts / isLeadOpen ב-crm/harel-crm.html), כפונקציה טהורה — כדי לבחור גם בשרת.
 */
type Doc = Record<string, unknown>
export const AFTERU = 'אפטר יו'
const AFTERU_RE = /אפטר[\s־-]*יו|after[\s-]*you/i
const afterYouIn = (...xs: unknown[]) => xs.some((x) => AFTERU_RE.test(String(x ?? '')))
export const LEAD_OPEN = ['new', 'noanswer', 'followup', 'contacted', 'checking', 'thinking', 'meeting', 'proposal']
const LEAD_MONTHLY_DEFAULT: Record<string, { allApi?: boolean; at?: string; from?: string }[]> = { [AFTERU]: [{ from: '2026-12', allApi: true }] }

interface Settings { leadSheets?: Doc[]; leadMonthly?: Record<string, { allApi?: boolean; at?: string; from?: string }[]> }

/** הספק שכל ליד מה-API שייך אליו (חבילה חודשית עם allApi), כמו apiSup() בדף */
export function apiSup(st: Settings): string | null {
  const ref = st.leadMonthly ?? {}
  let best: { x: string; at: string } | null = null
  for (const x of [...Object.keys(ref), ...Object.keys(LEAD_MONTHLY_DEFAULT)]) {
    const T = (ref[x] ?? LEAD_MONTHLY_DEFAULT[x] ?? []).slice().sort((a, b) => String(a.from).localeCompare(String(b.from))), t = T[T.length - 1]
    if (t && t.allApi && (!best || String(t.at ?? '') > best.at)) best = { x, at: String(t.at ?? '') }
  }
  return best ? best.x : null
}
const srcManual = (s: Doc | undefined) => !!(s && (s.manual || s.marketer === 'ידני'))
const supOfSrc = (s: Doc | undefined) => srcManual(s) ? '' : (s && (s.marketer as string)) || (s && afterYouIn(s.label, s.channel) ? AFTERU : 'אבינועם')
const srcKey = (s: Doc) => (s.key as string) || String(s.fileId ?? '').slice(0, 12)

export function leadSupOf(l: Doc, st: Settings): string {
  const byText = afterYouIn(l.marketer, l.channel, l.platform, l.campaign, l.sheet, l.utm_source, l.source_name) ? AFTERU : null
  if (l.source === 'sheet') {
    const src = (st.leadSheets ?? []).find((s) => l.srcKey ? srcKey(s) === l.srcKey : ((s.label as string) || 'טבלת לידים') === l.sheet)
    return src ? supOfSrc(src) : byText || 'אבינועם'
  }
  const api = l.source === 'api' ? apiSup(st) : null
  return api || byText || String(l.marketer || l.platform || '')
}

/** הסכום המבוקש: "הכר את הלקוח" (בקשה / רכב / עסקי), אחרת מהליד */
export function leadAmount(l: Doc, intake: Doc | null | undefined): number | null {
  const x = intake ?? {}, num = (v: unknown) => v == null || v === '' ? null : Number(String(v).replace(/[^\d.]/g, '')) || 0
  const vals = [(x.request as Doc | undefined)?.amount, (x.car as Doc | undefined)?.amount, (x.biz as Doc | undefined)?.amount, l.amount].map(num)
  return vals.find((v) => v != null) ?? null
}

export interface PickOpts { sup: string; max: number; since: string; limit: number; to: string }
/** הלידים לנציג: פתוחים, של הספק, ביקשו עד max (ידוע), נכנסו מ-since, לא נמחקו / כפולים / נדל״ן — מהחדש לישן, עד limit.
    מי שכבר אצל הנציג — לא נספר שוב */
export function pickLeads(leads: Doc[], intakes: Map<string, Doc>, st: Settings, o: PickOpts): Doc[] {
  return leads.filter((l) => !l.deletedAt && !l.dupOf && l.division !== 'realestate' && LEAD_OPEN.includes(String(l.stage || 'new')) && l.resp !== o.to
      && String(l.createdAt ?? '') >= o.since && leadSupOf(l, st) === o.sup)
    .filter((l) => { const a = leadAmount(l, intakes.get(String(l.id)) ?? (l.clientId ? intakes.get(String(l.clientId)) : null)); return a != null && a > 0 && a <= o.max })
    .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))
    .slice(0, o.limit)
}

/** מי הנציג (רמי): שם משתמש rami / השם בכרטיס מתחיל ב"רמי". המפתח = resp או שם המשתמש (כמו userKey בדף) */
export function repKey(st: { users?: Doc[] }, name = 'רמי', username = 'rami'): string | null {
  const u = (st.users ?? []).find((x) => x && !x.deletedAt && (String(x.username ?? '').trim().toLowerCase() === username || new RegExp('^' + name + '(\\s|$)').test(String(x.label ?? '').trim())))
  return u ? String(u.resp || String(u.username ?? '').trim().toLowerCase()) : null
}
