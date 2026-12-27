import { describe, expect, it } from 'vitest'
import { cleanAddress, cleanPrefill, needsAddress } from '@/lib/rules/sign'

/** ע27 (27/12): הלקוח ממלא ת״ז וכתובת בדף החתימה. נתונים סינתטיים. */
describe('כתובת מגורים בדף החתימה', () => {
  it('חובה — חוץ מטופס PDF שיש בו לחותם הזה שדה "כתובת החותם"', () => {
    expect(needsAddress(null, 1)).toBe(true)
    expect(needsAddress([{ signer: 1, kind: 'text', src: 'signer_email' }], 1)).toBe(true)
    expect(needsAddress([{ signer: 1, kind: 'text', src: 'signer_address' }], 1)).toBe(false)
    expect(needsAddress([{ signer: 2, kind: 'text', src: 'signer_address' }], 1)).toBe(true)
  })
  it('ריקה / קצרה = שגיאה · תקינה = נחתכת ל-200 תווים בלי תווי בקרה', () => {
    expect(cleanAddress('').error).toBe('נא למלא כתובת מגורים')
    expect(cleanAddress(' 1 ').error).toBe('נא למלא כתובת מגורים')
    const r = cleanAddress('  הרצל 1,\nעיר לדוגמה ')
    expect(r.error).toBeNull(); expect(r.address).toBe('הרצל 1, עיר לדוגמה')
    expect(cleanAddress('א'.repeat(300)).address.length).toBe(200)
  })
  it('המילוי מהתיק נשמר עם הכתובת', () => {
    expect(cleanPrefill({ name: 'דנה', address: ' רחוב לדוגמה 5 ' }).address).toBe('רחוב לדוגמה 5')
    expect(cleanPrefill({ name: 'דנה' }).address).toBeUndefined()
  })
})
