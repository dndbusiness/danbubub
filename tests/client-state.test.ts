import { describe, it, expect } from 'vitest'
import { closeSignals, contradiction, rejectedQuick, statusScan } from '@/lib/rules/client-state'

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

describe('נדחו בהלוואה מהירה — שורה אחת לאדם', () => {
  const clients = [
    { id: 'c1', phone: '050-1111111', proc: { type: 'private' }, approval: 'rejected' },
    { id: 'c2', phone: '0502222222', product: 'private_loan', approval: 'rejected' },
    { id: 'c3', phone: '0503333333', proc: { type: 'private' }, approval: 'approved' },
    { id: 'c4', phone: '0504444444', proc: { type: 'car' }, approval: 'rejected' },
    { id: 'c5', phone: '0505555555', proc: { type: 'private' }, approval: 'rejected', deletedAt: 'x' },
  ]
  const leads = [
    { id: 'l1', phone: '+972-50-1111111', stage: 'fin_checked_inelig', ctype: 'פרטית' },
    { id: 'l2', phone: '0506666666', stage: 'fin_checked_inelig', ctype: 'פרטית' },
    { id: 'l3', phone: '0507777777', stage: 'fin_checked_inelig', ctype: 'נכסים' },
  ]
  it('פרטית: לקוחות שנדחו + לידים פרטית ב-fin_checked_inelig, אותו טלפון = אדם אחד, מחוקים לא', () => {
    expect(rejectedQuick(clients, leads)).toEqual({ fromClients: 2, fromLeads: 2, people: 3 })
  })
  it('רכב בנפרד (שאלה ב׳)', () => {
    expect(rejectedQuick(clients, leads, 'car')).toEqual({ fromClients: 1, fromLeads: 0, people: 1 })
  })
  it('סיכום: סתירות לפי סוג + פניות פתוחות', () => {
    const r = statusScan([{ id: 'a', status: 'won', approval: 'rejected' }, { id: 'b', status: 'open' }], new Map([['b', { status: 'הושלם' }]]),
      [{ status: 'open' }, { status: 'closed' }, { status: 'waiting', deletedAt: 'x' }], [])
    expect(r.contradictory).toBe(2); expect(r.byKind).toEqual({ 'done+rejected': 1, open_but_done: 1 }); expect(r.tickets).toEqual({ all: 2, open: 1 })
  })
})
