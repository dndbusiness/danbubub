import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const html = readFileSync('crm/harel-crm.html', 'utf8')
const call = (() => { const a = html.indexOf('/* ══ שיחות חזרה מתואמות (דן 04/11)'), b = html.indexOf('/* ══ סוף שיחות חזרה — פונקציות טהורות ══ */')
  return new Function(html.slice(a, b) + '; return { alarmStage, isAlarmTask, callAlertStage };')() as any })()
const bal = (() => { const am = html.match(/const addMonths = [^\n]+/)![0], a = html.indexOf('/* ══ בלונים — פונקציות טהורות'), b = html.indexOf('/* ══ סוף בלונים ══ */')
  return new Function('const REFI_MONTHS_BEFORE = 3;\n' + am + '\n' + html.slice(a, b) + '; return { balloonRows };')() as any })()

describe('שעון מעורר במשימה (דן 2/12)', () => {
  it('בשעה עצמה, ועד חצי שעה אחרי', () => {
    expect(call.alarmStage('2026-12-02T10:00', '2026-12-02T09:59')).toBe(null)
    expect(call.alarmStage('2026-12-02T10:00', '2026-12-02T10:00')).toBe(0)
    expect(call.alarmStage('2026-12-02T10:00', '2026-12-02T10:29')).toBe(0)
    expect(call.alarmStage('2026-12-02T10:00', '2026-12-02T10:31')).toBe(null)
  })
  it('התראה מראש: 10 דקות לפני → 10, ואז בשעה → 0', () => {
    expect(call.alarmStage('2026-12-02T10:00', '2026-12-02T09:49', 10)).toBe(null)
    expect(call.alarmStage('2026-12-02T10:00', '2026-12-02T09:50', 10)).toBe(10)
    expect(call.alarmStage('2026-12-02T10:00', '2026-12-02T10:00', 10)).toBe(0)
  })
  it('רק משימה עם alarm + תאריך + שעה; שיחה חוזרת נשארת עם ההתראות שלה', () => {
    expect(call.isAlarmTask({ alarm: true, due: '2026-12-02', time: '10:00' })).toBe(true)
    expect(call.isAlarmTask({ alarm: true, due: '2026-12-02' })).toBe(false)
    expect(call.isAlarmTask({ alarm: true, due: '2026-12-02', time: '10:00', kind: 'call', leadId: 'l1' })).toBe(false)
    expect(call.callAlertStage('2026-12-02T10:00', '2026-12-02T09:52')).toBe(10)
  })
})

describe('בלונים (דן 2/12)', () => {
  const c = (id: string, subs: any[], extra = {}) => ({ id, name: id, division: 'finance', submissions: subs, ...extra })
  const sub = (o: any) => ({ bank: 'גוף', status: 'executed', balloon: true, amount: 500000, ...o })
  it('מצבים: הגיע הזמן (3 חודשים לפני) · הסתיים · בקרוב · בתוקף · חסר · טופל', () => {
    const rows = bal.balloonRows([
      c('due', [sub({ transferredAt: '2025-12-01', months: 13 })]),        // סוף 1/1/27 → תזכורת מ-1/10/26
      c('past', [sub({ transferredAt: '2025-01-01', months: 12 })]),       // הסתיים 1/1/26
      c('soon', [sub({ transferredAt: '2026-01-01', months: 18 })]),       // סוף 1/7/27, תזכורת 1/4/27 — בחצי השנה
      c('later', [sub({ transferredAt: '2026-06-01', months: 36 })]),
      c('missing', [sub({ transferredAt: null, months: 12 })]),
      c('done', [sub({ transferredAt: '2025-12-01', months: 13 })], { refi: { 0: { done: true } } }),
      c('nobal', [sub({ transferredAt: '2025-12-01', months: 13, balloon: false })]),
      c('notexec', [sub({ status: 'submitted', transferredAt: '2025-12-01', months: 13 })]),
      c('re', [sub({ transferredAt: '2025-12-01', months: 13 })], { division: 'realestate' }),
    ], '2026-12-02')
    expect(rows.map((r: any) => r.c.id + ':' + r.state)).toEqual(['due:due', 'past:past', 'missing:missing', 'soon:soon', 'later:later', 'done:done'])
    expect(rows[0]).toMatchObject({ end: '2027-01-01', from: '2026-10-01', left: 1, amount: 500000 })
  })
})
