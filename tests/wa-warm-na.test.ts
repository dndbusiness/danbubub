import { describe, expect, it } from 'vitest'
import { NA_TEXT, isNaSeq, naCandidate, naCfg, naPick, naStart, naSteps, warmNext, warmText } from '@/lib/rules/wa-warm'

/* דן 8/12: "כל יום 50 וואצפים חימום ללידים הטובים ביותר של אין מענה, מהחדש לישן" */
describe('📵 אין מענה — 50 ביום', () => {
  it('ברירת מחדל: 50 ביום, הנוסח של דן, כבוי', () => {
    const c = naCfg(null)
    expect(c).toMatchObject({ on: false, perDay: 50, text: NA_TEXT, lastDay: null })
    expect(naCfg({ perDay: 999 }).perDay).toBe(200)
    expect(naCfg({ text: '  ' }).text).toBe(NA_TEXT)
  })
  it('הנוסח עם השם הפרטי + שורת הסרה', () => {
    const t = warmText(naSteps(naCfg(null))[0]!, 'אבי כהן')
    expect(t.split('\n')[0]).toBe('היי אבי,')
    expect(t).toContain('השארת אצלנו פנייה בנוגע להלוואה. ניסינו להשיג אותך, אך לא הצלחנו.')
    expect(t).toContain('מתי יהיה לך נוח שנחזור אליך לשיחה?\n\nהר-אל פתרונות מימון')
    expect(t.endsWith('להסרה השב/י "הסר"')).toBe(true)
    expect(warmText(naSteps(naCfg(null))[0]!, '').split('\n')[0]).toBe('היי,')
  })
  it('מועמד: רק "אין מענה", נייד, לא נדל״ן, לא קיבל כבר, לא בחימום, לא הסרה', () => {
    const base = { stage: 'noanswer', phone: '054-1234567', division: 'finance' }
    expect(naCandidate(base)).toBe(true)
    expect(naCandidate({ ...base, stage: 'thinking' })).toBe(false)
    expect(naCandidate({ ...base, phone: '03-1234567' })).toBe(false)
    expect(naCandidate({ ...base, division: 'realestate' })).toBe(false)
    expect(naCandidate({ ...base, waOptOut: true })).toBe(false)
    expect(naCandidate({ ...base, warm: { ...naStart('2026-12-01'), on: false } })).toBe(false)
    expect(naCandidate({ ...base, warm: { on: true, startedAt: '2026-12-01', step: 0, nextAt: null } })).toBe(false)
    expect(naCandidate({ ...base, warm: { on: false, startedAt: '2026-11-01', step: 4, nextAt: null, stopWhy: 'done' } })).toBe(true)
  })
  it('הסדר: הסיווג קודם (⭐ → A → B → C), ובתוך כל סיווג מהחדש לישן; עד N', () => {
    const L = [{ id: 'c-old', createdAt: '2026-11-01', p: 3 }, { id: 'c-new', createdAt: '2026-12-07', p: 3 }, { id: 'star-old', createdAt: '2026-10-01', p: 0 }, { id: 'a', createdAt: '2026-11-15', p: 1 }, { id: 'b', createdAt: '2026-12-01', p: 2 }]
    expect(naPick(L, 4, (l) => l.p).map((l) => l.id)).toEqual(['star-old', 'a', 'b', 'c-new'])
    expect(naPick(L, 10).map((l) => l.id)).toEqual(['c-new', 'b', 'a', 'c-old', 'star-old'])
  })
  it('הודעה אחת: נשלחת היום, ואחריה נגמר (לא רצף)', () => {
    const st = naSteps(naCfg(null)), w = naStart('2026-12-08')
    expect(isNaSeq(w)).toBe(true)
    const a = warmNext({ name: 'דנה לוי', stage: 'noanswer', warm: w }, '2026-12-08', st, null)
    expect(a).toMatchObject({ act: 'send', step: 0, nextAt: null })
    expect(warmNext({ stage: 'noanswer', warm: { ...w, step: 1, nextAt: null, sent: [{ i: 0, at: '2026-12-08T09:00:00Z' }] } }, '2026-12-08', st, null)).toEqual({ act: 'stop', why: 'done' })
    expect(warmNext({ stage: 'noanswer', warm: { ...w, step: 1, sent: [{ i: 0, at: '2026-12-08T09:00:00Z' }] } }, '2026-12-08', st, '2026-12-08T10:00:00Z')).toEqual({ act: 'stop', why: 'replied' })
  })
})
