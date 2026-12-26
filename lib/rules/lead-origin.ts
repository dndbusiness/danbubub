/**
 * הספק המקורי של כל ליד + היסטוריית השיוך (דן 25/12: "לא לגרוס כלום מכל מקור — מה היה, איך היה, מדויק").
 *
 * origin — נקבע פעם אחת, כשהליד נכתב לראשונה (או מיומן השינויים, ללידים שנכנסו לפני כן), ולעולם לא משתנה:
 *   שינוי ספק של טבלה, שינוי שם של חיבור API, סנכרון מהטבלה או עותק ישן מהדף — לא נוגעים בו.
 * srcHist — כל שינוי בשדות השיוך (ספק / מקור / ערוץ / פלטפורמה / טבלה): מתי, מי, מה היה ומה נהיה. רק מתווסף.
 *
 * בלי I/O ובלי new Date() — הזמן והספק של ה-API בקלט. tests/lead-origin.test.ts
 */
type Doc = Record<string, unknown>

/** שדות השיוך של ליד */
export const SRC_KEYS = ['source', 'marketer', 'platform', 'channel', 'campaign', 'sheet', 'srcKey', 'apiConn'] as const
export type SrcSnap = Partial<Record<(typeof SRC_KEYS)[number], string>>

export interface LeadOrigin extends SrcSnap {
  /** הספק כפי שהליד נכנס */
  sup: string
  /** מתי הליד נכנס */
  at: string
  /** created = נקבע כשהליד נכתב לראשונה · audit = מהרשומה הראשונה ביומן השינויים · current = אין יומן, לפי מה שיש היום */
  how: 'created' | 'audit' | 'current'
}

export interface SrcChange { id: string; at: string; by: string; from: SrcSnap; to: SrcSnap }

/** שם פלטפורמה, לא ספק */
/** שם פלטפורמה או מוצר, לא ספק. דן 26/12: הטבלה של אבינועם נקראת "לידים כנגד נכס" — "כנגד נכס" שנבחר כספק = הטבלה של אבינועם */
export const PLATFORM_RE = /^(פייסבוק|פייסבוק לידים|facebook|fb|גוגל|google|אינסטגרם|instagram|טיקטוק|tiktok|טבלת לידים|טבלה|כנגד נכס|נכסים|עסקים|פרטיים|פרטית|רכב)$/i
const str = (v: unknown) => (v == null ? '' : String(v).trim())

export function srcSnap(d: Doc | null | undefined): SrcSnap {
  const o: SrcSnap = {}
  if (!d) return o
  for (const k of SRC_KEYS) { const v = str(d[k]); if (v) o[k] = v }
  return o
}

/** הספק לפי שדות הליד באותו רגע — אותו כלל כמו בדף (leadSupOf):
    טבלה → הספק שנרשם בליד מהטבלה (ברירת מחדל אבינועם) · API → הספק שכל לידי ה-API שלו (allApi), אחרת שם החיבור · אחר → המשווק */
export function originSup(f: SrcSnap, apiSup: string | null): string {
  if (f.source === 'api') return apiSup || f.marketer || f.platform || f.channel || 'API'
  /* טבלה: הספק שנרשם בליד. בייבוא הראשון (אוקטובר–נובמבר) נרשם לפעמים שם הפלטפורמה ("פייסבוק") במקום הספק — אז הספק של הטבלה,
     כמו בדף (supOfSrc): טבלה ששמה מצביע על אפטר יו → אפטר יו, אחרת אבינועם */
  if (f.source === 'sheet') return f.marketer && !PLATFORM_RE.test(f.marketer) ? f.marketer : /אפטר[\s־-]*יו|after[\s-]*you/i.test(f.sheet ?? '') ? 'אפטר יו' : 'אבינועם'
  return f.marketer || f.channel || f.platform || 'ידני'
}

export function makeOrigin(d: Doc | null | undefined, apiSup: string | null, at: string, how: LeadOrigin['how']): LeadOrigin {
  const f = srcSnap(d)
  return { ...f, sup: originSup(f, apiSup), at: str(d?.createdAt) || at, how }
}

const validOrigin = (o: unknown): o is LeadOrigin => !!o && typeof o === 'object' && !Array.isArray(o) && !!str((o as Doc).sup)

/** מה השתנה בשדות השיוך (רק המפתחות שהשתנו), או null */
export function srcChange(prev: Doc | null | undefined, next: Doc): { from: SrcSnap; to: SrcSnap } | null {
  if (!prev) return null
  const a = srcSnap(prev), b = srcSnap(next), from: SrcSnap = {}, to: SrcSnap = {}
  let any = false
  for (const k of SRC_KEYS) {
    if (!(k in next)) continue /* עדכון חלקי שלא שלח את השדה — לא שינוי */
    if ((a[k] ?? '') !== (b[k] ?? '')) { from[k] = a[k] ?? ''; to[k] = b[k] ?? ''; any = true }
  }
  return any ? { from, to } : null
}

