import { describe, expect, it } from 'vitest'
import { leadAmount, leadSupOf, pickLeads, repKey } from '@/lib/rules/lead-pick'

/* דן 17/12: "תעביר כעת לרמי 100 לידים — אלה שרוצים עד 100,000, מתחילת החודש, מהחדש לישן" */
describe('בחירת לידים לרמי', () => {
  const st = { users: [{ username: 'r.levi', label: 'רמי לוי', role: 'center' }] }
  it('הנציג לפי השם', () => { expect(repKey(st)).toBe('r.levi'); expect(repKey({ users: [{ username: 'rami' }] })).toBe('rami'); expect(repKey({ users: [] })).toBeNull() })
  it('ספק: API = אפטר יו (חבילה חודשית), טבלה לפי ההגדרה, טקסט', () => {
    expect(leadSupOf({ source: 'api' }, {})).toBe('אפטר יו')
    expect(leadSupOf({ source: 'sheet', sheet: 'כנגד נכס' }, { leadSheets: [{ label: 'כנגד נכס' }] })).toBe('אבינועם')
    expect(leadSupOf({ source: 'manual', campaign: 'After You דצמבר' }, {})).toBe('אפטר יו')
  })
  it('סכום: "הכר את הלקוח" קודם', () => { expect(leadAmount({ amount: 500 }, { request: { amount: '80,000' } })).toBe(80000); expect(leadAmount({}, null)).toBeNull() })
  it('עד 100K, ידוע, פתוח, מתחילת החודש, מהחדש לישן, עד N, לא מי שכבר אצלו', () => {
    const L = (id: string, at: string, extra = {}) => ({ id, source: 'api', stage: 'new', createdAt: at, ...extra })
    const leads = [L('a', '2026-12-02'), L('b', '2026-12-10'), L('c', '2026-12-05'), L('old', '2026-11-30'), L('big', '2026-12-11'), L('none', '2026-12-12'), L('won', '2026-12-13', { stage: 'won' }), L('mine', '2026-12-14', { resp: 'r.levi' }), L('del', '2026-12-15', { deletedAt: 'x' })]
    const ik = new Map(Object.entries({ a: { request: { amount: 50000 } }, b: { request: { amount: 100000 } }, c: { request: { amount: 90000 } }, old: { request: { amount: 10 } }, big: { request: { amount: 150000 } }, won: { request: { amount: 5 } }, mine: { request: { amount: 5 } }, del: { request: { amount: 5 } } }))
    expect(pickLeads(leads, ik, {}, { sup: 'אפטר יו', max: 100000, since: '2026-12-01', limit: 2, to: 'r.levi' }).map((l) => l.id)).toEqual(['b', 'c'])
  })
})
