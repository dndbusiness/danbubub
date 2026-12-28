import { beforeEach, describe, expect, it, vi } from 'vitest'
import { israelWallEpochToIso } from '@/lib/rules/voicenter-cdr'
import { decodeCsv, isVcMailReport, mailCallId, mailToCdr, mailWallEpoch, missedNeedsCallback, parseVcMail, sameCall, VC_MAIL_SUBJECT } from '@/lib/rules/voicenter-mail'

/** קליטת שיחות וויאסנטר מהמייל (דן 27/12). נתונים סינתטיים בלבד — מספרים 050000xxxx, שמות בדיה. */
const HEAD = 'משתמש,תאריך ושעה,מזהה מתקשר,מספר,כיוון שיחה,סוג שיחה,משך המתנה,משך שיחה,סטטוס השיחה,יעד'
const CSV = [HEAD,
  'רמי SP,10:00:00 27-12-2026,0730000001,0730000001,Outgoing Call,Click2Call,00:00:05,00:02:10,ANSWER,972500000101',
  'ניסים,11:00:00 27-12-2026,972500000102,0730000001,Incoming Call,Queue,00:00:20,00:00:00,CANCEL,0730000001',
  'ניסים,11:05:00 27-12-2026,972500000103,0730000001,Incoming Call,Queue,00:00:20,00:00:00,BUSY,0730000001',
  'ניסים,11:20:00 27-12-2026,0730000001,0730000001,Outgoing Call,Click2Call,00:00:05,00:00:00,CANCEL,972500000103',
  'ניסים,12:00:00 27-12-2026,972500000199,0730000001,Incoming Call,Queue,00:00:10,00:00:00,CANCEL,0730000001',
  'ניסים,12:00:30 27-12-2026,972500000104,0730000001,Incoming Call,Queue,00:00:03,00:01:00,ANSWER,0730000001',
  'ניסים,עכשיו,972500000105,,Incoming Call,Queue,,,ANSWER,',
].join('\r\n')

