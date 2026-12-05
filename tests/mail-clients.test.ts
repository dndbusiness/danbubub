import { describe, expect, it, vi, beforeEach } from 'vitest'
import { addMail, buildIndex, mailAddr, mailLogText, matchMail, partyOf } from '@/lib/rules/mail-clients'

/** מיילים → כרטיס הלקוח (דן 5/12). נתונים סינתטיים. */
const clients = [{ id: 'c1', name: 'משה כהן', email: 'Moshe@Example.com' }, { id: 'c2', name: 'רונית לוי', spouseEmail: 'avi.levi@example.org', mailAlias: 'ronit.work@corp.co.il; r@x.io' },
  { id: 'c3', name: 'דוד', email: '' }, { id: 'c4', name: 'יוסי אברהם' }, { id: 'c5', name: 'יוסי אברהם' }]
const leads = [{ id: 'l1', name: 'ליד', email: 'moshe@example.com' }, { id: 'l2', name: 'ליד בלבד', email: 'lead.only@example.com' }]
const ix = buildIndex(clients, leads), OWN = ['dan@harel.example']

describe('אינדקס', () => {
  it('כתובות: לקוח גובר על ליד; בן/בת זוג וכינויים', () => {
    expect(ix.byEmail.get('moshe@example.com')).toMatchObject({ kind: 'client', id: 'c1' })
    expect(ix.byEmail.get('avi.levi@example.org')?.id).toBe('c2'); expect(ix.byEmail.get('r@x.io')?.id).toBe('c2')
    expect(ix.byEmail.get('lead.only@example.com')).toMatchObject({ kind: 'lead', id: 'l2' })
  })
  it('שמות לזיהוי בנושא: שתי מילים לפחות, ולא שם שמופיע פעמיים', () => expect(ix.names.map((n) => n.id).sort()).toEqual(['c1', 'c2']))
  it('כתובת מתוך "שם <כתובת>"', () => expect(mailAddr('Moshe Cohen <Moshe@Example.com>')).toBe('moshe@example.com'))
})

describe('למי המייל שייך', () => {
  it('נכנס מהלקוח', () => expect(matchMail({ from: 'Moshe <moshe@example.com>', to: OWN, cc: [], subject: 'תלושים' }, OWN, ix)).toMatchObject({ id: 'c1', dir: 'in', via: 'email' }))
  it('יוצא ללקוח (לפי הנמען)', () => expect(matchMail({ from: 'Dan <dan@harel.example>', to: ['ronit.work@corp.co.il'], cc: [], subject: 'רשימת מסמכים' }, OWN, ix)).toMatchObject({ id: 'c2', dir: 'out' }))
  it('עדכון מגוף: השם המלא בנושא', () => expect(matchMail({ from: 'credit@bank.example', to: OWN, cc: [], subject: 'אישור עקרוני - משה כהן - תיק 4471' }, OWN, ix)).toMatchObject({ id: 'c1', via: 'name', dir: 'in', other: 'credit@bank.example' }))
  it('שם בתוך מילה אחרת — לא; שם כפול — לא; בלי כלום — null', () => {
    expect(matchMail({ from: 'x@y.co', to: OWN, cc: [], subject: 'משה כהנים' }, OWN, ix)).toBeNull()
    expect(matchMail({ from: 'x@y.co', to: OWN, cc: [], subject: 'יוסי אברהם' }, OWN, ix)).toBeNull()
    expect(matchMail({ from: 'news@shop.co', to: OWN, cc: [], subject: 'מבצע' }, OWN, ix)).toBeNull()
  })
  it('מי השולח: הלקוח / גוף לפי דומיין / אחר', () => {
    expect(partyOf('moshe@example.com', true, ['bank.example'])).toBe('client')
    expect(partyOf('credit@mortgage.bank.example', false, ['bank.example'])).toBe('lender')
    expect(partyOf('lawyer@law.co', false, ['bank.example'])).toBe('other')
  })
})

