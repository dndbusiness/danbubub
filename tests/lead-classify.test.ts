import { describe, expect, it } from 'vitest'
import { assetsLabel, intakeFromLead, leadAssets, leadKind, numOf } from '@/lib/rules/lead-classify'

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
  it('קמפיין רכב → התיק נכס + סיווג רכב; פרטי הרכב נשמרים · "יש רכב: כן" לא נהיה שם של רכב', () => {
    const r = intakeFromLead({ campaign: 'הלוואה כנגד רכב', answers: { 'יש רכב': 'כן', 'דגם': 'טויוטה קורולה', 'שנת ייצור': '2019', 'סכום': '60,000', 'תקופה': '60' } }, AT)
    expect(r.kind).toBe('property'); expect(r.intake.kind).toBe('property'); expect(r.assets).toEqual(['property', 'car'])
    expect(r.intake.car).toEqual({ maker: 'טויוטה קורולה', year: 2019 })
    expect(r.intake.request).toEqual({ amount: 60000, years: 60 })
  })
  it('עסק → התיק נכס + סיווג עסקי; פרטי העסק נשמרים (מחזור, ותק העסק, סוג עוסק, הון חוזר, נכס לשעבוד)', () => {
    const r = intakeFromLead({ campaign: 'מימון לעסקים', answers: { 'מחזור שנתי': '3.5 מיליון', 'ותק העסק': '4', 'סוג העסק': 'חברה בע״מ', 'מטרה': 'הון חוזר', 'יש נכס': 'כן', 'סכום': '500K', 'ותק בעבודה': '' } }, AT)
    expect(r.kind).toBe('property'); expect(r.assets).toEqual(['property', 'business'])
    expect(r.intake.biz).toEqual({ on: true, turnover: 3500000, years: 4, entity: 'ltd', purpose: 'working', property: true })
    expect((r.intake.request as Record<string, unknown>).amount).toBe(500000)
  })
  it('שם לא מוכר / ערך לא מתפרש — לא נכנס לטופס, רק למלל · בלי שום פרט = בלי מלל', () => {
    const r = intakeFromLead({ answers: { 'מה חשוב לך': 'ריבית נמוכה', 'הכנסה': 'משתנה' } }, AT)
    expect(r.paths).toEqual([]); expect(r.freeText).toContain('• מה חשוב לך: ריבית נמוכה')
    expect(intakeFromLead({ name: 'x' }, AT).freeText).toBe('')
  })
})

