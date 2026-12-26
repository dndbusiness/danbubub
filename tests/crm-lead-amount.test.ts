import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

/** דן 26/12: עמודת "הלוואה מבוקשת" בטבלת הלידים → הסכום בליד. אותו קוד שרץ במסך. ערכים בפורמט של הטבלה, בלי נתוני לקוחות. */
const html = readFileSync('crm/harel-crm.html', 'utf8')
const a = html.indexOf('/* ══ סכום מבוקש מהטבלה — טהור'), b = html.indexOf('/* ══ סוף סכום מבוקש מהטבלה ══ */')
const F = new Function(html.slice(a, b) + '; return { parseReqAmt, REQ_AMT_HEAD };')() as any

describe('סכום מבוקש מהטבלה', () => {
  it('מספר', () => expect(F.parseReqAmt('350000')).toEqual({ amount: 350000, max: null, text: '350000' }))
  it('טווח באלפים', () => {
    expect(F.parseReqAmt('300-600 אלף ₪')).toEqual({ amount: 300000, max: 600000, text: '300-600 אלף ₪' })
    expect(F.parseReqAmt('150-300_אלף_ש"ח')).toMatchObject({ amount: 150000, max: 300000, text: '150-300 אלף ש"ח' })
  })
  it('"מעל"', () => {
    expect(F.parseReqAmt('מעל 600 אלף  ₪')).toMatchObject({ amount: 600000, max: null })
    expect(F.parseReqAmt('מעל_600,000_ש"ח')).toMatchObject({ amount: 600000, max: null })
  })
  it('ריק / בלי מספר', () => {
    expect(F.parseReqAmt('')).toBeNull()
    expect(F.parseReqAmt('לא יודע')).toEqual({ amount: null, max: null, text: 'לא יודע' })
  })
  it('הכותרת מזוהה, "הערות" לא', () => {
    expect(F.REQ_AMT_HEAD.test('הלוואה מבוקשת')).toBe(true)
    expect(F.REQ_AMT_HEAD.test('סכום מבוקש')).toBe(true)
    expect(F.REQ_AMT_HEAD.test('הערות')).toBe(false)
  })
})
