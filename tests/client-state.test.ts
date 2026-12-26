import { describe, it, expect } from 'vitest'
import { closeSignals, contradiction, rejectedQuick, rejectedPeople, leadTypeOf, statusScan } from '@/lib/rules/client-state'

describe('כרטיס לקוח — סתירות בין השדות (ספירה בלבד)', () => {
  it('תיק פתוח רגיל — אין סתירה', () => {
    expect(contradiction({ status: 'open', approval: 'pending', stage: 'submitted' })).toBeNull()
  })
  it('הסתיים בכל השדות — אין סתירה', () => {
    expect(contradiction({ status: 'won', approval: 'finished', stage: 'completed', collectKey: 'completed', proc: { step: 'done' } }, 'הושלם')).toBeNull()
  })
  it('נסגר בהצלחה אבל "לא אושר" — סתירה', () => {
    expect(contradiction({ status: 'won', approval: 'rejected' })).toBe('done+rejected')
  })
  it('סטטוס פתוח, אבל השלב "הושלמה העסקה" — פתוח אבל הסתיים', () => {
    expect(contradiction({ status: 'open', stage: 'completed' })).toBe('open_but_done')
  })
  it('סטטוס תיק בלוח הצוות "הושלם" כשהתיק פתוח', () => {
    expect(contradiction({ status: 'open' }, 'הושלם')).toBe('open_but_done')
  })
  it('אבוד + בוטל — אותו סוג (בוטל), לא סתירה', () => {
    expect(contradiction({ status: 'lost', approval: 'cancelled' })).toBeNull()
    expect(closeSignals({ status: 'lost', approval: 'cancelled' }).cancelled).toEqual(['status', 'approval'])
  })
})

describe('נדחו בהלוואה מהירה / רכב — שורה אחת לאדם (דן: "גם רכב")', () => {
  const clients = [
    { id: 'c1', phone: '050-1111111', proc: { type: 'private' }, approval: 'rejected' },
    { id: 'c2', phone: '0502222222', product: 'private_loan', approval: 'rejected' },
    { id: 'c3', phone: '0503333333', proc: { type: 'private' }, approval: 'approved' },
    { id: 'c4', phone: '0504444444', ctype: 'רכב', approval: 'rejected' },
    { id: 'c5', phone: '0505555555', proc: { type: 'private' }, approval: 'rejected', deletedAt: 'x' },
    { id: 'c6', phone: '0508888888', product: 'new_mortgage', approval: 'rejected' },
  ]
  const leads = [
    /* "נבדק — לא זכאי" נשמר כ-stage ineligible + sub fin_checked_inelig */
    { id: 'l1', phone: '+972-50-1111111', stage: 'ineligible', sub: 'fin_checked_inelig', ctype: 'פרטית' },
    { id: 'l2', phone: '0506666666', stage: 'ineligible', sub: 'fin_checked_inelig', ctype: 'פרטית' },
    { id: 'l3', phone: '0507777777', stage: 'ineligible', sub: 'fin_checked_inelig', ctype: 'נכסים' },
    { id: 'l4', phone: '0509999999', stage: 'ineligible', sub: 'fin_checked_inelig', source: 'api', campaign: 'קמפיין רכב' },
    { id: 'l5', phone: '0504444444', stage: 'ineligible', sub: 'fin_checked_inelig', ctype: 'רכב' },
    { id: 'l6', phone: '0501231231', stage: 'ineligible', ctype: 'פרטית' },
  ]
  it('לקוחות private / car שנדחו + לידים פרטית / רכב ב"נבדק — לא זכאי" (לפי sub), אותו טלפון = אדם אחד', () => {
    expect(rejectedQuick(clients, leads)).toEqual({ people: 5, private: 3, car: 2, fromClients: 3, fromLeads: 4 })
  })
  it('בכל שורה: ממה נדחה, והתיקים / הלידים שלו', () => {
    const P = rejectedPeople(clients, leads), a = P.find((p) => p.key === '0501111111')!, car = P.find((p) => p.key === '0504444444')!
    expect([...a.kinds]).toEqual(['private']); expect(a.clientIds).toEqual(['c1']); expect(a.leadIds).toEqual(['l1'])
    expect([...car.kinds]).toEqual(['car']); expect(car.clientIds).toEqual(['c4']); expect(car.leadIds).toEqual(['l5'])
  })
  it('"לא זכאי" רגיל (בלי sub) — לא נכנס', () => {
    expect(rejectedPeople(clients, leads).some((p) => p.leadIds.includes('l6'))).toBe(false)
  })
  it('סוג הליד כמו במסך: ctype → טבלה של אבינועם = נכסים (ידנית — לפי הקמפיין) → קמפיין', () => {
    expect(leadTypeOf({ source: 'sheet', marketer: 'אבינועם', campaign: 'רכב' })).toBe('נכסים')
    expect(leadTypeOf({ source: 'sheet', sheet: 'ידנית', campaign: 'רכב' }, [{ label: 'ידנית', manual: true }])).toBe('רכב')
    expect(leadTypeOf({ source: 'api', platform: 'פייסבוק רכב' })).toBe('רכב')
  })
  it('סיכום: סתירות לפי סוג + פניות פתוחות', () => {
    const r = statusScan([{ id: 'a', status: 'won', approval: 'rejected' }, { id: 'b', status: 'open' }], new Map([['b', { status: 'הושלם' }]]),
      [{ status: 'open' }, { status: 'closed' }, { status: 'waiting', deletedAt: 'x' }], [])
    expect(r.contradictory).toBe(2); expect(r.byKind).toEqual({ 'done+rejected': 1, open_but_done: 1 }); expect(r.tickets).toEqual({ all: 2, open: 1 })
  })
})
