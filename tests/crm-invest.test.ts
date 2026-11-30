import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { investDump, investUser } from '@/lib/crm/invest'

/** הר-אל השקעות כמערכת נפרדת (דן 29/11): החלוקה החדשה — אותו קוד שרץ במסך — וחיתוך הייצוא */
const html = readFileSync('crm/harel-crm.html', 'utf8')
const a = html.indexOf('/* ══ חלוקת הר-אל השקעות — פונקציה טהורה'), b = html.indexOf('/* ══ סוף חלוקת הר-אל השקעות ══ */')
const F = new Function(html.slice(a, b) + '; return { invSplit, invBalances, INV_SPLIT };')() as any

describe('חלוקת השקעות: 5 עסקאות, מעל 35K נטו — חצי לחברה', () => {
  const deals = [
    { id: 'd2', name: 'ב', closedAt: '2026-10-05', worth: 40000, net: 40000 },   // מעל הסף: 20,000 לחברה, 10,000 לכל אחד
    { id: 'd1', name: 'א', closedAt: '2026-09-01', worth: 30000, net: 30000 },   // עד הסף: 15,000 לכל אחד
    { id: 'd3', name: 'ג', closedAt: '2026-11-01', worth: 35000, net: 20000.01 }, // בדיוק 35,000 — לא "מעל"; נגבה חלקית
    { id: 'd4', name: 'ד', closedAt: '2026-11-10', worth: 50000, net: 0 },       // מעל הסף, עוד לא נגבה
    { id: 'd5', name: 'ה', closedAt: '2026-11-20', worth: 36000, net: 35999.99 },
    { id: 'd6', name: 'ו', closedAt: '2026-12-01', worth: 90000, net: 90000 },   // השישית — מחוץ לחלוקה
  ]
  const R = F.invSplit(deals)
  it('לפי תאריך הסגירה; 5 ראשונות משותפות, השישית לא', () => {
    expect(R.rows.map((r: any) => [r.id, r.seq, r.joint])).toEqual([['d1', 1, true], ['d2', 2, true], ['d3', 3, true], ['d4', 4, true], ['d5', 5, true], ['d6', 6, false]])
  })
  it('לשקל: חברה / דן / אביב לכל עסקה', () => {
    expect(R.rows.map((r: any) => [r.id, r.big, r.company, r.shares['דן'] ?? null, r.shares['אביב'] ?? null])).toEqual([
      ['d1', false, 0, 15000, 15000],
      ['d2', true, 20000, 10000, 10000],
      ['d3', false, 0, 10000, 10000.01],   // אגורה עודפת — לאחרון (היתרה)
      ['d4', true, 0, 0, 0],
      ['d5', true, 18000, 9000, 8999.99],
      ['d6', false, 0, null, null],
    ])
  })
  it('סיכום: רק המשותפות; החלוקה מסתכמת בדיוק לנגבה', () => {
    expect(R.tot).toEqual({ net: 126000, company: 38000, by: { 'דן': 44000, 'אביב': 44000 } })
    expect(R.tot.company + R.tot.by['דן'] + R.tot.by['אביב']).toBeCloseTo(R.tot.net, 2)
  })
  it('מגיע מול משך', () => {
    expect(F.invBalances(R, [{ partner: 'דן', amount: 50000 }, { partner: 'אביב', amount: 10000 }, { partner: 'אביב', amount: -1000 }])).toEqual([
      { p: 'דן', ent: 44000, drawn: 50000, bal: -6000 }, { p: 'אביב', ent: 44000, drawn: 9000, bal: 35000 }])
  })
  it('הגדרות מההגדרות גוברות (סף, מספר עסקאות)', () => {
    const R2 = F.invSplit(deals, { cap: 2, threshold: 25000 })
    expect(R2.rows.filter((r: any) => r.joint).map((r: any) => [r.id, r.company])).toEqual([['d1', 15000], ['d2', 20000]])
  })
})

