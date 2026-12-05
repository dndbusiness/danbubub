import { describe, expect, it } from 'vitest'
import { cleanTests, serverTests, testWrap, MAX_TESTS, TEST_NAME } from '../lib/rules/wa-tests'
import { OPT_OUT_LINE } from '../lib/rules/wa-warm'

/* דן 5/12: "שישלח לי לוואטסאפ טסטים לבדיקות תהליכים" */
describe('הודעות בדיקה לוואטסאפ', () => {
  const T = serverTests('2026-12-06T10:00:00Z')
  it('כל ההודעות האוטומטיות של השרת, בנוסח האמיתי, עם מפתח ייחודי', () => {
    const keys = T.map((t) => t.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const k of ['bot-ack', 'bot-lead-start', 'bot-lead-end', 'staff-ask', 'staff-help', 'office-eod', 'office-coll-week', 'warm-1']) expect(keys).toContain(k)
    for (const t of T) { expect(t.text.trim(), t.key).not.toBe(''); expect(t.text, t.key).not.toMatch(/\{[^}]+\}/) }
  })
  it('נתונים לדוגמה: השם, השאלות של הבוט בסדר, שורת ההסרה בחימום', () => {
    const by = (k: string) => T.find((t) => t.key === k)!.text
    expect(by('bot-ack')).toContain('ישראל'); expect(by('bot-ack')).toContain('עדיין חסר')
    expect(by('bot-lead-start')).toContain('איך קוראים לך')
    expect(by('bot-lead-q2')).toContain('במה נוכל לעזור')
    expect(by('bot-lead-end')).toMatch(/^תודה ישראל!/)
    expect(by('office-eod')).toMatch(/^דן, סיכום יום/)
    expect(by('office-coll-week')).toContain('8,000')
    expect(by('warm-1')).toContain('היי ישראל'); expect(by('warm-1').endsWith(OPT_OUT_LINE)).toBe(true)
  })
  it('החימום לפי ההגדרות של דן', () => {
    const W = serverTests('2026-12-06', { warm: { steps: [{ day: 0, text: 'שלום {שם}, בדיקה' }] } }).filter((t) => t.group === 'חימום לידים')
    expect(W.map((t) => t.text.split('\n')[0])).toEqual(['שלום ישראל, בדיקה'])
  })
  it('כותרת בדיקה ברורה', () => {
    const w = testWrap(2, 9, { group: 'מסע לקוח', label: 'אישור עקרוני', text: 'שלום ' + TEST_NAME })
    expect(w.split('\n')[0]).toBe('🧪 בדיקה 2/9 · מסע לקוח — אישור עקרוני')
    expect(w).toContain('נשלח רק אליך'); expect(w.endsWith('שלום ישראל ישראלי')).toBe(true)
  })
  it('קלט מהדף: בלי ריקים / כפולים, עד 30, נוסח מקוצר', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ key: 'k' + i, group: 'g', label: 'l', text: 'x'.repeat(5000) }))
    const c = cleanTests([{ key: '', text: 'a' }, { key: 'a', text: '' }, { key: 'b', text: 'ב' }, { key: 'b', text: 'שוב' }, ...many])
    expect(c[0]).toEqual({ key: 'b', group: '', label: '', text: 'ב' })
    expect(c.length).toBe(MAX_TESTS); expect(c[1]!.text.length).toBe(3000)
    expect(cleanTests('x')).toEqual([])
  })
})
