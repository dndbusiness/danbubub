import { describe, expect, it } from 'vitest'
import { parseLeadDate, stageFromSupplier, supplierFields, supplierMayMoveStage } from '@/lib/rules/lead-supplier'

const NOW = new Date('2026-12-03T10:00:00Z')
describe('המערכת של הספק (דן 3/12): מזהה, סיווג, תאריך, היסטוריה', () => {
  it('הסיווג אצל הספק → השלב אצלנו; השלילי לפני החיובי', () => {
    expect(stageFromSupplier('לא רלוונטי')).toBe('lost'); expect(stageFromSupplier('רלוונטי')).toBe('contacted')
    expect(stageFromSupplier('נבדק לא עבר')).toBe('ineligible'); expect(stageFromSupplier('חתם')).toBe('won'); expect(stageFromSupplier('קיבל אישור')).toBe('won')
    expect(stageFromSupplier('אין מענה')).toBe('noanswer'); expect(stageFromSupplier('לזיכוי')).toBe('credit'); expect(stageFromSupplier('ליד כפול')).toBe('duplicate')
    expect(stageFromSupplier('מספר לא תקין')).toBe('invalid'); expect(stageFromSupplier('פולו אפ')).toBe('followup'); expect(stageFromSupplier('משהו אחר')).toBeNull(); expect(stageFromSupplier('')).toBeNull()
  })
  it('תאריך: dd/mm/yyyy HH:MM בשעון ישראל (חורף +2, קיץ +3) · ISO · epoch · עתיד / שטות = null', () => {
    expect(parseLeadDate('15/11/2026 09:30', NOW)).toBe('2026-11-15T07:30:00.000Z')
    expect(parseLeadDate('15.07.2026 09:30', NOW)).toBe('2026-07-15T06:30:00.000Z')
    expect(parseLeadDate('2026-10-01', NOW)).toBe('2026-10-01T09:00:00.000Z')
    expect(parseLeadDate('2026-10-01T08:00:00Z', NOW)).toBe('2026-10-01T08:00:00.000Z')
    expect(parseLeadDate('1793000000', NOW)).toBe(new Date(1793000000 * 1000).toISOString())
    expect(parseLeadDate('01/01/2027', NOW)).toBeNull(); expect(parseLeadDate('אתמול', NOW)).toBeNull(); expect(parseLeadDate('31/13/2026', NOW)).toBeNull()
  })
  it('השדות: באנגלית או בעברית · "סטטוס: נשוי" (מצב משפחתי) הוא לא סיווג הליד', () => {
    expect(supplierFields({ lead_id: ' 48213 ', lead_status: 'לא רלוונטי', created_at: '01/11/2026 10:00', history: '1' }, NOW))
      .toEqual({ sid: '48213', status: 'לא רלוונטי', stage: 'lost', at: '2026-11-01T08:00:00.000Z', history: true })
    expect(supplierFields({ 'מזהה ליד': 'A7', 'סטטוס ליד': 'חתם' }, NOW)).toMatchObject({ sid: 'A7', status: 'חתם', stage: 'won', history: false })
    expect(supplierFields({ 'סטטוס': 'נשוי' }, NOW)).toMatchObject({ sid: '', status: '', stage: null })
  })
  it('השלב זז מהספק רק כשהצוות עוד לא הזיז אותו', () => {
    expect(supplierMayMoveStage({ stage: 'new' })).toBe(true); expect(supplierMayMoveStage({ stage: 'lost', stageBy: 'supplier' })).toBe(true)
    expect(supplierMayMoveStage({ stage: 'checking' })).toBe(false)
  })
})

