import { describe, expect, it } from 'vitest'
import { autoRepPick, lastHumanAct, noAnswerPick } from '@/lib/rules/lead-pick'

/* נתונים סינתטיים בלבד */
const asOf = '2026-12-21'
const leads = [
  { id: 'a', resp: 'nissim', stage: 'noanswer', createdAt: '2026-11-20', log: [{ at: '2026-12-01T10:00:00Z', by: 'nissim', text: 'אין מענה' }] },
  { id: 'b', resp: 'nissim', stage: 'fin_noanswer_week', createdAt: '2026-12-01', log: [{ at: '2026-12-19T10:00:00Z', by: 'nissim', text: 'אין מענה' }] },
  { id: 'c', resp: 'nissim', stage: 'noanswer', createdAt: '2026-12-02', log: [{ at: '2026-12-20T10:00:00Z', by: 'system', auto: true, text: 'חימום' }] },
  { id: 'd', resp: 'nissim', stage: 'followup', createdAt: '2026-11-01' },
  { id: 'e', resp: 'hadas', stage: 'noanswer', createdAt: '2026-11-01' },
  { id: 'f', resp: 'nissim', stage: 'noanswer', createdAt: '2026-11-01', division: 'realestate' },
  { id: 'g', resp: 'nissim', stage: 'noanswer', createdAt: '2026-11-01', dupOf: 'a' },
]

describe('noAnswerPick — "אין מענה" של ניסים בלי טיפול', () => {
  it('הפעולה האחרונה של אדם: יומן לא אוטומטי, אחרת יצירה', () => {
    expect(lastHumanAct(leads[0]!)).toBe('2026-12-01')
    expect(lastHumanAct(leads[2]!)).toBe('2026-12-02')
  })
  it('7 ימים ומעלה בלי פעולה, רק של ניסים, בלי נדל״ן / כפולים — הוותיקים קודם', () => {
    expect(noAnswerPick(leads, { from: 'nissim', to: 'rami', asOf, idleDays: 7 }).map((l) => l.id)).toEqual(['a', 'c'])
  })
})

describe('autoRepPick — עד 100K לרמי אוטומטית', () => {
  const intakes = new Map<string, Record<string, unknown>>([['i1', { request: { amount: 80000 } }], ['i2', { request: { amount: 150000 } }], ['i5', { car: { amount: 100000 } }]])
  const L = [
    { id: 'i1', stage: 'new', resp: 'nissim', createdAt: '2026-12-20' },
    { id: 'i2', stage: 'new', createdAt: '2026-12-20' },
    { id: 'i3', stage: 'new', amount: '50,000', createdAt: '2026-12-19' },
    { id: 'i4', stage: 'new', createdAt: '2026-12-19' },
    { id: 'i5', stage: 'noanswer', createdAt: '2026-12-18' },
    { id: 'i6', stage: 'new', amount: 30000, assignedBy: 'nissim', createdAt: '2026-12-18' },
    { id: 'i7', stage: 'checking', amount: 30000, createdAt: '2026-12-18' },
    { id: 'i8', stage: 'new', amount: 30000, repAutoAt: '2026-12-18', resp: 'nissim', createdAt: '2026-12-18' },
    { id: 'i9', stage: 'new', amount: 30000, createdAt: '2026-11-30' },
    { id: 'i10', stage: 'new', amount: 30000, resp: 'rami', createdAt: '2026-12-20' },
  ]
  it('סכום ידוע עד 100K (כולל), חדש / אין מענה, לא שויך ידנית, פעם אחת, מ-since', () => {
    expect(autoRepPick(L, intakes, { to: 'rami', max: 100000, since: '2026-12-01' }).map((l) => l.id)).toEqual(['i1', 'i3', 'i5'])
  })
})
