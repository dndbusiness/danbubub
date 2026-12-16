import { describe, expect, it } from 'vitest'
import { docLosses, lossScore } from '@/lib/rules/crm-diff'

describe('מה אבד בשינוי', () => {
  it('מחיקה — בשדה ובעמודה', () => {
    expect(docLosses({ name: 'א' }, { name: 'א', deletedAt: '2026-12-16' })[0]?.kind).toBe('deleted')
    expect(docLosses({ name: 'א' }, { name: 'א' }, { newDeleted: true })[0]?.kind).toBe('deleted')
    expect(docLosses({ name: 'א', deletedAt: 'x' }, { name: 'א', deletedAt: 'x' })).toEqual([])
  })
  it('שדה שנעלם / התרוקן', () => {
    const ls = docLosses({ name: 'א', phone: '050', notes: 'חשוב' }, { name: 'א', notes: '' })
    expect(ls.map((l) => l.kind + ':' + l.key).sort()).toEqual(['emptied:notes', 'removed:phone'])
  })
  it('רשימה שהתקצרה · סכום שירד', () => {
    const ls = docLosses({ submissions: [1, 2, 3], fee: 18000 }, { submissions: [1], fee: 9000 })
    expect(ls).toEqual([{ key: 'submissions', kind: 'shrunk', from: '3 פריטים', to: '1 פריטים' }, { key: 'fee', kind: 'money', from: '18000', to: '9000' }])
  })
  it('תוספת / עלייה / רעש — לא אובדן', () => {
    expect(docLosses({ fee: 1000, log: [1], updatedAt: 'a' }, { fee: 2000, log: [1, 2], updatedAt: 'b', stage: 'x' })).toEqual([])
    expect(docLosses({ updatedAt: 'a' }, {})).toEqual([])
  })
  it('חומרה: מחיקת לקוח / כסף גבוה, יומן שנחתך — אפס', () => {
    expect(lossScore([{ key: '*', kind: 'deleted', from: '', to: '' }], 'clients')).toBe(10)
    expect(lossScore([{ key: 'fee', kind: 'money', from: '1', to: '0' }], 'clients')).toBe(6)
    expect(lossScore([{ key: 'log', kind: 'shrunk', from: '', to: '' }], 'clients')).toBe(0)
  })
})

import { mergeAppendOnly, protectDoc } from '@/lib/rules/crm-diff'
describe('לא למחוק כלום — הגנה בכל כתיבה', () => {
  const e = (at: string, text: string) => ({ at, by: 'u', text })
  it('יומן: עותק ישן / קיצוץ לא מוחק רשומות; הסדר נשמר (חדש-ראשון)', () => {
    const prev = [e('2026-12-03', 'ג'), e('2026-12-02', 'ב'), e('2026-12-01', 'א')]
    const next = [e('2026-12-04', 'ד'), e('2026-12-03', 'ג')] /* הכותב החזיק עותק חלקי */
    expect((mergeAppendOnly(prev, next) as { text: string }[]).map((x) => x.text)).toEqual(['ד', 'ג', 'ב', 'א'])
  })
  it('יומן ישן-ראשון (השרת מוסיף בסוף) — נשאר ישן-ראשון', () => {
    const prev = [e('2026-12-01', 'א'), e('2026-12-02', 'ב')]
    expect((mergeAppendOnly(prev, [e('2026-12-02', 'ב'), e('2026-12-03', 'ג')]) as { text: string }[]).map((x) => x.text)).toEqual(['א', 'ב', 'ג'])
  })
  it('שיחות לפי id: עדכון גובר, לא נעלמות', () => {
    const out = mergeAppendOnly([{ id: 1, kind: 'x', at: '1' }, { id: 2, at: '2' }], [{ id: 1, kind: 'y', at: '1' }], true) as { id: number; kind?: string }[]
    expect(out.length).toBe(2); expect(out.find((c) => c.id === 1)?.kind).toBe('y')
  })
  it('set בלי שדות השרת לא מוחק אותם; שדה רגיל — כן מתעדכן', () => {
    const out = protectDoc({ name: 'א', docReview: { at: 'x' }, log: [e('1', 'א')], fee: 10 }, { name: 'ב', fee: 0 })
    expect(out).toEqual({ name: 'ב', fee: 0, docReview: { at: 'x' }, log: [e('1', 'א')] })
  })
})

describe('כתיבה מלאה בנתונים עסקיים לא מורידה שדות (דן 17/12)', () => {
  it('set בלי שדות שהיו — הם נשארים; null במפורש — מתעדכן', () => {
    expect(protectDoc({ name: 'א', stageAt: '1', assignedAt: '2', fee: 5 }, { name: 'ב', fee: null }, true)).toEqual({ name: 'ב', fee: null, stageAt: '1', assignedAt: '2' })
  })
  it('נוצר מחדש באותו מזהה — לא נשאר מחוק', () => {
    expect(protectDoc({ name: 'א', deletedAt: 'x', deletedBy: 'u', fee: 1 }, { name: 'א' }, true)).toEqual({ name: 'א', fee: 1 })
  })
  it('בלי keepAbsent (הגדרות) — set מחליף', () => {
    expect(protectDoc({ a: 1, b: 2 }, { a: 3 }, false)).toEqual({ a: 3 })
  })
})