describe('ליד כטקסט אחד בשדה אחד (דן 3/12: "זה לא מסודר טוב")', () => {
  const dump = 'שם מלא: לקוח בדיקה\nאיזור בארץ: עיר בדיקה\nבחר גיל: 42\nתיקים בהוצל"פ: אין תיקים\nהאם קבלת סירוב מהבנק?: לא\nהערות נכסים: דירה בשווי 1,900,000'
  it('מתפרק לשדות; פחות מ-3 שורות / בלי ירידת שורה — לא נוגעים', async () => {
    const { explodeDump } = await import('@/lib/rules/lead-supplier')
    expect(explodeDump(dump)).toMatchObject({ 'שם מלא': 'לקוח בדיקה', 'איזור בארץ': 'עיר בדיקה', 'בחר גיל': '42', 'תיקים בהוצל"פ': 'אין תיקים', 'האם קבלת סירוב מהבנק': 'לא' })
    expect(explodeDump('קמפיין: משכנתא\nמודעה: א')).toBeNull(); expect(explodeDump('שם: א שם: ב גיל: 3')).toBeNull(); expect(explodeDump('משכנתא לכל מטרה')).toBeNull()
  })
  it('בקמפיין / במודעה → השדות לגוף, הקמפיין מתנקה; שדה שנשלח במפורש גובר', async () => {
    const { undumpBody } = await import('@/lib/rules/lead-supplier')
    const r = undumpBody({ phone: '0501234567', ad: dump, 'בחר גיל': '50' })
    expect(r.from).toEqual(['ad']); expect(r.body.ad).toBeUndefined()
    expect(r.body).toMatchObject({ phone: '0501234567', 'שם מלא': 'לקוח בדיקה', 'איזור בארץ': 'עיר בדיקה', 'בחר גיל': '50' })
  })
  it('בשם → השם מהטקסט', async () => {
    const { undumpBody } = await import('@/lib/rules/lead-supplier')
    const r = undumpBody({ name: dump, phone: '0501234567' })
    expect(r.body['שם מלא']).toBe('לקוח בדיקה'); expect(r.body.name).toBeUndefined()
  })
})

describe('הטקסט בשדה "status" ובשורה אחת (דן 3/12, צילום מסך שני)', () => {
  const line = 'שם מלא: לקוחה בדיקה ת.ז.: 000000018 איזור בארץ: עיר בדיקה בחר גיל: 44 סטטוס: נשוי באיזה בנק אתה?: בנק א כרטיס אשראי: כרטיס ב הכנסה חודשית: 15000 יש לך נכסים?: דירה'
  it('שורה אחת → לפי השאלות של הטופס', async () => {
    const { explodeDump } = await import('@/lib/rules/lead-supplier')
    expect(explodeDump(line)).toEqual({ 'שם מלא': 'לקוחה בדיקה', 'ת.ז.': '000000018', 'איזור בארץ': 'עיר בדיקה', 'בחר גיל': '44', 'סטטוס': 'נשוי', 'באיזה בנק אתה': 'בנק א', 'כרטיס אשראי': 'כרטיס ב', 'הכנסה חודשית': '15000', 'יש לך נכסים': 'דירה' })
    expect(explodeDump('משכנתא לכל מטרה: מהירה')).toBeNull()
  })
  it('בשדה status → שם, עיר, ת״ז ב"הכר את הלקוח"; השדה status נמחק', async () => {
    const { undumpBody } = await import('@/lib/rules/lead-supplier'), { intakeFromLead } = await import('@/lib/rules/lead-classify'), { leadFromPayload } = await import('@/lib/crm/inbound')
    const u = undumpBody({ phone: '0501234567', status: line }); expect(u.from).toEqual(['status']); expect(u.body.status).toBeUndefined()
    const r = leadFromPayload({ phone: '0501234567', status: line }, new Date('2026-12-03T10:00:00Z'))
    if ('error' in r) throw new Error(r.error)
    expect(r.doc).toMatchObject({ name: 'לקוחה בדיקה', city: 'עיר בדיקה' }); expect((r.doc.answers as Record<string, string>).status).toBeUndefined()
    const ik = intakeFromLead(r.doc as never, '2026-12-03T10:00:00Z')
    expect((ik.intake.borrowers as Record<string, unknown>[])[0]).toMatchObject({ name: 'לקוחה בדיקה', idNumber: '000000018', age: 44, income: 15000 })
  })
})