describe('הקובץ', () => {
  it('הנושא שהוגדר בוויאסנטר', () => { expect(isVcMailReport('שלום, מצרף את הדוח: ' + VC_MAIL_SUBJECT)).toBe(true); expect(isVcMailReport('דוח אחר')).toBe(false) })
  it('תאריך: שעה לפני תאריך (כמו בדוח), תאריך לפני שעה, לוכסנים, ISO', () => {
    const want = Date.UTC(2026, 11, 27, 17, 6, 52) / 1000
    expect(mailWallEpoch('17:06:52 27-12-2026')).toBe(want); expect(mailWallEpoch('27-12-2026 17:06:52')).toBe(want)
    expect(mailWallEpoch('27/12/2026 17:06:52')).toBe(want); expect(mailWallEpoch('2026-12-27 17:06:52')).toBe(want)
    expect(mailWallEpoch('עכשיו')).toBeNull(); expect(mailWallEpoch('17:06 45-12-2026')).toBeNull()
  })
  it('קידוד: UTF-8 עם BOM, UTF-16, windows-1255', () => {
    expect(decodeCsv(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(HEAD)]))).toEqual({ text: HEAD, enc: 'utf-8-bom' })
    const u16 = Buffer.from('\uFEFF' + HEAD, 'utf16le'); expect(decodeCsv(u16).text).toBe(HEAD)
    const w = Uint8Array.from([0xee, 0xf9, 0xfa, 0xee, 0xf9]) /* "משתמש" ב-windows-1255 */
    expect(decodeCsv(w)).toEqual({ text: 'משתמש', enc: 'windows-1255' })
  })
  it('שורות → שיחות: כיוון, הלקוח (יעד ביוצאת, מזהה מתקשר בנכנסת), נענתה לפי הסטטוס, משך', () => {
    const P = parseVcMail(CSV); expect(P.error).toBeUndefined(); expect(P.calls).toHaveLength(7)
    const [a, b, , d] = P.calls
    expect(a).toMatchObject({ dir: 'out', customer: '0500000101', answered: true, talkSec: 130, waitSec: 5, rep: 'רמי SP', status: 'ANSWER' })
    expect(b).toMatchObject({ dir: 'in', customer: '0500000102', answered: false, talkSec: 0, status: 'CANCEL' })
    expect(d).toMatchObject({ dir: 'out', customer: '0500000103', answered: false })
    expect(P.calls[6]!.bad).toBe('תאריך לא תקין')
  })
  it('מפריד נקודה-פסיק / טאב — לפי שורת הכותרת; כותרות בסדר אחר', () => {
    const t = ['יעד;סטטוס השיחה;משך שיחה;כיוון שיחה;מזהה מתקשר;תאריך ושעה;משתמש', '972500000101;ANSWER;00:01:00;Outgoing Call;0730000001;10:00:00 27-12-2026;דן'].join('\n')
    expect(parseVcMail(t).calls[0]).toMatchObject({ dir: 'out', customer: '0500000101', talkSec: 60, rep: 'דן' })
    expect(parseVcMail(t.replace(/;/g, '\t')).calls[0]!.customer).toBe('0500000101')
  })
  it('קובץ אחר = הסבר', () => expect(parseVcMail('מועד השיחה,סוג,קו\n1,2,3').error).toMatch(/רשימת שיחות למערכת הר-אל/))
  it('המזהה קבוע: אותה שיחה במייל הבא = אותו מזהה; שיחה אחרת = מזהה אחר', () => {
    const a = parseVcMail(CSV).calls, b = parseVcMail(CSV + '\r\nדן,13:00:00 27-12-2026,0730000001,,Outgoing Call,,,00:00:30,ANSWER,972500000101').calls
    expect(b.slice(0, 6).map((c) => c.id)).toEqual(a.slice(0, 6).map((c) => c.id))
    expect(new Set(a.slice(0, 6).map((c) => c.id)).size).toBe(6)
    expect(mailCallId(a[0]!)).toMatch(/^vml-\d+-out-0500000101-[0-9a-z]+$/) /* רק תווים ש-safeId לא משנה */
    expect(a.slice(0, 6).every((c) => c.id === c.id.replace(/[^\w.\-:]/g, '_'))).toBe(true)
  })
  it('גוף CDR לעיבוד הרגיל: מזהה, כיוון, זמן, משך, נענתה, נציג, מקור', () => {
    const c = parseVcMail(CSV).calls[0]!
    expect(mailToCdr(c)).toMatchObject({ ivruniqueid: c.id, direction: 'outgoing', time: c.t, actualCallDuration: 130, isAnswer: 1, status: 'ANSWER', representative_name: 'רמי SP', target: '0500000101', source: 'mail' })
    expect(mailToCdr(parseVcMail(CSV).calls[1]!)).toMatchObject({ direction: 'incoming', caller: '0500000102', isAnswer: 0, did: '0730000001' })
  })
})

describe('כפילויות ומשימות חזרה', () => {
  it('אותה שיחה ממקור אחר: עד 90 שנ׳, אותו כיוון, נציג לא סותר', () => {
    expect(sameCall({ t: 1000, dir: 'out', by: 'rami' }, { t: 1060, dir: 'out', by: 'rami' })).toBe(true)
    expect(sameCall({ t: 1000, dir: 'out', by: 'rami' }, { t: 1060, dir: 'out' })).toBe(true)
    expect(sameCall({ t: 1000, dir: 'out' }, { t: 1100, dir: 'out' })).toBe(false)
    expect(sameCall({ t: 1000, dir: 'out' }, { t: 1010, dir: 'in' })).toBe(false)
    expect(sameCall({ t: 1000, dir: 'out', by: 'rami' }, { t: 1010, dir: 'out', by: 'nissim' })).toBe(false)
  })
  it('נכנסת שלא נענתה → משימה; חזרו אליו אחריה (גם ניסיון שלא נענה) / התקשר שוב ונענה → לא', () => {
    expect(missedNeedsCallback([{ t: 10, dir: 'in', answered: false }])).toEqual({ need: true, lastMissed: 10 })
    expect(missedNeedsCallback([{ t: 10, dir: 'in', answered: false }, { t: 20, dir: 'out', answered: false }]).need).toBe(false)
    expect(missedNeedsCallback([{ t: 10, dir: 'in', answered: false }, { t: 20, dir: 'in', answered: true }]).need).toBe(false)
    expect(missedNeedsCallback([{ t: 5, dir: 'out', answered: true }, { t: 10, dir: 'in', answered: false }]).need).toBe(true)
    expect(missedNeedsCallback([{ t: 10, dir: 'in', answered: false }, { t: 20, dir: 'out' }, { t: 30, dir: 'in', answered: false }])).toEqual({ need: true, lastMissed: 30 })
    expect(missedNeedsCallback([{ t: 10, dir: 'out', answered: true }]).lastMissed).toBeNull()
  })
})

