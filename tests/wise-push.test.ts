import { describe, expect, it } from 'vitest'
import { ilPhone, parseWiseReply, wiseFields, wiseMissing, wisePermanent, WISE_ADD_URL } from '@/lib/rules/wise-push'
import { sendWise, wiseConfig } from '@/lib/outbox/wise'

describe('WISE — שדות המתעניין', () => {
  it('שם + נייד + מייל + ת״ז', () => {
    expect(wiseFields({ name: '  ישראל  ישראלי ', phone: '+972-52-123-4567', email: 'A@B.co.il', idNumber: '12345678' }))
      .toEqual({ name: 'ישראל ישראלי', phonenayad: '0521234567', email1: 'a@b.co.il', nameid: '012345678' })
  })
  it('בלי מייל / ת״ז תקינים — רק שם ונייד', () => {
    expect(wiseFields({ name: 'Dana Cohen דנה', phone: '0521234567', email: 'לא מייל', idNumber: '12' })).toEqual({ name: 'Dana Cohen דנה', phonenayad: '0521234567' })
  })
  it('בלי שם או בלי נייד — לא שולחים', () => {
    expect(wiseFields({ name: '', phone: '0521234567' })).toBeNull()
    expect(wiseFields({ name: 'דנה', phone: '123' })).toBeNull()
    expect(wiseMissing({ name: '', phone: '' })).toEqual(['שם', 'נייד תקין'])
  })
  it('נייד בכל הפורמטים', () => {
    expect(ilPhone('00972521234567')).toBe('0521234567')
    expect(ilPhone('521234567')).toBe('0521234567')
    expect(ilPhone('03-1234567')).toBe('031234567')
    expect(ilPhone('')).toBe('')
  })
})

describe('WISE — התשובה', () => {
  it('הצלחה לפי המדריך', () => { expect(parseWiseReply('{"error":false,"message":"success."}')).toEqual({ ok: true, message: 'success.' }) })
  it('שגיאה', () => { expect(parseWiseReply('{"error":true,"message":"invalid token"}')).toEqual({ ok: false, message: 'invalid token' }) })
  it('לא JSON / HTTP שגוי', () => {
    expect(parseWiseReply('<html>500</html>', 500).ok).toBe(false)
    expect(parseWiseReply('{"error":false,"message":"x"}', 500).ok).toBe(false)
  })
  it('מפתח שגוי — בלי ניסיון חוזר', () => {
    expect(wisePermanent('invalid token', 200)).toBe(true)
    expect(wisePermanent('timeout', 502)).toBe(false)
    expect(wisePermanent('', 401)).toBe(true)
  })
})

describe('WISE — שליחה', () => {
  it('בלי מפתח — לא מוגדר; כתובת לא https — לא מוגדר', () => {
    expect(wiseConfig({})).toBeNull()
    expect(wiseConfig({ WISE_API_TOKEN: 't', WISE_API_URL: 'http://evil.example/x' })).toBeNull()
    expect(wiseConfig({ WISE_API_TOKEN: 't' })).toEqual({ url: WISE_ADD_URL, token: 't' })
  })
  it('POST בטופס עם TOKEN בכותרת', async () => {
    let got: { url: string; init: RequestInit } | null = null
    const f = (async (url: string, init: RequestInit) => { got = { url, init }; return new Response('{"error":false,"message":"success."}') }) as unknown as typeof fetch
    const id = await sendWise({ url: WISE_ADD_URL, token: 'tok' }, { name: 'דנה', phonenayad: '0521234567', email1: 'd@x.co' }, f)
    expect(id).toBe('wise:success.')
    expect(got!.url).toBe(WISE_ADD_URL)
    expect((got!.init.headers as Record<string, string>).TOKEN).toBe('tok')
    expect((got!.init.headers as Record<string, string>)['content-type']).toBe('application/x-www-form-urlencoded')
    expect(new URLSearchParams(String(got!.init.body)).get('phonenayad')).toBe('0521234567')
  })
  it('מפתח שגוי — שגיאה קבועה', async () => {
    const f = (async () => new Response('{"error":true,"message":"Invalid token"}')) as unknown as typeof fetch
    await expect(sendWise({ url: WISE_ADD_URL, token: 'bad' }, { name: 'דנה', phonenayad: '0521234567' }, f)).rejects.toMatchObject({ permanent: true })
  })
})

import { isQuickLoan, wiseAutoSkip } from '@/lib/rules/wise-push'
describe('הלוואה מהירה בלי WISE אוטומטי (דן 28/12, ש1)', () => {
  it('פרטית לפי proc / מוצר / ctype — כמו procType', () => {
    expect(isQuickLoan({ proc: { type: 'private' } })).toBe(true)
    expect(isQuickLoan({ product: 'private_loan' })).toBe(true)
    expect(isQuickLoan({ ctype: 'פרטית' })).toBe(true)
    expect(isQuickLoan({ proc: { type: 'car' }, ctype: 'פרטית' })).toBe(false)
    expect(isQuickLoan({ product: 'car_loan', ctype: 'פרטית' })).toBe(false)
    expect(isQuickLoan({ product: 'mortgage' })).toBe(false)
    expect(isQuickLoan({})).toBe(false)
    expect(isQuickLoan(null)).toBe(false)
  })
  it('נעצר כברירת מחדל; wiseQuickSend=true מחזיר; לא-פרטית לא נעצרת', () => {
    expect(wiseAutoSkip({ product: 'private_loan' }, {})).toBe(true)
    expect(wiseAutoSkip({ product: 'private_loan' }, null)).toBe(true)
    expect(wiseAutoSkip({ product: 'private_loan' }, { wiseQuickSend: true })).toBe(false)
    expect(wiseAutoSkip({ product: 'private_loan' }, { wiseQuickSend: 'true' })).toBe(true)
    expect(wiseAutoSkip({ proc: { type: 'mortgage' } }, {})).toBe(false)
  })
})
