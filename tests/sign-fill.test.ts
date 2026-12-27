import { describe, expect, it } from 'vitest'
import { signFillSuggest } from '@/lib/rules/sign-fill'

/** ע23 (27/12): מהטופס החתום לכרטיס — רק לשדה ריק. נתונים סינתטיים. */
const P = (o: Partial<Parameters<typeof signFillSuggest>[1][number]>) => ({ order: 1, title: 'הסכם', signedAt: '2026-12-20T10:00:00Z', ...o })
describe('signFillSuggest', () => {
  it('רק לשדות ריקים בכרטיס — שדה מלא לא מוצע (לא דורסים)', () => {
    const s = signFillSuggest({ idNumber: '', email: 'old@x.co', address: null }, [P({ idNumber: '000000018', email: 'new@x.co', address: 'רחוב לדוגמה 1' })])
    expect(s.map((x) => [x.field, x.value])).toEqual([['idNumber', '000000018'], ['address', 'רחוב לדוגמה 1']])
  })
  it('ת״ז לא תקינה / מייל לא תקין / כתובת קצרה — לא מוצעים', () => {
    expect(signFillSuggest({}, [P({ idNumber: '123456789', email: 'not-an-email', address: 'א' })])).toEqual([])
  })
  it('חותם 2 = בן/בת הזוג · מהחתימה האחרונה לכל שדה', () => {
    const s = signFillSuggest({}, [P({ order: 2, idNumber: '000000026', email: 'B@X.CO' }), P({ idNumber: '000000018', signedAt: '2026-12-01T10:00:00Z' }), P({ idNumber: '000000034', signedAt: '2026-12-25T10:00:00Z' })])
    expect(s.find((x) => x.field === 'idNumber')?.value).toBe('000000034')
    expect(s.find((x) => x.field === 'spouseId')?.value).toBe('000000026')
    expect(s.find((x) => x.field === 'spouseEmail')?.value).toBe('b@x.co')
  })
  it('בלי כרטיס — אין הצעות', () => { expect(signFillSuggest(null, [P({ idNumber: '000000018' })])).toEqual([]) })
})