/* ── הקליטה מול המסד + סריקת המייל — מסד בזיכרון ── */
type Doc = Record<string, unknown>
const DB = { calls: new Map<string, Doc>(), tasks: new Map<string, Doc>(), vcMail: new Map<string, Doc>(), leads: new Map<string, Doc>(), clients: new Map<string, Doc>() }
const W: { path: string; op: string; data: Doc }[] = [], CDR: { body: Doc; opts: Doc }[] = []
const digits = (p: unknown) => String(p ?? '').replace(/\D/g, '').replace(/^972/, '0')
vi.mock('@/lib/db', () => ({
  sql: (strings: TemplateStringsArray, ...vals: unknown[]) => {
    const q = strings.join('?')
    if (q.includes("coll = 'calls'")) { const v = (vals[0] as string[]).map(digits); return Promise.resolve([...DB.calls.entries()].filter(([, d]) => v.includes(digits(d.customer))).map(([doc_id, data]) => ({ doc_id, data }))) }
    if (q.includes("coll = 'tasks'")) { const key = String(vals[0]).replace(':%', ''); return Promise.resolve([{ n: [...DB.tasks.values()].filter((t) => String(t.ruleKey ?? '').startsWith(key) && t.status !== 'done').length }]) }
    return Promise.resolve([])
  },
}))
vi.mock('@/lib/crm/store', () => ({ writeDoc: async (path: string, op: string, data: Doc) => { W.push({ path, op, data }); const [c, id] = path.split('/') as [keyof typeof DB, string]; DB[c]?.set(id, { ...(op === 'update' ? DB[c].get(id) : {}), ...data }); return { seq: 1 } } }))
vi.mock('@/lib/crm/auth', () => ({ crmSettings: async () => ({ users: [{ username: 'rami', label: 'רמי' }, { username: 'nissim', label: 'ניסים' }], vcMail: SET.vcMail }) }))
const byPhone = (coll: 'leads' | 'clients', p: string) => { const e = [...DB[coll].entries()].find(([, d]) => digits(d.phone) === digits(p)); return e ? { id: e[0], data: e[1] } : null }
vi.mock('@/lib/crm/voicenter', () => ({
  leadByPhone: async (p: string) => byPhone('leads', p), clientByPhone: async (p: string) => byPhone('clients', p),
  docById: async (c: keyof typeof DB, id: string) => DB[c]?.get(id) ?? null,
  handleCdr: async (body: Doc, _now: Date, opts: Doc) => { CDR.push({ body, opts }); DB.calls.set(String(body.ivruniqueid), { customer: body.direction === 'incoming' ? body.caller : body.target, dir: body.direction === 'incoming' ? 'in' : 'out', at: israelWallEpochToIso(Number(body.time)), source: 'mail' }); return { ok: true } },
}))
const SET: { vcMail: Doc } = { vcMail: {} }

