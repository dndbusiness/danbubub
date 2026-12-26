import { describe, expect, it } from 'vitest'
import { apiSupOf, makeOrigin, originFromAudit, originSup, srcChange, stampLead } from '@/lib/rules/lead-origin'
import { protectDoc } from '@/lib/rules/crm-diff'

/** דן 25/12: "לא לגרוס כלום מכל מקור — מה היה, איך היה, מדויק". נתונים סינתטיים. */
const ctx = (at: string, apiSup: string | null = 'ספק API') => ({ at, by: 'u1', apiSup })

describe('הספק המקורי', () => {
  it('ליד חדש — נקבע מהשדות שלו', () => {
    const o = stampLead(null, { id: 'l1', source: 'sheet', marketer: 'ספק א', createdAt: '2026-10-02T08:00:00Z' }, ctx('2026-12-25T10:00:00Z')).origin as any
    expect(o).toMatchObject({ sup: 'ספק א', at: '2026-10-02T08:00:00Z', how: 'created', source: 'sheet', marketer: 'ספק א' })
  })
  it('ליד מ-API — הספק של כל לידי ה-API', () => {
    expect((stampLead(null, { source: 'api', marketer: 'חיבור 1' }, ctx('2026-12-25T10:00:00Z')).origin as any).sup).toBe('ספק API')
    expect(originSup({ source: 'api', marketer: 'חיבור 1' }, null)).toBe('חיבור 1')
    expect(originSup({ source: 'sheet' }, null)).toBe('אבינועם')
    /* בייבוא הראשון נרשם שם הפלטפורמה במקום הספק — הספק של הטבלה */
    expect(originSup({ source: 'sheet', marketer: 'פייסבוק' }, null)).toBe('אבינועם')
    expect(originSup({ source: 'sheet', marketer: 'פייסבוק', sheet: 'לידים אפטר יו' }, null)).toBe('אפטר יו')
    expect(originSup({ source: 'sheet', marketer: 'ספק ג' }, null)).toBe('ספק ג')
    /* דן 26/12: "כנגד נכס" שנבחר כספק של הטבלה = שם הטבלה של אבינועם, לא ספק */
    expect(originSup({ source: 'sheet', marketer: 'כנגד נכס' }, null)).toBe('אבינועם')
    expect(originSup({}, null)).toBe('ידני')
  })
  it('לא משתנה: לא בשינוי ספק, לא כשנשלח אחר, לא כשנשלח null', () => {
    const prev = stampLead(null, { source: 'sheet', marketer: 'ספק א' }, ctx('2026-12-01T00:00:00Z'))
    const n1 = stampLead(prev, { ...prev, marketer: 'ספק ב', origin: { sup: 'ספק ב', at: 'x', how: 'created' } }, ctx('2026-12-08T00:00:00Z'))
    expect((n1.origin as any).sup).toBe('ספק א')
    const n2 = stampLead(n1, { ...n1, origin: null }, ctx('2026-12-09T00:00:00Z'))
    expect(n2.origin).toEqual(prev.origin)
  })
  it('ליד ישן בלי origin — לא נקבע בכתיבה רגילה (ממתין למילוי מהיומן); מילוי מהיומן — נשמר', () => {
    const old = { id: 'l2', source: 'sheet', marketer: 'ספק ב' }
    expect('origin' in stampLead(old, { ...old, note: 'x' }, ctx('2026-12-25T00:00:00Z'))).toBe(false)
    const o = makeOrigin({ source: 'sheet', marketer: 'ספק א' }, null, '2026-10-01T00:00:00Z', 'audit')
    expect((stampLead(old, { ...old, origin: o }, ctx('2026-12-25T00:00:00Z')).origin as any).sup).toBe('ספק א')
  })
})

