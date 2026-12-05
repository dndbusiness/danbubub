import { describe, expect, it } from 'vitest'
import { collDue, collVerdict, dueNow, eodText, isApprTask, logText, officeCfg, parseAnswers, parseDate, parseTime, taskVerdict, weekOf } from '@/lib/rules/wa-office'
import { staffAll } from '@/lib/rules/wa-docs'

/** וואטסאפ כמנהל המשרד (דן 5/12). 2026-12-06 = יום ראשון */
const SUN = '2026-12-06', TUE = '2026-12-08'

describe('תאריך מתשובה חופשית', () => {
  it('dd/mm, dd.mm.yy, מחר, ביום חמישי, בעוד 3 ימים', () => {
    expect(parseDate('השמאות ב-10/12 בבוקר', TUE)).toBe('2026-12-10')
    expect(parseDate('10.1.27', TUE)).toBe('2027-01-10')
    expect(parseDate('3/1', TUE)).toBe('2027-01-03') // בלי שנה ועבר — השנה הבאה
    expect(parseDate('מחר', TUE)).toBe('2026-12-09')
    expect(parseDate('השמאות ביום חמישי 10:00', TUE)).toBe('2026-12-10')
    expect(parseDate('שלישי', TUE)).toBe('2026-12-15') // לא היום עצמו — הבא
    expect(parseDate('בעוד 3 ימים', TUE)).toBe('2026-12-11')
    expect(parseDate('בוצע', TUE)).toBeNull()
  })
  it('השבוע: ראשון עד שבת', () => expect(weekOf(TUE)).toEqual({ from: SUN, to: '2026-12-12' }))
})

describe('התשובה של איש הצוות', () => {
  it('שורות ממוספרות', () => {
    expect(parseAnswers('1 השמאות ביום חמישי 10:00\n2. בוצע\n3) עוד לא', 3)).toEqual([{ n: 1, text: 'השמאות ביום חמישי 10:00' }, { n: 2, text: 'בוצע' }, { n: 3, text: 'עוד לא' }])
  })
  it('כמה באותה שורה', () => expect(parseAnswers('1 כן; 2 15/12', 2)).toEqual([{ n: 1, text: 'כן' }, { n: 2, text: '15/12' }]))
  it('מספר שלא קיים — לא נלקח', () => expect(parseAnswers('5 בוצע', 2)).toBeNull())
  it('שאלה אחת — כל תשובה; "תודה" — לא', () => {
    expect(parseAnswers('השמאי מגיע מחר', 1)).toEqual([{ n: 1, text: 'השמאי מגיע מחר' }])
    expect(parseAnswers('תודה!', 1)).toBeNull()
    expect(parseAnswers('👍', 1)).toBeNull()
  })
  it('"הכל בוצע" — לכולן; טקסט חופשי לכמה שאלות — לא תשובה', () => {
    expect(parseAnswers('הכל בוצע', 2)).toEqual([{ n: 1, text: 'בוצע' }, { n: 2, text: 'בוצע' }])
    expect(parseAnswers('אני בפגישה, אחזור', 3)).toBeNull()
  })
})

describe('מה עושים עם התשובה', () => {
  it('משימה: בוצע סוגר, תאריך מזיז, אחרת הערה', () => {
    expect(taskVerdict('בוצע, השמאי היה', TUE)).toEqual({ act: 'done' })
    expect(taskVerdict('השמאות ביום חמישי', TUE)).toEqual({ act: 'move', date: '2026-12-10' })
    expect(taskVerdict('מחכה לתשובה מהבנק', TUE)).toEqual({ act: 'note' })
  })
  it('גבייה: כן / תאריך / לא', () => {
    expect(collVerdict('כן', TUE)).toEqual({ act: 'confirm' })
    expect(collVerdict('דחה ל-15/12', TUE)).toEqual({ act: 'move', date: '2026-12-15' })
    expect(collVerdict('15/12', TUE)).toEqual({ act: 'move', date: '2026-12-15' })
    expect(collVerdict('לא, הלקוח ביקש לדחות בלי תאריך', TUE)).toEqual({ act: 'no' })
    expect(collVerdict('צריך לדבר איתו', TUE)).toEqual({ act: 'note' })
  })
  it('השורה ביומן הלקוח', () => {
    expect(logText('ניסים', TUE, { kind: 'task', what: 'תיאום שמאי', date: null }, 'השמאות ביום חמישי', 'המשימה הועברה ל-10/12'))
      .toBe('📲 עדכון אחרון מניסים בוואטסאפ · 08/12 — תיאום שמאי: השמאות ביום חמישי (המשימה הועברה ל-10/12)')
  })
})

