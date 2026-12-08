import { describe, expect, it } from 'vitest'
import { FU_TEXT, NEW_TEXT, dailyCandidate, dailyCfg, isOptOut, newCandidate, newCfg, newInWindow, warmAnswer, warmText } from '@/lib/rules/wa-warm'

/* דן 8/12: פולו אפ 20 ביום · ליד חדש — הודעת פתיחה 8:00–20:00 · "כן" → A עבר חימום · "לא" → פרטי כל מטרה */
describe('תשובה לחימום', () => {
  it('"כן" ודומיו → yes', () => {
    for (const t of ['כן', 'כן!', 'כן 👍', 'כן, רלוונטי', 'בטח', 'בהחלט', 'כן כן אשמח שתחזרו', 'Yes', 'אשמח', 'רלוונטי']) expect(warmAnswer(t), t).toBe('yes')
  })
  it('"לא" ודומיו → no (וזה לא הסרה)', () => {
    for (const t of ['לא', 'לא.', 'לא תודה', 'לא רלוונטי', 'לא מעוניין', 'לא מעוניינת כרגע', 'אין לי נכס', 'no']) { expect(warmAnswer(t), t).toBe('no'); expect(isOptOut(t), t).toBe(false) }
  })
  it('כל השאר → null (משימה, נשאר בסטטוס)', () => {
    for (const t of ['מי זה?', 'תתקשרו אליי מחר ב-10', 'כמה זה עולה בערך ומה הריבית שאתם נותנים לאנשים כמוני בדרך כלל', '', 'הסר']) expect(warmAnswer(t), t).toBe(null)
    expect(isOptOut('הסר')).toBe(true)
  })
})
describe('🔁 פולו אפ — 20 ביום', () => {
  it('ברירת מחדל 20 + הנוסח של דן', () => {
    expect(dailyCfg('fu', null)).toMatchObject({ on: false, perDay: 20, text: FU_TEXT })
    const t = warmText({ day: 0, text: FU_TEXT }, 'רון לוי')
    expect(t).toBe('היי רון,\nדיברת איתנו בעבר בנוגע להלוואה כנגד נכס. רציתי לבדוק אם זה רלוונטי עבורך?\n\nהר-אל פתרונות מימון חכמים\n\nלהסרה השב/י "הסר"')
  })
  it('רק "פולו אפ", פעם אחת לליד', () => {
    const l = { stage: 'followup', phone: '0521234567', division: 'finance' }
    expect(dailyCandidate('fu', l)).toBe(true)
    expect(dailyCandidate('fu', { ...l, stage: 'noanswer' })).toBe(false)
    expect(dailyCandidate('na', { ...l, stage: 'noanswer' })).toBe(true)
    expect(dailyCandidate('fu', { ...l, waSent: { fu: '2026-12-01T10:00:00Z' } })).toBe(false)
    expect(dailyCandidate('fu', { ...l, waSent: { na: '2026-12-01T10:00:00Z' } })).toBe(true)
  })
})
describe('👋 ליד חדש — הודעת פתיחה', () => {
  const c = { ...newCfg({ on: true, since: '2026-12-08T10:00:00.000Z' }) }
  it('הנוסח וברירות המחדל: 8–20, לא בשבת', () => {
    expect(c).toMatchObject({ from: 8, to: 20, shabbat: false, text: NEW_TEXT })
    expect(warmText({ day: 0, text: NEW_TEXT }, 'שירה כהן').startsWith('היי שירה,\nהשארת אצלנו פנייה בנוגע להלוואה.\nנשמח לבדוק עבורך אפשרות להלוואה כנגד נכס')).toBe(true)
  })
  it('חלון השליחה לפי שעון ישראל: 8:00–20:00; אחרי 20:00 — בבוקר; שבת — רק אם סומן', () => {
    expect(newInWindow('2026-12-08T06:00:00Z', c)).toBe(true) /* 8:00 בישראל (חורף, UTC+2) */
    expect(newInWindow('2026-12-08T05:59:00Z', c)).toBe(false) /* 7:59 */
    expect(newInWindow('2026-12-08T17:59:00Z', c)).toBe(true) /* 19:59 */
    expect(newInWindow('2026-12-08T18:00:00Z', c)).toBe(false) /* 20:00 */
    expect(newInWindow('2026-12-12T10:00:00Z', c)).toBe(false) /* שבת 12:00 */
    expect(newInWindow('2026-12-12T10:00:00Z', { ...c, shabbat: true })).toBe(true)
  })
  it('רק לידים שנכנסו אחרי ההפעלה, פעם אחת; לא נדל״ן, לא מוואטסאפ, לא סגורים', () => {
    const l = { stage: 'new', phone: '0541112222', division: 'finance', createdAt: '2026-12-08T12:00:00Z' }
    expect(newCandidate(l, c)).toBe(true)
    expect(newCandidate({ ...l, createdAt: '2026-12-07T12:00:00Z' }, c)).toBe(false)
    expect(newCandidate({ ...l, waSent: { new: '2026-12-08T12:05:00Z' } }, c)).toBe(false)
    expect(newCandidate({ ...l, division: 'realestate' }, c)).toBe(false)
    expect(newCandidate({ ...l, source: 'whatsapp' }, c)).toBe(false)
    expect(newCandidate({ ...l, stage: 'duplicate' }, c)).toBe(false)
    expect(newCandidate(l, { ...c, since: null })).toBe(false)
  })
})

import { rampCap, rampCfg, runQuota } from '@/lib/rules/wa-warm'
describe('🛡️ הדרגה — שהמספר לא ייחסם', () => {
  it('ברירת מחדל: פעיל, 20 ביום הראשון, עוד 10 כל יום, עד 120', () => {
    const c = rampCfg({ since: '2026-12-09' })
    expect(c).toMatchObject({ on: true, start: 20, step: 10, max: 120 })
    expect(['2026-12-09', '2026-12-10', '2026-12-12', '2026-12-19', '2026-12-30'].map((d) => rampCap(c, d))).toEqual([20, 30, 50, 120, 120])
    expect(rampCap(rampCfg({ on: false }), '2026-12-09')).toBe(Number.POSITIVE_INFINITY)
    expect(rampCap(rampCfg({}), '2026-12-09')).toBe(20) /* עוד לא התחיל — יום 1 */
  })
  it('מתפזר לאורך היום: כל ריצה רק החלק שלה', () => {
    expect(runQuota(20, 0, 8 * 60)).toBe(1)        /* 8:00 — 48 ריצות עד 20:00 */
    expect(runQuota(120, 0, 8 * 60)).toBe(3)
    expect(runQuota(20, 18, 19 * 60 + 30)).toBe(1)
    expect(runQuota(20, 10, 19 * 60 + 50)).toBe(10) /* הריצה האחרונה — מה שנשאר */
    expect(runQuota(20, 20, 12 * 60)).toBe(0)
  })
})