describe('בכרטיס', () => {
  const R = { id: 'm1', threadId: 't', at: '2026-12-05T10:00:00Z', dir: 'in' as const, from: 'credit@bank.example', to: 'dan@harel.example', subject: 'אישור עקרוני', snippet: '', via: 'name' as const, party: 'lender', account: 'a', url: 'u', summary: 'הבנק אישר עקרונית 900 אלף', update: 'אושר עקרונית', actions: ['לשלוח שמאי'], files: ['אישור.pdf'] }
  it('שורת היומן', () => expect(mailLogText(R)).toBe('🏦 עדכון מהגוף במייל (credit@bank.example): אישור עקרוני\n🤖 הבנק אישר עקרונית 900 אלף\nמה זה אומר על התיק: אושר עקרונית\nלעשות: לשלוח שמאי\n📎 אישור.pdf — נשמרו בתיקייה (מהמייל)'))
  it('רשימה: החדש קודם, בלי כפילויות', () => {
    const l = addMail(addMail([], { ...R, id: 'a', at: '2026-12-01T00:00:00Z' }), { ...R, id: 'b' })
    expect(addMail(l, { ...R, id: 'a', at: '2026-12-01T00:00:00Z', subject: 'עודכן' }).map((x) => x.id + x.subject)).toEqual(['bאישור עקרוני', 'aעודכן'])
  })
})

/* ── הג'וב: Gmail, דרייב, Claude והמסד מדומים ── */
const W: { path: string; data: Record<string, unknown> }[] = []
let DB: Record<string, { doc_id: string; data: Record<string, unknown> }[]> = {}
vi.mock('@/lib/db', () => ({ sql: (strings: TemplateStringsArray, ...v: unknown[]) => Promise.resolve(DB[String(v[0])] ?? []) }))
vi.mock('@/lib/crm/store', () => ({ writeDoc: async (path: string, _op: string, data: Record<string, unknown>) => { W.push({ path, data }); return { seq: 1 } } }))
vi.mock('@/lib/google/store', () => ({ googleIntegrations: async () => [], googleAccessTokenFor: async () => 't', hasScope: () => true }))
vi.mock('@/lib/ai/budget', () => ({ reserve: async () => ({ ok: true, r: {} }), settle: async () => null, costIls: () => 0 }))
vi.mock('@/lib/intake/llm', () => ({ llmAvailable: () => true, markKeyRejected: () => {} }))