/**
 * הליד שיישמר: next (אחרי protectDoc), עם הספק המקורי שלא משתנה ושורה ביומן השיוך על כל שינוי.
 * - יש origin קודם → נשאר כמו שהוא (גם אם נשלח אחר, גם אם נשלח null).
 * - אין קודם ונשלח origin תקין (מילוי מיומן השינויים, שחזור) → נשמר.
 * - ליד חדש → נקבע עכשיו, מהשדות שלו.
 * - ליד ישן בלי origin → לא נקבע כאן (ייקבע מיומן השינויים, שם רואים מה היה בהתחלה).
 */
export function stampLead(prev: Doc | null | undefined, next: Doc, ctx: { at: string; by: string; apiSup: string | null }): Doc {
  const out: Doc = { ...next }
  if (prev && validOrigin(prev.origin)) out.origin = prev.origin
  else if (validOrigin(next.origin)) out.origin = next.origin
  else if (!prev) out.origin = makeOrigin(next, ctx.apiSup, ctx.at, 'created')
  else delete out.origin
  const ch = srcChange(prev, next)
  if (ch) {
    const base = Array.isArray(out.srcHist) ? out.srcHist : Array.isArray(prev?.srcHist) ? prev!.srcHist as unknown[] : []
    const e: SrcChange = { id: 'w:' + ctx.at + ':' + Object.keys(ch.to).join(','), at: ctx.at, by: ctx.by, ...ch }
    out.srcHist = [e, ...base]
  }
  return out
}

/** ליד ששולחים אותו בלי origin / srcHist לא מאבד אותם — הם של השרת */
export const LEAD_SERVER_KEYS = ['origin', 'srcHist'] as const

/** הספק שכל הלידים מה-API שלו — כמו apiSup() בדף: התנאי האחרון של ספק בחבילה חודשית מסומן allApi.
    ברירת המחדל (דן 5/12): אפטר יו, allApi מ-12/2026 */
export const LEAD_MONTHLY_DEFAULT: Record<string, Doc[]> = { 'אפטר יו': [{ from: '2026-12', allApi: true }] }
export function apiSupOf(settings: Doc | null | undefined): string | null {
  const ref = (settings?.leadMonthly ?? {}) as Record<string, Doc[]>
  const of = (x: string) => (Array.isArray(ref[x]) && ref[x]!.length ? ref[x]! : LEAD_MONTHLY_DEFAULT[x] ?? [])
  let best: { x: string; t: Doc } | null = null
  for (const x of [...Object.keys(ref), ...Object.keys(LEAD_MONTHLY_DEFAULT)]) {
    const T = of(x).slice().sort((a, b) => str(a.from).localeCompare(str(b.from))), t = T[T.length - 1]
    if (t && t.allApi && (!best || str(t.at) > str(best.t.at))) best = { x, t }
  }
  return best ? best.x : null
}

/**
 * מילוי לליד שנכנס לפני שהיה origin — מיומן השינויים (audit_log): הרשומה הראשונה = מה שהיה בהתחלה,
 * וכל רשומה שבה השתנו שדות השיוך = שורה ב-srcHist.
 * rows: לפי הזמן, הישנה ראשונה. first — המצב הראשון שנרשם (INSERT: החדש; UPDATE ראשון: הישן).
 */
export function originFromAudit(lead: Doc, rows: { at: string; action: string; old: Doc | null; new: Doc | null }[], apiSup: string | null, now: string): { origin: LeadOrigin; srcHist: SrcChange[] } {
  if (!rows.length) return { origin: makeOrigin(lead, apiSup, now, 'current'), srcHist: [] }
  const r0 = rows[0]!, first = (r0.action === 'INSERT' ? r0.new : r0.old ?? r0.new) ?? lead
  const origin = makeOrigin({ ...first, createdAt: str(lead.createdAt) || str(first.createdAt) || r0.at }, apiSup, r0.at, 'audit')
  const hist: SrcChange[] = []
  for (const r of rows) {
    if (r.action !== 'UPDATE' || !r.old || !r.new) continue
    const ch = srcChange(r.old, { ...Object.fromEntries(SRC_KEYS.map((k) => [k, r.new![k] ?? ''])) })
    if (ch) hist.push({ id: 'a:' + r.at + ':' + Object.keys(ch.to).join(','), at: r.at, by: str(r.new.updatedBy) || 'יומן', ...ch })
  }
  return { origin, srcHist: hist.reverse() }
}
