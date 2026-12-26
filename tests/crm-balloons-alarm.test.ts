import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const html = readFileSync('crm/harel-crm.html', 'utf8')
const call = (() => { const a = html.indexOf('/* ══ שיחות חזרה מתואמות (דן 04/11)'), b = html.indexOf('/* ══ סוף שיחות חזרה — פונקציות טהורות ══ */')
  return new Function(html.slice(a, b) + '; return { alarmStage, isAlarmTask, callAlertStage };')() as any })()
const bal = (() => { const am = html.match(/const addMonths = [^\n]+/)![0], a = html.indexOf('/* ══ בלונים — פונקציות טהורות'), b = html.indexOf('/* ══ סוף בלונים ══ */')
  const mp = html.match(/const MORTGAGE_PRODUCTS = [^\n]+/)![0]
  return new Function('const REFI_MONTHS_BEFORE = 3;\n' + am + '\n' + mp + '\n' + html.slice(a, b) + '; return { balloonRows, balloonAsk, balloonHot, balloonMortgage };')() as any })()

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

describe('בלון בסיום תיק (דן 26/12)', () => {
  const t0 = '2026-12-26'
  it('נשאל רק בתיק משכנתא / נדל״ן שהסתיים ועוד לא נענה', () => {
    expect(bal.balloonAsk({ id: 'a', status: 'won', product: 'new_mortgage' })).toBe(true)
    expect(bal.balloonAsk({ id: 'a', status: 'won', division: 'realestate' })).toBe(true)
    expect(bal.balloonAsk({ id: 'a', status: 'open', product: 'new_mortgage' })).toBe(false)
    expect(bal.balloonAsk({ id: 'a', status: 'won', product: 'private_loan' })).toBe(false)
    expect(bal.balloonAsk({ id: 'a', status: 'won', product: 'new_mortgage', balloonQ: { ans: 'no' } })).toBe(false)
  })
  it('ליד חם רק כשהגיע מועד התזכורת ולא טופל', () => {
    const c = (q: any) => ({ id: 'a', status: 'won', product: 'new_mortgage', balloonQ: q })
    expect(bal.balloonHot(c({ ans: 'yes', remindAt: '2026-12-20' }), t0)).toBe(true)
    expect(bal.balloonHot(c({ ans: 'yes', remindAt: '2027-03-01' }), t0)).toBe(false)
    expect(bal.balloonHot(c({ ans: 'yes' }), t0)).toBe(false)
    expect(bal.balloonHot(c({ ans: 'yes', remindAt: '2026-12-20', done: true }), t0)).toBe(false)
    expect(bal.balloonHot(c({ ans: 'no', remindAt: '2026-12-20' }), t0)).toBe(false)
  })
  it('מופיע במסך הבלונים — גם בנדל״ן: חסר מועד / הגיע הזמן / בקרוב / טופל', () => {
    const mk = (id: string, q: any, division = 'finance') => ({ id, name: id, division, status: 'won', product: 'new_mortgage', balloonQ: { ans: 'yes', at: '2026-01-01T10:00:00Z', ...q } })
    const rows = bal.balloonRows([mk('m', {}), mk('d', { remindAt: '2026-12-01' }, 'realestate'), mk('s', { remindAt: '2027-03-01' }), mk('x', { remindAt: '2026-01-01', done: true }), { id: 'n', status: 'won', balloonQ: { ans: 'no' } }], t0)
    const st = Object.fromEntries(rows.filter((r: any) => r.q).map((r: any) => [r.c.id, r.state]))
    expect(st).toEqual({ m: 'missing', d: 'due', s: 'soon', x: 'done' })
    expect(rows.find((r: any) => r.c.id === 'm').start).toBe('2026-01-01')
  })
})
