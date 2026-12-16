import { describe, expect, it } from 'vitest'
import { repairPatch } from '@/lib/jobs/data-repair'

/* דן 17/12: "תקן את המחיקות והשינויים שהמערכת עשתה לבד" — מחזירים רק מה שהמערכת הורידה, לא מה שאדם שינה */
describe('שחזור מה שהמערכת הורידה לבד', () => {
  const e = (at: string, text: string) => ({ at, by: 'u', text })
  it('יומן שנחתך / נדרס מעותק ישן — הרשומות חוזרות, בסדר הנכון', () => {
    const cur = { name: 'א', log: [e('2026-12-05', 'ה')] }
    const r = repairPatch('clients', cur, [{ name: 'א', log: [e('2026-12-02', 'ב'), e('2026-12-01', 'א')] }, { name: 'א', log: [e('2026-12-03', 'ג'), e('2026-12-02', 'ב'), e('2026-12-01', 'א')] }])
    expect((r.patch.log as { text: string }[]).map((x) => x.text)).toEqual(['ה', 'ג', 'ב', 'א'])
    expect(r.logAdded).toBe(3)
  })
  it('שדה שנעלם (כתיבה מעותק ישן) — חוזר עם הערך האחרון; שדה שאדם רוקן — לא', () => {
    const r = repairPatch('clients', { name: 'א', fee: '' }, [{ name: 'א', fee: 9000, docReview: { at: '1' }, submissions: [1] }, { name: 'א', fee: 18000, docReview: { at: '2' }, submissions: [1, 2] }])
    expect(r.patch).toEqual({ docReview: { at: '2' }, submissions: [1, 2] })
  })
  it('שדות מצב (followUp, dupOf, deletedAt) — לא חוזרים', () => {
    expect(repairPatch('leads', { name: 'א' }, [{ name: 'א', followUp: '2026-12-01', dupOf: 'x', deletedAt: 'y' }]).keys).toEqual([])
  })
  it('שדות מצב (ניסיונות, תת-סטטוס, אישור תשלום) — לא; מתי שויך / מתי השתנה הסטטוס — כן — לא חוזרים לבד, רק מדווחים', () => {
    const r = repairPatch('leads', { name: 'א' }, [{ name: 'א', tries: 2, sub: 'x', assignedAt: '1', payConf: 'sure', phone: '050' }])
    expect(r.patch).toEqual({ phone: '050', assignedAt: '1' }); expect(r.state.sort()).toEqual(['payConf', 'sub', 'tries'])
  })
  it('ליד: הערה ותשובות מהטבלה שהתרוקנו בסנכרון — חוזרות', () => {
    const r = repairPatch('leads', { name: 'א', note: '', answers: {} }, [{ name: 'א', note: 'רוצה 200K', answers: { 'סכום': '200K' } }])
    expect(r.patch).toEqual({ note: 'רוצה 200K', answers: { 'סכום': '200K' } })
  })
  it('אין מה להחזיר → ריק (ריצה שנייה = 0)', () => {
    const v = { name: 'א', log: [e('1', 'א')], fee: 1 }
    expect(repairPatch('clients', v, [v]).keys).toEqual([])
  })
})