describe('הקליטה: תצוגה מקדימה, כתיבה, בלי כפילויות, בלי ליד חדש', async () => {
  const { vcMailIngest, vcMailScan } = await import('@/lib/crm/voicenter-mail')
  beforeEach(() => {
    for (const m of Object.values(DB)) m.clear(); W.length = 0; CDR.length = 0
    DB.leads.set('L1', { name: 'ליד בדיה', phone: '0500000101', resp: 'rami' }); DB.leads.set('L2', { name: 'ליד נכנס', phone: '0500000102', resp: 'nissim', division: 'finance' })
    DB.leads.set('L3', { name: 'חזרנו אליו', phone: '0500000103' }); DB.clients.set('C4', { name: 'לקוח בדיה', phone: '0500000104', resp: 'hadas' })
    /* שיחה שכבר רשומה מה-CDR (30 שנ׳ הפרש) — לא נרשמת שוב */
    DB.calls.set('cdr-1', { customer: '0500000104', dir: 'in', answered: true, at: new Date(Date.UTC(2026, 11, 27, 10, 0, 0)).toISOString(), source: 'cdr' })
  })
  it('תצוגה מקדימה = ספירה בלבד, אף כתיבה', async () => {
    const r = await vcMailIngest(CSV, { dry: true })
    expect(r).toMatchObject({ ok: true, dry: true, rows: 7, bad: 1, added: 5, matched: 1, again: 0, lead: 4, client: 0, unknown: 1, tasks: 2, calledBack: 1, reps: { rami: 1, nissim: 5 } })
    expect(W).toHaveLength(0); expect(CDR).toHaveLength(0)
  })
  it('כתיבה: כל שיחה דרך העיבוד הרגיל בלי ליד חדש ובלי משימה לשיחה; משימה אחת למספר; שוב = 0', async () => {
    const r = await vcMailIngest(CSV, { dry: false, ref: 'm1' })
    expect(r).toMatchObject({ added: 5, tasks: 2, matched: 1 })
    expect(CDR.every((c) => c.opts.noNewLead === true && c.opts.noMissedTask === true && (c.opts.extra as Doc).source === 'mail')).toBe(true)
    const tasks = W.filter((w) => w.path.startsWith('tasks/')).map((w) => w.data)
    expect(tasks.map((t) => t.id).sort()).toEqual(['vcmm-0500000102-2026-12-27', 'vcmm-0500000199-2026-12-27'])
    expect(tasks.find((t) => t.id === 'vcmm-0500000102-2026-12-27')).toMatchObject({ leadId: 'L2', resp: 'nissim', priority: 'high', status: 'open', title: 'לחזור ללקוח — שיחה שלא נענתה: ליד נכנס' })
    expect(tasks.find((t) => t.id === 'vcmm-0500000199-2026-12-27')).toMatchObject({ title: 'לחזור ללקוח — שיחה שלא נענתה: מספר לא מוכר 0500000199' })
    expect(W.some((w) => w.path.startsWith('leads/'))).toBe(false)
    W.length = 0; CDR.length = 0
    const again = await vcMailIngest(CSV, { dry: false, ref: 'm2' })
    expect(again).toMatchObject({ added: 0, again: 5, matched: 1, tasks: 0, taskOpen: 2 }); expect(W).toHaveLength(0)
  })
  it('סריקת המייל: לפני אישור — תצוגה מקדימה של האחרון; אחרי — נקלט ומסומן, ריצה שנייה = 0', async () => {
    const b64 = Buffer.from('\uFEFF' + CSV).toString('base64url')
    const calls: string[] = []
    const f = (async (u: URL | string) => {
      const s = String(u); calls.push(s)
      if (s.includes('/messages?')) return new Response(JSON.stringify({ messages: [{ id: 'm2' }, { id: 'm1' }] }))
      if (s.includes('/attachments/')) return new Response(JSON.stringify({ data: b64 }))
      const id = /messages\/(m\d)/.exec(s)![1]
      return new Response(JSON.stringify({ id, threadId: 't', internalDate: '1798380000000', payload: { headers: [{ name: 'Subject', value: 'שלום, מצרף את הדוח: ' + VC_MAIL_SUBJECT }, { name: 'From', value: 'reports@voicenter.example' }], parts: [{ filename: 'calls.csv', mimeType: 'text/csv', body: { attachmentId: 'a1', size: 900 } }] } }))
    }) as typeof fetch
    const p = await vcMailScan('tok', { approved: false }, f)
    expect(p).toMatchObject({ messages: 2, preview: true }); expect(decodeURIComponent(calls[0]!.replace(/\+/g, ' '))).toContain(VC_MAIL_SUBJECT)
    expect(DB.vcMail.get('state')?.preview).toMatchObject({ dry: true, added: 5, file: 'calls.csv', from: 'reports@voicenter.example', enc: 'utf-8-bom', messageId: 'm2' })
    expect(CDR).toHaveLength(0)
    const a = await vcMailScan('tok', { approved: true }, f)
    expect(a).toMatchObject({ ingested: 2 }); expect(CDR).toHaveLength(5)
    expect((DB.vcMail.get('state')?.done as Doc[]).map((d) => d.id)).toEqual(['m1', 'm2'])
    CDR.length = 0
    expect(await vcMailScan('tok', { approved: true }, f)).toMatchObject({ ingested: 0 }); expect(CDR).toHaveLength(0)
  })
})