describe('מתי שולחים', () => {
  const cfg = officeCfg({})
  it('סוף יום: א׳–ה׳ בחלון של שעתיים מ-17:00', () => {
    expect(dueNow(cfg, TUE, '17:15').eod).toBe(true)
    expect(dueNow(cfg, TUE, '16:59').eod).toBe(false)
    expect(dueNow(cfg, TUE, '19:00').eod).toBe(false)
    expect(dueNow(cfg, '2026-12-11', '17:15').eod).toBe(false) // שישי
  })
  it('גבייה: ראשון = כל השבוע, שאר הימים = מחר–מחרתיים; שבת — לא', () => {
    expect(dueNow(cfg, SUN, '08:30').coll).toBe('week')
    expect(dueNow(cfg, TUE, '09:00').coll).toBe('soon')
    expect(dueNow(cfg, '2026-12-12', '09:00').coll).toBeNull()
    expect(dueNow(officeCfg({ on: false }), TUE, '17:15')).toEqual({ eod: false, coll: null })
  })
  it('גבייה לשאלה: מה שנענה לא חוזר; נשאל בראשון ולא נענה — נשאל שוב יום–יומיים לפני, פעם אחת', () => {
    const R = [{ id: 'a', date: '2026-12-09' }, { id: 'b', date: '2026-12-10', ask: { date: '2026-12-10', week: true } }, { id: 'c', date: '2026-12-10', ask: { date: '2026-12-10', answered: true } },
      { id: 'd', date: '2026-12-10', ask: { date: '2026-12-10', week: true, soon: true } }, { id: 'e', date: '2026-12-20' }, { id: 'f', date: '2026-12-10', ask: { date: '2026-12-03', answered: true } }]
    expect(collDue(R, 'week', SUN).map((x) => x.id)).toEqual(['a', 'f'])
    expect(collDue(R, 'soon', TUE).map((x) => x.id)).toEqual(['a', 'b', 'f'])
  })
})

describe('הטקסטים והצוות', () => {
  it('ההודעה של סוף היום', () => {
    const t = eodText('ניסים', [{ n: 1, kind: 'task', name: 'משה כהן', what: 'תיאום שמאי', date: '2026-12-07' }])
    expect(t).toContain('ניסים, סיכום יום'); expect(t).toContain('1. משה כהן — תיאום שמאי (מ-07/12)'); expect(t).toContain('בוצע')
  })
  it('כל אנשי הצוות עם טלפון — פעם אחת לכל אחד', () => {
    expect(staffAll({ ownerPhone: '+972501111111', notifyPhones: { nissim: '0502222222' }, users: [{ resp: 'nissim', label: 'ניסים', phone: '0509999999' }, { username: 'Hadas', label: 'הדס', phone: '050-3333333' }, { username: 'x', label: 'בלי' }] }))
      .toEqual([{ key: 'dan', label: 'דן', phone: '0501111111' }, { key: 'nissim', label: 'ניסים', phone: '0502222222' }, { key: 'hadas', label: 'הדס', phone: '0503333333' }])
  })
})

describe('שמאות מהתשובה', () => {
  it('שעה', () => { expect(parseTime('השמאות ביום חמישי 10:00')).toBe('10:00'); expect(parseTime('ב-9:30 בבוקר')).toBe('09:30'); expect(parseTime('10/12')).toBeNull() })
  it('משימת שמאות לפי המפתח', () => { expect(isApprTask('c1:apprPre')).toBe(true); expect(isApprTask('c1:apprVisit')).toBe(true); expect(isApprTask('c1:docs')).toBe(false); expect(isApprTask(null)).toBe(false) })
})