describe('ייצוא השקעות — רק מה ששייך להשקעות', () => {
  const settings = { lock: { hash: 'h', salt: 's' }, partnersFin: ['דן', 'ניסים'], finSplit: [1], partnersRE: ['דן', 'אביב'], vatRate: 0.18,
    users: [{ username: 'aviv', resp: 'aviv', role: 'admin_re', hash: 'x', salt: 'y' }, { username: 'nissim', resp: 'nissim', role: 'partner' }, { username: 'hadas', resp: 'hadas', role: 'admin' },
      { username: 'eden', resp: 'eden', role: 'center', divs: ['finance', 'realestate'] }, { username: 'mor', resp: 'mor', role: 'center', divs: ['finance'] }] }
  const rows = [
    { coll: 'settings', doc_id: 'main', data: settings },
    { coll: 'clients', doc_id: 'c1', data: { division: 'realestate', name: 'נדל״ן' } },
    { coll: 'clients', doc_id: 'c2', data: { division: 'finance', name: 'משכנתא' } },
    { coll: 'leads', doc_id: 'l1', data: { division: 'realestate' } },
    { coll: 'intakes', doc_id: 'c1', data: {} }, { coll: 'intakes', doc_id: 'c2', data: {} },
    { coll: 'files', doc_id: 'f1', data: { clientId: 'c1' } }, { coll: 'files', doc_id: 'f2', data: { clientId: 'c2' } },
    { coll: 'waChats', doc_id: 'w1', data: { leadId: 'l1' } },
    { coll: 'reTx', doc_id: 't1', data: { net: 1 } }, { coll: 'transactions', doc_id: 't2', data: { division: 'finance' } },
    { coll: 'tasks', doc_id: 'k1', data: { resp: 'aviv' } }, { coll: 'tasks', doc_id: 'k2', data: { resp: 'dan' } }, { coll: 'tasks', doc_id: 'k3', data: { resp: 'eden', division: 'finance' } },
    { coll: 'team', doc_id: 'm1', data: { resp: 'aviv' } }, { coll: 'team', doc_id: 'm2', data: { resp: 'nissim' } },
    { coll: 'kaveretPool', doc_id: 'kp1', data: { rows: [[1, 'א', '0501111111', 1]] } },
    { coll: 'private', doc_id: 'p1', data: { division: 'realestate' } }, { coll: 'payroll', doc_id: 'x', data: { division: 'realestate' } },
  ]
  const D = investDump(rows as any, '2026-11-29T00:00:00Z')
  it('השקעות כן, פתרונות לא, פרייבט ושכר לא', () => {
    expect(Object.fromEntries(Object.entries(D.collections).map(([k, v]) => [k, Object.keys(v).sort()]))).toEqual({
      clients: ['c1'], leads: ['l1'], intakes: ['c1'], files: ['f1'], waChats: ['w1'], reTx: ['t1'], tasks: ['k1'], team: ['m1'], kaveretPool: ['kp1'] })
    expect(D.scope).toBe('invest')
  })
  it('הגדרות: בלי ניסים ובלי חלוקת פתרונות; משתמשי השקעות עם הסיסמאות', () => {
    expect(Object.keys(D.settings).sort()).toEqual(['lock', 'partnersRE', 'users', 'vatRate'])
    /* דן 30/11: מערכת פרטית — רק אביב (ודן בסיסמה שלו); עובדי מוקד לא עוברים */
    expect((D.settings.users as any[]).map((u) => u.username)).toEqual(['aviv'])
    expect((D.settings.users as any[])[0].hash).toBe('x')
  })
  it('מי עובר', () => {
    expect([investUser({ role: 'admin_re' }), investUser({ role: 'partner' }), investUser({ role: 'admin' }), investUser({ divs: ['realestate'] }), investUser({ role: 'center', divs: ['finance'] }), investUser({ role: 'center', divs: ['realestate'] })]).toEqual([true, false, false, false, false, false])
  })
})

describe('מי נכנס לאיזו מערכת (דן 30/11)', async () => {
  const { editionAllows } = await import('@/lib/crm/auth')
  const dan = { k: 'dan', r: 'owner' as const }, aviv = { k: 'aviv', r: 'admin_re' as const }, center = { k: 'eden', r: 'center' as const }, hadas = { k: 'hadas', r: 'admin' as const }
  it('מערכת השקעות: רק דן ואביב', () => {
    expect([dan, aviv, center, hadas].map((s) => editionAllows({}, s, 'invest'))).toEqual([true, true, false, false])
  })
  it('הראשית: אביב נכנס עד שהשקעות עוברת; אחרי — לא. השאר כרגיל, דן תמיד', () => {
    expect([dan, aviv, center, hadas].map((s) => editionAllows({}, s, undefined))).toEqual([true, true, true, true])
    expect([dan, aviv, center, hadas].map((s) => editionAllows({ investMoved: { at: '2026-12-01' } }, s, undefined))).toEqual([true, false, true, true])
  })
})

describe('קישור ייעודי למערכת השקעות (דן 30/11)', async () => {
  const { investRedirect } = await import('@/middleware')
  it('כל דף שאינו ה-CRM → /crm; API, חתימה וקבצים — לא', () => {
    expect(['/', '/gate', '/settings', '/nissim'].map((p) => investRedirect(p, 'invest'))).toEqual([true, true, true, true])
    expect(['/crm', '/api/health', '/api/crm/login', '/s/abc', '/crm-shim.js', '/crm-icon-192.png', '/privacy'].map((p) => investRedirect(p, 'invest'))).toEqual([false, false, false, false, false, false, false])
    expect(investRedirect('/', undefined)).toBe(false)
  })
})

describe('אביב משנה סיסמה בעצמו (דן 30/11)', async () => {
  const { changeOwnPassword, pwHash } = await import('@/lib/crm/auth')
  const salt = 'aa'.repeat(16), S = { users: [{ username: 'AVIV011', resp: 'aviv', role: 'admin_re', salt, iter: 1000, hash: pwHash('old-pass', salt, 1000) }, { username: 'x', resp: 'x', role: 'center' }] }
  const aviv = { k: 'aviv', r: 'admin_re' as const }
  it('נוכחית שגויה / קצרה / זהה — לא; נכונה — גיבוב חדש עם מלח חדש, השאר לא משתנה', () => {
    expect(changeOwnPassword(S as any, aviv, 'wrong', 'new-pass-1', 'bb'.repeat(16))).toEqual({ ok: false, error: 'הסיסמה הנוכחית לא נכונה' })
    expect(changeOwnPassword(S as any, aviv, 'old-pass', '123', 'bb'.repeat(16))).toMatchObject({ ok: false })
    expect(changeOwnPassword(S as any, aviv, 'old-pass', 'old-pass', 'bb'.repeat(16))).toMatchObject({ ok: false })
    const r = changeOwnPassword(S as any, aviv, 'old-pass', 'new-pass-1', 'bb'.repeat(16)) as any
    expect(r.ok).toBe(true); expect(r.users[0].hash).toBe(pwHash('new-pass-1', 'bb'.repeat(16), 210000)); expect(r.users[1]).toEqual(S.users[1])
    expect(changeOwnPassword(S as any, { k: 'dan', r: 'owner' }, 'a', 'b', 'c')).toMatchObject({ ok: false })
  })
})
