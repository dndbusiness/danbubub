import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

/** דוח שעות (דן 30/11): המערכת לא מוציאה לבד · מה-30 לחודש העובד מסביר כל יציאה · שינוי ידני — אושר ע״י דן. אותו קוד שרץ במסך */
const html = readFileSync('crm/harel-crm.html', 'utf8')
const a0 = html.indexOf('/* ══ נוכחות — כללים טהורים'), b0 = html.indexOf('/* ══ סוף כללי נוכחות ══ */')
const a1 = html.indexOf('/* ══ דוח שעות — יציאות, הסברים'), b1 = html.indexOf('/* ══ סוף דוח שעות — יציאות והסברים ══ */')
const F = new Function(html.slice(a0, b0) + html.slice(a1, b1) + '; return { attDue, attExceptions, attExText, attPendingWhy, attFixText, attLastDay };')() as any

const iso = (d: string, hm: string) => new Date(Date.parse(`${d}T${hm}:00+02:00`)).toISOString() // שעון חורף
const doc = (date: string, over: any = {}) => ({ id: 'eden_' + date, key: 'eden', label: 'עדן', date, in: { at: iso(date, '09:00'), place: 'office' }, out: { at: iso(date, '17:00') }, lastActive: iso(date, '17:00'), ...over })

describe('מתי ההסבר חובה', () => {
  it('החודש הנוכחי — מה-30; בחודש קצר — מהיום האחרון; חודש שעבר — תמיד', () => {
    expect([F.attDue('2026-11', '2026-11-29'), F.attDue('2026-11', '2026-11-30'), F.attDue('2026-10', '2026-11-01')]).toEqual([false, true, true])
    expect(F.attLastDay('2027-02')).toBe(28)
    expect([F.attDue('2027-02', '2027-02-27'), F.attDue('2027-02', '2027-02-28')]).toEqual([false, true])
    expect(F.attDue('2026-12', '2026-11-30')).toBe(false)
  })
})

describe('יציאות וימים בלי יציאה', () => {
  it('יציאה שחזרה, יציאה בלי חזרה, יום בלי רישום יציאה', () => {
    const A = doc('2026-11-10', { aways: [{ from: iso('2026-11-10', '11:00'), back: iso('2026-11-10', '11:40') }], awayAt: iso('2026-11-10', '15:00'), out: null, lastActive: iso('2026-11-10', '16:20') })
    const X = F.attExceptions(A, '2026-11-30')
    expect(X.map((x: any) => [x.kind, F.attExText(x)])).toEqual([
      ['away', 'יצא/ה מהמשרד ב-11:00, חזר/ה ב-11:40'], ['away', 'יצא/ה מהמשרד ב-15:00 ולא חזר/ה'], ['noout', 'לא נרשמה יציאה (פעילות אחרונה 16:20)']])
  })
  it('עבודה מהבית שאושרה — לא דורשת הסבר; היום (עוד לא נגמר) — לא "בלי יציאה"', () => {
    expect(F.attExceptions(doc('2026-11-10', { awayAt: iso('2026-11-10', '10:00'), home: { status: 'approved' } }), '2026-11-30')).toEqual([])
    expect(F.attExceptions(doc('2026-11-30', { out: null }), '2026-11-30')).toEqual([])
  })
  it('יציאה אוטומטית ישנה בסוף יום (לפני השינוי) — נחשבת "לא נרשמה יציאה"', () => {
    expect(F.attExceptions(doc('2026-11-03', { out: { at: iso('2026-11-03', '18:00'), auto: true, reason: 'eod' } }), '2026-11-30').map((x: any) => x.kind)).toEqual(['noout'])
  })
  it('מה שמחכה להסבר: רק בחודשים שכבר נדרשים, ובלי מה שכבר הוסבר', () => {
    const k = 'away@' + iso('2026-11-10', '11:00')
    const docs = [doc('2026-11-10', { aways: [{ from: iso('2026-11-10', '11:00'), back: iso('2026-11-10', '11:30') }], whys: { [k]: { text: 'פגישה אצל לקוח' } } }),
      doc('2026-11-12', { out: null, lastActive: iso('2026-11-12', '17:10') }), doc('2026-10-20', { awayAt: iso('2026-10-20', '12:00') }), { ...doc('2026-11-13', { out: null }), key: 'other' }]
    expect(F.attPendingWhy(docs, 'eden', '2026-11-29').map((x: any) => x.date)).toEqual(['2026-10-20'])
    expect(F.attPendingWhy(docs, 'eden', '2026-11-30').map((x: any) => x.date)).toEqual(['2026-10-20', '2026-11-12'])
    expect(F.attPendingWhy(docs, 'eden', '2026-11-15', true).map((x: any) => x.date)).toEqual(['2026-10-20', '2026-11-12'])
  })
})

describe('שינוי ידני בדוח', () => {
  const name = (k: string) => ({ dan: 'דן', eden: 'עדן' } as any)[k] || k
  it('תיקון של דן, תיקון לבקשת העובד, יום שנוסף', () => {
    const d = '2026-11-12'
    expect(F.attFixText({ by: 'dan', was: { in: iso(d, '09:00'), out: null }, now: { in: iso(d, '09:00'), out: iso(d, '17:30') }, why: 'שכח לצאת' }, name)).toBe('שינוי ידני: יציאה מ-— ל-17:30 (שכח לצאת) — אושר ע״י דן')
    expect(F.attFixText({ by: 'dan', req: 'eden', was: { in: iso(d, '09:00'), out: null }, now: { in: iso(d, '08:30'), out: iso(d, '17:00') } }, name)).toBe('שינוי ידני לבקשת עדן: כניסה מ-09:00 ל-08:30, יציאה מ-— ל-17:00 — אושר ע״י דן')
    expect(F.attFixText({ by: 'dan', added: true, was: {}, now: { in: iso(d, '09:00'), out: iso(d, '17:00') }, why: 'דיווח בטלפון' }, name)).toBe('שינוי ידני: יום שנוסף ידנית 09:00–17:00 (דיווח בטלפון) — אושר ע״י דן')
    expect(F.attFixText({ by: 'dan', was: {} }, name)).toBe('שינוי ידני: שעות — אושר ע״י דן')
  })
})
