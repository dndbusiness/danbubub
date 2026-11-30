import { describe, expect, it } from 'vitest'
import { DEFAULT_HOURS, ackText, botCfg, botStep, botSummary, isWorkHours, matchChecklist, missingOf, needToType, nextOpenDate, parseStaffCmd, statusText } from '@/lib/rules/wa-bot'

const LIST = [{ label: 'צילום ת״ז + ספח' }, { label: '3 תלושי שכר אחרונים', status: 'done' }, { label: 'דפי עו״ש 3 חודשים' }, { label: 'נסח טאבו' }, { label: 'תלוש שכר — לווה 2' }]

describe('זיהוי סוג המסמך → פריט ברשימה', () => {
  it('ת״ז, עו״ש, טאבו — לפי מילים נרדפות', () => {
    expect(matchChecklist('id', LIST)).toBe(0); expect(matchChecklist('bank', LIST)).toBe(2); expect(matchChecklist('tabu', LIST)).toBe(3)
  })
  it('פריט שכבר התקבל — מדלגים לפריט הפתוח הבא', () => expect(matchChecklist('payslip', LIST)).toBe(4))
  it('אחר / אין התאמה = -1', () => { expect(matchChecklist('other', LIST)).toBe(-1); expect(matchChecklist('car', LIST)).toBe(-1); expect(matchChecklist('payslip', [])).toBe(-1) })
  it('מה חסר — בלי מה שהתקבל ובלי מה שדילגו עליו', () => expect(missingOf(LIST, [2])).toEqual(['צילום ת״ז + ספח', 'נסח טאבו', 'תלוש שכר — לווה 2']))
})

describe('אישור קבלה ללקוח', () => {
  it('שם פרטי + מה עוד חסר', () => { const t = ackText('ישראל ישראלי', 1, ['נסח טאבו']); expect(t).toContain('תודה ישראל'); expect(t).toContain('• נסח טאבו') })
  it('אין חסרים — "נבדוק ונעדכן"', () => expect(ackText('', 3, [])).toMatch(/קיבלנו 3 מסמכים[\s\S]*נבדוק ונעדכן/))
})

describe('שעות פעילות (שעון ישראל)', () => {
  it('שני 10:00 פתוח · שני 20:00 סגור · שבת סגור · שישי עד 13:00', () => {
    expect(isWorkHours('2026-11-30T08:00:00Z')).toBe(true); expect(isWorkHours('2026-11-30T18:00:00Z')).toBe(false)
    expect(isWorkHours('2026-11-28T10:00:00Z')).toBe(false); expect(isWorkHours('2026-11-27T10:00:00Z')).toBe(true); expect(isWorkHours('2026-11-27T12:00:00Z')).toBe(false)
  })
  it('יום הפתיחה הבא: אחרי השעות → מחר · שישי אחר הצהריים → ראשון · בוקר לפני 9 → היום', () => {
    expect(nextOpenDate('2026-11-30T18:00:00Z')).toBe('2026-12-01'); expect(nextOpenDate('2026-11-27T12:00:00Z')).toBe('2026-11-29'); expect(nextOpenDate('2026-11-30T05:00:00Z')).toBe('2026-11-30')
  })
  it('הגדרות: הכל פעיל כברירת מחדל, כיבוי נשמר', () => { expect(botCfg(null)).toEqual({ docType: true, ack: true, leadBot: true, cmds: true, hours: DEFAULT_HOURS }); expect(botCfg({ ack: false }).ack).toBe(false) })
})

describe('שיחה ראשונה עם ליד', () => {
  const now = '2026-11-30T19:00:00Z'
  it('ברכה → שם → צורך במספר → סכום במילים → נכס → סיום', () => {
    let r = botStep(null, null, now); expect(r.reply).toContain('מחוץ לשעות הפעילות'); expect(r.reply).toContain('איך קוראים לך')
    r = botStep(r.state, 'דנה כהן', now); expect(r.reply).toContain('1. משכנתא')
    r = botStep(r.state, '3', now); expect(r.state.answers.need).toBe('הלוואה כנגד רכב')
    r = botStep(r.state, 'בערך', now); expect(r.reply).toContain('לא הבנתי את הסכום'); expect(r.state.step).toBe(2)
    r = botStep(r.state, '300 אלף', now); expect(r.state.answers.amount).toBe('300000')
    r = botStep(r.state, 'כן', now); expect(r.done).toBe(true); expect(r.reply).toContain('תודה דנה')
    expect(botSummary(r.state.answers)).toBe('שם: דנה כהן · צורך: הלוואה כנגד רכב · סכום: 300,000 ₪ · נכס בבעלות: כן')
    expect(botStep(r.state, 'עוד משהו', now).reply).toBe('')
  })
  it('צורך → סוג הליד', () => { expect(needToType('הלוואה כנגד רכב')).toBe('רכב'); expect(needToType('משכנתא / מחזור משכנתא')).toBe('נכסים'); expect(needToType('מימון לעסק')).toBe('עסקים'); expect(needToType('אחר')).toBe(null) })
})

describe('פקודות לצוות', () => {
  const T = '2026-11-30'
  it('סטטוס / חסר / עזרה', () => {
    expect(parseStaffCmd('סטטוס כהן', T)).toEqual({ cmd: 'status', query: 'כהן' }); expect(parseStaffCmd('חסר 0501234567', T)).toEqual({ cmd: 'missing', query: '0501234567' })
    expect(parseStaffCmd('עזרה', T)).toEqual({ cmd: 'help' }); expect(parseStaffCmd('מה נשמע', T)).toBe(null); expect(parseStaffCmd('כהן', T)).toBe(null)
  })
  it('משימה עם תאריך: מחר / 5/12 / 3/1 (שנה הבאה) / בלי', () => {
    expect(parseStaffCmd('משימה כהן: להתקשר מחר', T)).toEqual({ cmd: 'task', query: 'כהן', text: 'להתקשר מחר', due: '2026-12-01' })
    expect((parseStaffCmd('משימה דנה כהן: לבקש נסח 5/12', T) as { due: string }).due).toBe('2026-12-05')
    expect((parseStaffCmd('משימה כהן: שמאות 3/1', T) as { due: string }).due).toBe('2027-01-03')
    expect((parseStaffCmd('משימה כהן: לחזור', T) as { due: string | null }).due).toBe(null)
  })
  it('סטטוס: שלב, הצעד הבא, מסמכים, משימות', () => {
    const t = statusText({ name: 'דנה', stage: 'submitted', status: 'open', nextAction: { text: 'לחזור לבנק', date: '2026-12-02' }, checklist: LIST }, [{ title: 'שמאות', due: '2026-12-03' }])
    expect(t).toContain('שלב: הוגש לגוף מממן'); expect(t).toContain('הצעד הבא: לחזור לבנק (02/12/2026)'); expect(t).toContain('מסמכים: 1/5'); expect(t).toContain('• שמאות (03/12/2026)')
  })
})

describe('שעות חלקיות', () => {
  it('רק "מ-" בלי "עד" = סגור; אין שעות בכלל → יום הפתיחה = היום (שעון ישראל)', () => {
    const h = { days: { 1: ['09:00', ''] as [string, string] } }
    expect(isWorkHours('2026-11-30T08:00:00Z', h)).toBe(false)
    expect(nextOpenDate('2026-11-30T22:30:00Z', { days: {} })).toBe('2026-12-01')
  })
})
