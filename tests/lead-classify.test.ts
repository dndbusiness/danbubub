import { describe, expect, it } from 'vitest'
import { intakeFromLead, leadKind, numOf } from '@/lib/rules/lead-classify'

const AT = '2026-12-02T10:00:00Z'
describe('ליד מספק → סיווג + "הכר את הלקוח" (דן 2/12)', () => {
  it('סוג: שדה מפורש גובר · קמפיין · תשובות · בלי סימן = null', () => {
    expect(leadKind({ ctype: 'רכב', campaign: 'משכנתא' })).toBe('car')
    expect(leadKind({ campaign: 'הלוואה לעסקים — ערבות מדינה' })).toBe('business')
    expect(leadKind({ campaign: 'קמפיין דצמבר', answers: { 'שווי הנכס': '2.1M' } })).toBe('property')
    expect(leadKind({ answers: { turnover: '3M' } })).toBe('business')
    expect(leadKind({ campaign: 'דצמבר' })).toBeNull()
  })
  it('סכומים: K / אלף / מיליון / פסיקים', () => {
    expect(numOf('400K')).toBe(400000); expect(numOf('400 אלף')).toBe(400000); expect(numOf('2.4 מיליון')).toBe(2400000); expect(numOf('1,200,000 ₪')).toBe(1200000); expect(numOf('לא יודע')).toBeNull()
  })
  it('נכס: סכום, שווי, מטרה, גיל, הכנסה, תעסוקה, BDI, חובות → השדות; כל השאר במלל', () => {
    const r = intakeFromLead({ name: 'דנה כהן', email: 'd@x.co', platform: 'ספק א', campaign: 'משכנתא לכל מטרה', answers: {
      'סכום מבוקש': '400 אלף', 'שווי הנכס': '2.4M', 'מטרת ההלוואה': 'איחוד הלוואות', age: '45', 'הכנסה חודשית': '18,000', 'תעסוקה': 'שכירה', 'BDI': 'תקין', 'סך חובות': '150K', 'שעה נוחה': 'אחרי 17:00' } }, AT)
    expect(r.kind).toBe('property')
    expect(r.intake).toMatchObject({ kind: 'property', request: { amount: 400000, purpose: 'consolidation' }, property: { value: 2400000 }, balLoans: 150000, credit: { bdi: 'good' }, contact: { email: 'd@x.co', source: 'ספק א · משכנתא לכל מטרה' } })
    expect((r.intake.borrowers as Record<string, unknown>[])[0]).toEqual({ name: 'דנה כהן', age: 45, income: 18000, emp: 'salaried' })
    expect(r.paths.sort()).toEqual(['balLoans', 'borrowers.0.age', 'borrowers.0.emp', 'borrowers.0.income', 'credit.bdi', 'property.value', 'request.amount', 'request.purpose'])
    expect(r.freeText).toContain('• שעה נוחה: אחרי 17:00'); expect(r.freeText).toContain('פרטים מהליד של ספק א')
  })
  it('רכב: הסכום והתקופה לרכב · "יש רכב: כן" לא נהיה שם של רכב', () => {
    const r = intakeFromLead({ campaign: 'הלוואה כנגד רכב', answers: { 'יש רכב': 'כן', 'דגם': 'טויוטה קורולה', 'שנת ייצור': '2019', 'סכום': '60,000', 'תקופה': '60' } }, AT)
    expect(r.kind).toBe('car')
    expect(r.intake.car).toEqual({ maker: 'טויוטה קורולה', year: 2019, amount: 60000, months: 60 })
    expect(r.intake.request).toEqual({})
  })
  it('עסק: מחזור, ותק, סוג עוסק, מטרה, נכס לשעבוד', () => {
    const r = intakeFromLead({ campaign: 'מימון לעסקים', answers: { 'מחזור שנתי': '3.5 מיליון', 'ותק העסק': '4', 'סוג העסק': 'חברה בע״מ', 'מטרה': 'הון חוזר', 'יש נכס': 'כן', 'סכום': '500K', 'ותק בעבודה': '' } }, AT)
    expect(r.kind).toBe('business')
    expect(r.intake.biz).toEqual({ on: true, turnover: 3500000, years: 4, entity: 'ltd', purpose: 'working', property: true, amount: 500000 })
  })
  it('שם לא מוכר / ערך לא מתפרש — לא נכנס לטופס, רק למלל · בלי שום פרט = בלי מלל', () => {
    const r = intakeFromLead({ answers: { 'מה חשוב לך': 'ריבית נמוכה', 'הכנסה': 'משתנה' } }, AT)
    expect(r.paths).toEqual([]); expect(r.freeText).toContain('• מה חשוב לך: ריבית נמוכה')
    expect(intakeFromLead({ name: 'x' }, AT).freeText).toBe('')
  })
})