describe('הג\'וב: מיילים של היומיים האחרונים → הכרטיסים', () => {
  const b64 = (s: string) => Buffer.from(s).toString('base64url')
  const MSG: Record<string, unknown> = {
    m1: { id: 'm1', threadId: 't1', internalDate: String(Date.parse('2026-12-05T08:00:00Z')), snippet: 'מצורפים התלושים', payload: { headers: [{ name: 'From', value: 'Moshe <moshe@example.com>' }, { name: 'To', value: 'dan@harel.example' }, { name: 'Subject', value: 'תלושים' }],
      mimeType: 'multipart/mixed', parts: [{ mimeType: 'text/plain', body: { data: b64('היי, מצורפים התלושים') } }, { mimeType: 'application/pdf', filename: 'תלוש 11.pdf', body: { attachmentId: 'A1', size: 1000 } }] } },
    m2: { id: 'm2', threadId: 't2', internalDate: String(Date.parse('2026-12-05T09:00:00Z')), snippet: 'אישור', payload: { headers: [{ name: 'From', value: 'credit@bank.example' }, { name: 'To', value: 'dan@harel.example' }, { name: 'Subject', value: 'אישור עקרוני משה כהן' }], mimeType: 'text/plain', body: { data: b64('אושר') } } },
    m3: { id: 'm3', threadId: 't3', internalDate: String(Date.parse('2026-12-05T09:30:00Z')), snippet: 'מבצע', payload: { headers: [{ name: 'From', value: 'news@shop.co' }, { name: 'To', value: 'dan@harel.example' }, { name: 'Subject', value: 'מבצע' }], mimeType: 'text/plain', body: { data: b64('x') } } },
  }
  let up: string[]
  const fx = (async (url: string) => { const u = String(url)
    if (u.includes('/messages?')) return new Response(JSON.stringify({ messages: [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }] }))
    if (u.includes('/attachments/')) return new Response(JSON.stringify({ data: b64('%PDF') }))
    const mm = u.match(/\/messages\/(m\d)\?/); if (mm) return new Response(JSON.stringify(MSG[mm[1]!]))
    if (u.includes('/upload/')) { up.push(u); return new Response(JSON.stringify({ id: 'F1', webViewLink: 'w' })) }
    if (u.includes('/drive/v3/files')) return new Response(JSON.stringify(u.includes('fields=id,name') || u.includes('q=') ? { files: [{ id: 'SUB' }] } : { id: 'SUB' }))
    return new Response('{}', { status: 404 }) }) as unknown as typeof fetch
  const claude = { beta: { messages: { parse: vi.fn(async () => ({ model: 'claude-haiku-5-5', usage: {}, parsed_output: { summary: 'הלקוח שלח תלושים', update: 'התקבלו תלושים', actions: ['לסמן ברשימה'] } })) } } }
  beforeEach(() => { W.length = 0; up = []; claude.beta.messages.parse.mockClear()
    DB = { clients: [{ doc_id: 'c1', data: { name: 'משה כהן', email: 'moshe@example.com', driveFolder: 'FOLDER_1234567890abcdefghij', log: [] } }], leads: [], lenders: [{ doc_id: 'b1', data: { name: 'בנק', email: 'credit@bank.example' } }], contacts: [] } })

  it('מהלקוח + עדכון מהגוף נכנסים לכרטיס עם סיכום; קובץ → תיקייה "מהמייל"; פרסומת — לא', async () => {
    const { mailClientsRun } = await import('@/lib/crm/mail-clients')
    const r = await mailClientsRun(new Date('2026-12-05T10:00:00Z'), { client: claude as never, fetchImpl: fx, tokens: [{ account: 'dan@harel.example', token: 't' }] })
    expect(r).toMatchObject({ accounts: 1, scanned: 3, matched: 2, added: 2, summarized: 2, files: 1 })
    const last = W.filter((w) => w.path === 'clients/c1').at(-1)!.data as { mails: { id: string; party: string; files?: string[]; summary: string }[]; log: { text: string; ref: string }[] }
    expect(last.mails.map((m) => m.id + ':' + m.party)).toEqual(['m2:lender', 'm1:client'])
    expect(last.mails[1]!.files).toEqual(['תלוש 11.pdf']); expect(last.mails[0]!.summary).toBe('הלקוח שלח תלושים')
    expect(last.log.map((x) => x.ref)).toEqual(['mail:m2', 'mail:m1']); expect(last.log[0]!.text).toMatch(/^🏦 עדכון מהגוף במייל \(credit@bank\.example\): אישור עקרוני משה כהן/)
    expect(up).toHaveLength(1)
  })
  it('ריצה שנייה — מה שכבר בכרטיס לא נכנס שוב', async () => {
    const { mailClientsRun } = await import('@/lib/crm/mail-clients')
    await mailClientsRun(new Date('2026-12-05T10:00:00Z'), { client: claude as never, fetchImpl: fx, tokens: [{ account: 'dan@harel.example', token: 't' }] })
    DB.clients = [{ doc_id: 'c1', data: W.filter((w) => w.path === 'clients/c1').at(-1)!.data }]; W.length = 0; claude.beta.messages.parse.mockClear()
    const r = await mailClientsRun(new Date('2026-12-05T10:15:00Z'), { client: claude as never, fetchImpl: fx, tokens: [{ account: 'dan@harel.example', token: 't' }] })
    expect(r).toMatchObject({ added: 0, summarized: 0 }); expect(W).toHaveLength(0); expect(claude.beta.messages.parse).not.toHaveBeenCalled()
  })
})
