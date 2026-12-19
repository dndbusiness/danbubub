import { describe, expect, it } from 'vitest'
import { afterApproval, clientMoney, crmWeekly, dayOf } from '@/lib/rules/crm-weekly'

/* נתונים סינתטיים בלבד */
const clients = [
  { id: 'c1', name: 'לקוח א', fee: 20000, caseNo: 1, status: 'open', stage: 'appraisal', signDate: '2026-12-01', updatedAt: '2026-12-16T10:00:00Z' },
  { id: 'c2', name: 'לקוח ב', fee: 10000, status: 'open', stage: 'documents', signDate: '2026-12-15', leadId: 'l1', updatedAt: '2026-12-15T10:00:00Z' },
  { id: 'c3', name: 'לקוח ג', fee: 5000, status: 'hold', updatedAt: '2026-12-10' },
  { id: 'c4', name: 'לקוח ד', fee: 8000, status: 'lost', updatedAt: '2026-12-16T09:00:00Z' },
  { id: 'c5', name: 'לקוח ה', fee: 9000, status: 'open', division: 'realestate', updatedAt: '2026-12-16' },
  { id: 'c6', name: 'לקוח ו', fee: 7000, status: 'open', stage: 'documents', updatedAt: '2026-10-01' },
  { id: 'c7', name: 'נמחק', fee: 99999, status: 'open', deletedAt: '2026-12-01' },
]
const transactions = [
  { id: 't1', clientId: 'c1', caseNo: 1, nature: 'income', net: 6000, date: '2026-12-15' },
  { id: 't2', clientId: 'c1', caseNo: 1, nature: 'expense', net: -500, date: '2026-12-16' },
  { id: 't3', clientId: 'c2', nature: 'income', net: 2000, date: '2026-12-02' },
  { id: 't4', nature: 'income', net: 1000, date: '2026-11-10' },
  { id: 't5', nature: 'income', net: 4000, date: '2026-11-25' },
  { id: 't6', clientId: 'c2', caseNo: 2, nature: 'income', net: 300, date: '2026-12-14T22:30:00Z' },
  { id: 't7', clientId: 'c5', nature: 'income', net: 3000, date: '2026-12-15', division: 'realestate' },
]
const leads = [
  { id: 'l1', channel: 'פייסבוק', createdAt: '2026-12-14T08:00:00Z' },
  { id: 'l2', channel: 'פייסבוק', createdAt: '2026-12-16T08:00:00Z' },
  { id: 'l3', channel: 'גוגל', createdAt: '2026-12-17T08:00:00Z' },
  { id: 'l4', channel: 'גוגל', createdAt: '2026-12-17T08:00:00Z', dupOf: 'l3' },
  { id: 'l5', channel: 'גוגל', createdAt: '2026-12-01T08:00:00Z' },
]
const base = { start: '2026-12-13', end: '2026-12-19', asOf: '2026-12-18', clients, transactions, leads }

describe('crmWeekly — הדוח השבועי מה-CRM', () => {
  it('dayOf: תאריך כמו שהוא, חותמת זמן — היום בישראל', () => {
    expect(dayOf('2026-12-14')).toBe('2026-12-14')
    expect(dayOf('2026-12-14T22:30:00Z')).toBe('2026-12-15')
    expect(dayOf('')).toBe('')
  })

  it('clientMoney זהה לדף: עסקה נוכחית, במדף, אבוד', () => {
    expect(clientMoney(clients[0]!, transactions)).toMatchObject({ collected: 6000, open: 14000, direct: -500 })
    expect(clientMoney(clients[2]!, transactions)).toMatchObject({ open: 0, shelf: 5000 })
    expect(clientMoney(clients[3]!, transactions).open).toBe(0)
    expect(clientMoney({ id: 'x', fee: 1000, status: 'won', settledAt: '2026-12-01' }, []).open).toBe(0)
  })

  it('afterApproval: שלב, אישור או הגשה שאושרה', () => {
    expect(afterApproval({ stage: 'appraisal' })).toBe(true)
    expect(afterApproval({ approval: 'approved' })).toBe(true)
    expect(afterApproval({ submissions: [{ status: 'executed' }] })).toBe(true)
    expect(afterApproval({ stage: 'documents' })).toBe(false)
  })

  it('כספים (ניסים): נדל״ן ומחוקים בחוץ', () => {
    const r = crmWeekly({ ...base, division: 'finance' })
    expect(r.week).toEqual({ collected: 6300, out: 500 })
    expect(r.mtd).toEqual({ month: '2026-12', collected: 8300, prevSamePoint: 1000, direct: 500 })
    expect(r.collections.committed).toBe(14000)
    expect(r.collections.expected).toBe(8000 + 7000)
    expect(r.collections.top[0]).toMatchObject({ client: 'לקוח א', amount: 14000 })
    expect(r.collections.movedIn).toBe(6300)
    expect(r.collections.newOpen).toBe(10000)
    expect(r.collections.rotted).toBe(1)
    expect(r.pipeline).toMatchObject({ signedThisWeek: 1, signedAmount: 10000, lostThisWeek: 1, leads: 3, conversionPct: 33.3 })
    expect(r.pipeline.byChannel).toEqual([
      { channel: 'פייסבוק', leads: 2, signings: 1, cost: 0 },
      { channel: 'גוגל', leads: 1, signings: 0, cost: 0 },
    ])
  })

  it('הכל (דן) כולל נדל״ן; אביב — רק נדל״ן', () => {
    expect(crmWeekly({ ...base, division: 'all' }).week.collected).toBe(9300)
    const re = crmWeekly({ ...base, division: 'realestate' })
    expect(re.week.collected).toBe(3000)
    expect(re.collections.expected).toBe(6000)
  })
})