describe('היסטוריית השיוך', () => {
  it('כל שינוי נרשם: מתי, מי, מה היה ומה נהיה — רק השדות שהשתנו', () => {
    const p = { source: 'sheet', marketer: 'ספק א', platform: 'טבלה', srcHist: [] }
    const n = stampLead(p, { ...p, marketer: 'ספק ב' }, ctx('2026-12-08T09:00:00Z'))
    expect(n.srcHist).toEqual([{ id: 'w:2026-12-08T09:00:00Z:marketer', at: '2026-12-08T09:00:00Z', by: 'u1', from: { marketer: 'ספק א' }, to: { marketer: 'ספק ב' } }])
    const back = stampLead(n, { ...n, marketer: 'ספק א' }, ctx('2026-12-08T10:00:00Z'))
    expect((back.srcHist as any[]).map((e) => e.to.marketer)).toEqual(['ספק א', 'ספק ב'])
  })
  it('עדכון חלקי שלא שלח שדה — לא שינוי', () => {
    expect(srcChange({ marketer: 'א' }, { note: 'x' })).toBeNull()
  })
  it('עותק ישן מהדף בלי ההיסטוריה — לא מוחק אותה (protectDoc)', () => {
    const prev = { marketer: 'א', origin: { sup: 'א', at: 't', how: 'created' }, srcHist: [{ id: 'w:1', at: '1', by: 'u', from: {}, to: {} }] }
    const out = protectDoc(prev, { marketer: 'א', srcHist: [] }, true)
    expect(out.srcHist).toHaveLength(1); expect(out.origin).toEqual(prev.origin)
  })
})

describe('מילוי מיומן השינויים', () => {
  const lead = { id: 'l3', source: 'sheet', marketer: 'ספק א', createdAt: '2026-10-05T07:00:00Z' }
  it('הרשומה הראשונה = מה שהיה בהתחלה; כל שינוי = שורה, מהחדש לישן', () => {
    const r = originFromAudit(lead, [
      { at: '2026-10-05T07:00:01Z', action: 'INSERT', old: null, new: { source: 'sheet', marketer: 'ספק א' } },
      { at: '2026-12-08T09:00:00Z', action: 'UPDATE', old: { source: 'sheet', marketer: 'ספק א' }, new: { source: 'sheet', marketer: 'ספק ב' } },
      { at: '2026-12-08T11:00:00Z', action: 'UPDATE', old: { source: 'sheet', marketer: 'ספק ב' }, new: { source: 'sheet', marketer: 'ספק א' } },
    ], null, '2026-12-25T00:00:00Z')
    expect(r.origin).toMatchObject({ sup: 'ספק א', how: 'audit', at: '2026-10-05T07:00:00Z' })
    expect(r.srcHist.map((e) => [e.from.marketer, e.to.marketer])).toEqual([['ספק ב', 'ספק א'], ['ספק א', 'ספק ב']])
  })
  it('רשומה ראשונה שהיא עדכון — המצב שלפניו', () => {
    const r = originFromAudit(lead, [{ at: '2026-12-08T09:00:00Z', action: 'UPDATE', old: { source: 'sheet', marketer: 'ספק ג' }, new: { source: 'sheet', marketer: 'ספק א' } }], null, 'n')
    expect(r.origin.sup).toBe('ספק ג')
  })
  it('אין יומן — לפי מה שיש היום, מסומן', () => {
    expect(originFromAudit(lead, [], null, '2026-12-25T00:00:00Z').origin).toMatchObject({ sup: 'ספק א', how: 'current' })
  })
})

describe('הספק של לידי ה-API — כמו בדף', () => {
  it('ברירת מחדל ← אפטר יו; הגדרה שנשמרה אחרונה גוברת', () => {
    expect(apiSupOf({})).toBe('אפטר יו')
    expect(apiSupOf({ leadMonthly: { 'ספק ז': [{ from: '2027-01', allApi: true, at: '2027-01-02' }] } })).toBe('ספק ז')
    expect(apiSupOf({ leadMonthly: { 'אפטר יו': [{ from: '2026-12', allApi: false }] } })).toBeNull()
  })
})
