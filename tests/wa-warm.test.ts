import { describe, expect, it } from 'vitest'
import { DEFAULT_WARM_STEPS, isOptOut, warmCandidate, warmCfg, warmNext, warmStart, warmText } from '@/lib/rules/wa-warm'

const S = DEFAULT_WARM_STEPS
describe('חימום לידים בוואטסאפ (דן 2/12)', () => {
  it('הגדרות: כבוי כברירת מחדל, 4 הודעות ברירת מחדל, לפי הימים', () => {
    expect(warmCfg(null)).toMatchObject({ on: false, owner: null, perRun: 15 }); expect(warmCfg(null).steps.map((s) => s.day)).toEqual([0, 3, 7, 14])
    expect(warmCfg({ on: true, steps: [{ day: 5, text: 'ב' }, { day: 1, text: 'א' }, { day: 2, text: ' ' }] }).steps).toEqual([{ day: 1, text: 'א' }, { day: 5, text: 'ב' }])
  })
  it('הנוסח: שם פרטי + שורת הסרה; בלי שם — בלי פסיק מיותר', () => {
    expect(warmText({ day: 0, text: 'היי {שם}, מה נשמע?' }, 'דנה כהן')).toBe('היי דנה, מה נשמע?\n\nלהסרה השב/י "הסר"')
    expect(warmText({ day: 0, text: '{שם}, רק מוודאים' }, '')).toBe('רק מוודאים\n\nלהסרה השב/י "הסר"')
  })
  it('רצף: היום → שולח הודעה 1, הבאה ביום 3 · לפני הזמן — מחכה · אחרי האחרונה — נגמר', () => {
    const w = warmStart('2026-12-02', S), lead = { name: 'דנה', stage: 'noanswer', warm: w }
    expect(warmNext(lead, '2026-12-02', S, null)).toMatchObject({ act: 'send', step: 0, nextAt: '2026-12-05' })
    expect(warmNext({ ...lead, warm: { ...w, step: 1, nextAt: '2026-12-05', sent: [{ i: 0, at: '2026-12-02T08:00:00Z' }] } }, '2026-12-04', S, null)).toEqual({ act: 'wait' })
    expect(warmNext({ ...lead, warm: { ...w, step: 3, nextAt: '2026-12-16', sent: [{ i: 0, at: '2026-12-02T08:00:00Z' }] } }, '2026-12-16', S, null)).toMatchObject({ act: 'send', step: 3, nextAt: null })
    expect(warmNext({ ...lead, warm: { ...w, step: 4, nextAt: null, sent: [{ i: 0, at: '2026-12-02T08:00:00Z' }] } }, '2026-12-20', S, null)).toEqual({ act: 'stop', why: 'done' })
  })
  it('עוצר: ענה אחרי ההודעה הראשונה · ליד שנסגר · ביקש הסרה', () => {
    const w = { ...warmStart('2026-12-02', S), step: 1, nextAt: '2026-12-05', sent: [{ i: 0, at: '2026-12-02T08:00:00Z' }] }
    expect(warmNext({ stage: 'noanswer', warm: w }, '2026-12-05', S, '2026-12-03T10:00:00Z')).toEqual({ act: 'stop', why: 'replied' })
    expect(warmNext({ stage: 'noanswer', warm: w }, '2026-12-05', S, '2026-12-01T10:00:00Z')).toMatchObject({ act: 'send' })
    expect(warmNext({ stage: 'won', warm: w }, '2026-12-05', S, null)).toEqual({ act: 'stop', why: 'stage' })
    expect(warmNext({ stage: 'noanswer', warm: w, waOptOut: true }, '2026-12-05', S, null)).toEqual({ act: 'stop', why: 'optout' })
  })
  it('הסרה: "הסר" / "stop" — כן; "לא מעוניין" ומשפט רגיל — לא', () => {
    expect(isOptOut('הסר')).toBe(true); expect(isOptOut(' STOP ')).toBe(true); expect(isOptOut('לא מעוניין.')).toBe(false) /* דן 8/12: "לא" = פרטי כל מטרה, לא הסרה */
    expect(isOptOut('אני לא מעוניין כרגע אבל אולי בעוד חודש')).toBe(false); expect(isOptOut('כן')).toBe(false)
  })
  it('מועמדים: פתוח, נייד, בלי תזוזה N ימים, לא בחימום / הסרה / כפול', () => {
    const base = { stage: 'noanswer', phone: '0521234567', updatedAt: '2026-11-01T10:00:00Z' }
    expect(warmCandidate(base, '2026-12-02', 14)).toBe(true)
    expect(warmCandidate({ ...base, updatedAt: '2026-11-25T10:00:00Z' }, '2026-12-02', 14)).toBe(false)
    expect(warmCandidate({ ...base, stage: 'won' }, '2026-12-02', 14)).toBe(false)
    expect(warmCandidate({ ...base, phone: '036123456' }, '2026-12-02', 14)).toBe(false)
    expect(warmCandidate({ ...base, waOptOut: true }, '2026-12-02', 14)).toBe(false)
    expect(warmCandidate({ ...base, warm: warmStart('2026-12-01', S) }, '2026-12-02', 14)).toBe(false)
  })
})