/* הפורמט של ספק הלידים (דן 2/12) — אותם שמות שדות, ערכים סינתטיים */
describe('פורמט ספק: "שם מלא / בחר גיל / יש לך נכסים? / הערות נכסים…"', () => {
  const body: Record<string, string> = {
    'בחר גיל': '42', 'סטטוס': 'נשוי', 'באיזה בנק אתה?': 'בנק א', 'כרטיס אשראי': 'כרטיס ב', 'הכנסה חודשית': '15000', 'סכום מבוקש': '40000', 'מטרת ההלוואה': 'אירוע',
    'יש לך נכסים?': 'דירה', 'מוגבל בבנק?': 'לא מוגבל', 'תיקים בהוצל"פ': 'אין תיקים', 'האם חזרו שיקים או הוראות קבע ב 24 חודשים האחרונים?': 'כן חזרו', 'מצב תעסוקתי': 'שכיר',
    'מספר ילדים מתחת לגיל 18': '3', 'הכנסה של בן/בת הזוג': '9000', 'האם יש הלוואות נוספות': 'כן', 'סכום ההלוואות נספות': '25000', 'האם קבלת סירוב מהבנק': 'כן', 'מעוניין בהחזר מס?': 'כן',
    'ותק בעבודה': '12', 'קרן השתלמות': 'כן', 'האם יש רכב': 'קיים', 'האם הרכב משועבד?': 'לא', 'הערות מצב תעסוקתי': 'עובד כמנהל בחברה פרטית',
    'הערות נכסים': 'יש בבעלותנו דירה בשווי מוערך של כ1,900,000 עם משכנתא', 'מעוניין בתיקון BDI?': 'כן', 'פידיון של הפנסיה בשנה האחרונה': 'לא',
  }
  const r = intakeFromLead({ name: 'לקוח בדיקה', answers: body }, AT)
  it('"האם יש רכב: קיים" + דירה — הטופס: נכס; הסיווג: נכס + רכב', () => { expect(r.kind).toBe('property'); expect(r.assets).toEqual(['property', 'car']); expect(assetsLabel(r.assets)).toBe('נכס + רכב') })
  it('דן 2/12: גם בלי נכס — התיק נכס, והרכב סיווג נוסף', () => { const q = intakeFromLead({ answers: { 'יש לך נכסים?': 'לא', 'האם יש רכב': 'קיים' } }, AT); expect(q.kind).toBe('property'); expect(q.assets).toEqual(['property', 'car']) })
  it('שלושתם → "הכל"', () => { expect(assetsLabel(intakeFromLead({ campaign: 'עסקים', answers: { 'האם יש רכב': 'כן' } }, AT).assets)).toBe('הכל') })
  it('השדות: גיל, הכנסות (שני לווים), סכום, מטרה, נכס, אשראי, חובות, מסלול, ותק, שווי מההערות', () => {
    expect((r.intake.borrowers as Record<string, unknown>[])).toEqual([{ name: 'לקוח בדיקה', age: 42, income: 15000, emp: 'salaried', seniority: 12 }, { income: 9000 }])
    expect(r.intake).toMatchObject({ request: { amount: 40000, purpose: 'any' }, property: { type: 'apartment', value: 1900000 }, credit: { restricted: false, execution: false, checks: true }, balLoans: 25000, track: 'nonbank' })
    expect(r.paths).not.toContain('car.maker'); expect(r.paths).not.toContain('credit.bdi')
  })
  it('בקשות נוספות: החזר מס, תיקון BDI · כל השדות במלל', () => {
    expect(r.interests).toEqual(['החזר מס', 'תיקון BDI'])
    expect(r.freeText).toContain('• קרן השתלמות: כן'); expect(r.freeText).toContain('• הערות מצב תעסוקתי: עובד כמנהל בחברה פרטית')
  })
})

describe('סיווג לפי מה שיש ללקוח (דן 2/12: רכב / נכס / עסקי · שניים · הכל)', () => {
  it('רק נכס → נכס', () => { const a = leadAssets({ answers: { 'יש לך נכסים?': 'דירה', 'האם יש רכב': 'אין' } }); expect(a).toEqual(['property']); expect(assetsLabel(a)).toBe('נכס') })
  it('רק רכב → רכב (הטופס: רכב)', () => { const l = { answers: { 'יש לך נכסים?': 'לא', 'האם יש רכב': 'קיים' } }; expect(leadAssets(l)).toEqual(['car']); expect(leadKind(l)).toBe('car') })
  it('נכס + עסק → "נכס + עסקי"', () => { expect(assetsLabel(leadAssets({ answers: { 'שווי הנכס': '2M', 'מחזור שנתי': '1.5M' } }))).toBe('נכס + עסקי') })
  it('שלושתם → "הכל"', () => {
    const l = { answers: { 'יש לך נכסים?': 'דירה', 'האם יש רכב': 'כן', 'יש לך עסק?': 'כן' } }
    expect(leadAssets(l)).toEqual(['property', 'car', 'business']); expect(assetsLabel(leadAssets(l))).toBe('הכל'); expect(leadKind(l)).toBe('property')
  })
  it('קמפיין רכב + דירה בשדות → נכס + רכב, הטופס לפי הקמפיין (רכב)', () => {
    const l = { campaign: 'הלוואה כנגד רכב', answers: { 'יש לך נכסים?': 'דירה' } }
    expect(leadAssets(l)).toEqual(['property', 'car']); expect(leadKind(l)).toBe('car')
  })
  it('אין שום סימן → ריק', () => { expect(leadAssets({ answers: { 'הכנסה': '10000' } })).toEqual([]) })
})
