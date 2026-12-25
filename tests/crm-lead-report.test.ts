import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

/** דוח לידים ועסקאות (דן 5/12) — אותו קוד שרץ במסך. נתונים סינתטיים. */
const html = readFileSync('crm/harel-crm.html', 'utf8')
const a = html.indexOf('/* ══ דוח לידים ועסקאות — פונקציות טהורות'), b = html.indexOf('/* ══ סוף דוח לידים ועסקאות — פונקציות טהורות ══ */')
const F = new Function(html.slice(a, b) + '; return { ldrRange, ldrShift, ldrBuild, ldrPct };')() as any

describe('תקופות', () => {
  it('יום · שבוע (ראשון–שבת) · חודש', () => {
    expect(F.ldrRange('day', '2026-12-09')).toEqual({ from: '2026-12-09', to: '2026-12-09' })
    expect(F.ldrRange('week', '2026-12-09')).toEqual({ from: '2026-12-06', to: '2026-12-12' }) /* 9/12/2026 = רביעי */
    expect(F.ldrRange('month', '2026-02-14')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
  })
  it('קדימה / אחורה', () => {
    expect(F.ldrShift('day', '2026-12-01', -1)).toBe('2026-11-30')
    expect(F.ldrShift('week', '2026-12-09', 1)).toBe('2026-12-16')
    expect(F.ldrShift('month', '2026-12-31', -1)).toBe('2026-11-01')
    expect(F.ldrShift('month', '2026-12-05', 1)).toBe('2027-01-01')
  })
})

const lead = (id: string, day: string, platform: string, lv: number, credit = false) => ({ id, day, platform, lv, credit })
const cl = (id: string, signDay: string | null, fee: number, collected: number, stage: string, status = 'open', sup = 'אבינועם', shelf = false) =>
  ({ id, signDay, fee, collected, open: ['lost', 'cancelled'].includes(status) ? 0 : Math.max(0, fee - collected), stage, status, sup, shelf })

describe('הדוח', () => {
  const P = {
    from: '2026-12-06', to: '2026-12-12', mFrom: '2026-12-01', upto: '2026-12-09',
    leads: [lead('l1', '2026-12-06', 'פייסבוק', 3), lead('l2', '2026-12-07', 'פייסבוק', 1), lead('l3', '2026-12-07', 'פייסבוק', 0, true), lead('l4', '2026-12-08', 'גוגל', 0), lead('old', '2026-11-30', 'גוגל', 3)],
    clients: [
      cl('c1', '2026-12-02', 10000, 10000, 'completed', 'won'),          /* החודש, בוצע ושולם */
      cl('c2', '2026-12-07', 8000, 2000, 'execution', 'open', 'אבינועם', true), /* השבוע, היה במדף ובוצע, נגבה חלק */
      cl('c3', '2026-12-08', 6000, 0, 'approved_in_principle', 'open', 'אפטר יו'), /* השבוע, מאושר */
      cl('c4', '2026-11-20', 5000, 0, 'submitted', 'hold'),                /* חודש קודם — במדף עכשיו */
      cl('c7', '2026-10-10', 7000, 0, 'submitted', 'open', 'אבינועם', true), /* היה במדף, חזר לטיפול */
      cl('c5', '2026-12-03', 9000, 0, 'submitted', 'cancelled'),           /* בוטל — לא נספר */
      cl('c6', '2026-10-01', 4000, 4000, 'completed', 'won'),              /* נסגר ושולם — לא במדף */
      cl('p1', null, 0, 0, 'prospect'),                                    /* לא חתם */
    ],
  }
  const X = F.ldrBuild(P)
  it('לידים לפי פלטפורמה בתקופה, פסולים, יחס המרה', () => {
    expect(X.plat.map((r: any) => [r.k, r.in, r.credit, r.closedIds.length])).toEqual([['פייסבוק', 3, 1, 1], ['גוגל', 1, 0, 0]])
    expect(X.conv).toMatchObject({ in: 4, credit: 1, valid: 3, handled: 2, closed: 1, rateValid: 33.3, rateHandled: 50 })
  })
  it('נחתמו בתקופה ומתחילת החודש (בלי מבוטלים), שווי ונגבה', () => {
    expect(X.signedP).toMatchObject({ n: 2, fee: 14000, ids: ['c2', 'c3'] })
    expect(X.signedM).toMatchObject({ n: 3, fee: 24000, collected: 12000, open: 12000 })
  })
  it('לפי משווק: בוצעו, שולמו במלואן, נגבה מהשווי', () => {
    const av = X.bySup.find((r: any) => r.k === 'אבינועם'), au = X.bySup.find((r: any) => r.k === 'אפטר יו')
    expect(av).toMatchObject({ n: 2, fee: 18000, collected: 12000, cashRate: 66.7 }); expect(av.exec.n).toBe(2); expect(av.paid.ids).toEqual(['c1'])
    expect(au).toMatchObject({ n: 1, fee: 6000, cashRate: 0 }); expect(au.exec.n).toBe(0)
  })
  it('המדף (דן 8/12 — מה שבהשעיה): בוצעו בפועל · עדיין במדף + הכסף בפוטנציאל · חזרו לטיפול; מאושרות — מהפעילות', () => {
    expect(X.shelf.ids.sort()).toEqual(['c2', 'c4', 'c7'])
    expect(X.shelf.exec).toMatchObject({ n: 1, ids: ['c2'], open: 6000 })
    expect(X.shelf.still).toMatchObject({ n: 1, ids: ['c4'], fee: 5000, open: 5000 })
    expect(X.shelf.back).toMatchObject({ n: 1, ids: ['c7'], fee: 7000 })
    expect(X.shelf.execPct).toBe(33.3)
    expect(X.approved).toMatchObject({ n: 1, fee: 6000, ids: ['c3'] })
  })
  it('אין נתונים — הכל אפס, בלי חלוקה באפס', () => {
    const E = F.ldrBuild({ ...P, leads: [], clients: [] })
    expect(E.conv.rateValid).toBeNull(); expect(E.shelf.execPct).toBeNull(); expect(E.bySup).toEqual([])
  })
})

/** דן 25/12: "כמה כל ספק שווה לי" — לפי מחזור כניסה, כל ליד פעם אחת, כל עסקה פעם אחת. נתונים סינתטיים. */
const G = new Function(html.slice(a, b) + '; return { ldrSupValue, ldrRange };')() as any
describe('כמה כל ספק שווה', () => {
  const L = (id: string, day: string, sup: string, product = '', credit = false) => ({ id, day, sup, product, credit })
  const C = (id: string, originLeadId: string | null, fee: number, collected: number, o: any = {}) =>
    ({ id, originLeadId, fee, collected, open: fee - collected, signDay: '2026-12-10', status: 'open', stage: 'execution', product: 'נכסים', ...o })
  const P = {
    from: '2026-12-01', to: '2026-12-31',
    leads: [L('a1', '2026-12-02', 'ספק א', 'נכסים'), L('a2', '2026-12-03', 'ספק א'), L('a3', '2026-12-04', 'ספק א', '', true), L('b1', '2026-12-05', 'ספק ב', 'פרטית'), L('b2', '2026-12-06', 'ספק ב'), L('old', '2026-11-20', 'ספק א')],
    clients: [C('c1', 'a1', 10000, 4000), C('c2', 'b1', 3000, 3000, { product: 'פרטית', signDay: '2027-01-05' }), C('c3', 'a2', 5000, 0, { status: 'cancelled' }), C('c4', 'old', 9000, 9000), C('c5', 'b2', 1000, 0, { stage: 'prospect', signDay: null }), C('c6', 'a1', 777, 777)],
  }
  const R = G.ldrSupValue(P)
  it('לידים, עסקאות, שווי ונגבה לכל ספק', () => {
    const A = R.rows.find((r: any) => r.k === 'ספק א'), B = R.rows.find((r: any) => r.k === 'ספק ב')
    expect([A.leads, A.credit, A.valid, A.deals, A.fee, A.collected]).toEqual([3, 1, 2, 1, 10000, 4000]) /* c6 — עסקה שנייה מאותו ליד לא נספרת פעמיים; c3 בוטל; old מחוץ לתקופה */
    expect(A.conv).toBe(50); expect(A.cashRate).toBe(40)
    expect([B.leads, B.deals, B.fee, B.collected, B.conv]).toEqual([2, 1, 3000, 3000, 50]) /* נחתם אחרי התקופה — נספר לליד שנכנס בתקופה; "פתיחת כרטיס" — לא עסקה */
    expect(B.prod.find((p: any) => p.k === 'פרטית')).toMatchObject({ leads: 1, deals: 1, collected: 3000 })
  })
  it('בדיקה: סכום הספקים = הסה״כ, כל ליד פעם אחת', () => {
    expect(R.tot.leads).toBe(5); expect(R.tot.deals).toBe(2); expect(R.tot.collected).toBe(7000)
    expect(R.check.ok).toBe(true)
  })
  it('כל התקופה = מההתחלה עד היום', () => {
    expect(G.ldrRange('all', '2026-12-25')).toEqual({ from: '2000-01-01', to: '2026-12-25' })
  })
})
