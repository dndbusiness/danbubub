import { describe, expect, it } from 'vitest'
import { csvRows, fromRecordUrl, parseCallsExport, repByName, wallEpoch } from '@/lib/rules/voicenter-export'
import { parseCdr } from '@/lib/rules/voicenter-cdr'

/* קובץ סינתטי במבנה של Calls.csv מהפורטל — מספרים מומצאים */
const H = 'מועד השיחה,לתשלום ₪,סוג,קו,מזהה מתקשר,יעד,קידומת,הקלטה,משך שיחה,'
const REC = 'https://example-recs.s3.amazonaws.com/Records/vc1/1/24-Dec-2026/2026122412141903045b33e1d12b0aed-vc1-AbC-972500000001.mp3.111.enc'
const CSV = [H,
  `24/12/2026 12:14:20,0,Extension Outgoing,100001,0500000099 (נציג בדיקה),0500000099,IL,${REC},00:02:41,`,
  '24/12/2026 12:08:02,0,Extension Outgoing,100002,0500000099 (נציג בדיקה),0500000099,IL,,00:00:00,',
  '24/12/2026 10:00:00,0,Incoming Call,100003,0500000002,0500000099,IL,,00:01:05,',
  'לא תאריך,0,Extension Outgoing,100004,x,y,IL,,00:00:00,', ''].join('\r\n')

describe('voicenter calls export', () => {
  it('csv + wall clock + record file name', () => {
    expect(csvRows('a,"b,c"\n"d""e",f\n')).toEqual([['a', 'b,c'], ['d"e', 'f']])
    expect(wallEpoch('24/12/2026 12:14:20')).toBe(Date.UTC(2026, 11, 24, 12, 14, 20) / 1000)
    expect(fromRecordUrl(REC)).toEqual({ ivr: '2026122412141903045b33e1d12b0aed', phone: '0500000001' })
  })
  it('rows → CDR bodies the regular parser accepts', () => {
    const { calls, error } = parseCallsExport(CSV)
    expect(error).toBeUndefined()
    expect(calls).toHaveLength(4)
    const [a, b, c, d] = calls
    expect(a!.customer).toBe('0500000001')
    expect(a!.answered).toBe(true)
    expect(a!.rep).toBe('נציג בדיקה')
    const p = parseCdr(a!.body, new Date('2026-12-24T12:00:00Z'))
    if ('error' in p) throw new Error(p.error)
    expect(p.ivr).toBe('2026122412141903045b33e1d12b0aed')
    expect(p.dir).toBe('out')
    expect(p.customer).toBe('0500000001')
    expect(p.at).toBe('2026-12-24T10:14:20.000Z') /* 12:14 שעון ישראל בחורף = 10:14 UTC */
    expect(p.talkSec).toBe(161)
    expect(p.record).toBe('') /* .enc — לא מתנגן, נשמר רק כאסמכתה */
    expect(b!.customer).toBe('') /* לא נענתה ובלי הקלטה — היעד בקובץ הוא המספר של העובד */
    expect(b!.body.ivruniqueid).toBe('vcx-100002')
    expect(c!.body.direction).toBe('incoming')
    expect(c!.customer).toBe('0500000002')
    expect(d!.bad).toBeTruthy()
  })
  it('not the calls file → explained', () => {
    expect(parseCallsExport('משתמש,מחלקה,סך כל השיחות\nא,ב,1').error).toMatch(/לא קובץ השיחות/)
  })
  it('rep by name only when unique', () => {
    const users = [{ key: 'rami', names: ['רמי', 'rami'] }, { key: 'nissim', names: ['ניסים'] }]
    expect(repByName('רמי SP', users)).toBe('rami')
    expect(repByName('ניסים פיננסים', users)).toBe('nissim')
    expect(repByName('Admin User', users)).toBeNull()
    expect(repByName('רמי ניסים', users)).toBeNull()
  })
})
