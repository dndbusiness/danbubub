import { describe, expect, it } from 'vitest'
import { noMoney, waInternalFor } from '@/lib/rules/wa-docs'
import { staffHasMoney } from '@/lib/crm/auth'

/** דן 13/12: "הדס לא תהיה חשופה לכלל הנתונים — רק דברים טכניים, בלי כספים, בוואטסאפ" */
const S = { ownerPhone: '0500000001', notifyPhones: { nissim: '052-000-0002', hadas: '0530000003' }, users: [{ username: 'hadas', resp: 'hadas', label: 'הדס' }, { username: 'nissim', resp: 'nissim', label: 'ניסים' }] }

describe('שיחות פנימיות בוואטסאפ', () => {
  it('השיחה עם דן / ניסים — פנימית להדס; השיחה שלה ושל לקוח — לא', () => {
    expect(waInternalFor(S, { phone: '972500000001' }, 'hadas')).toBe(true)
    expect(waInternalFor(S, { phone: '+972 52-000-0002' }, 'hadas')).toBe(true)
    expect(waInternalFor(S, { phone: '972530000003' }, 'hadas')).toBe(false)
    expect(waInternalFor(S, { phone: '972541234567' }, 'hadas')).toBe(false)
    expect(waInternalFor(S, { phone: '972541234567', staff: 'dan' }, 'hadas')).toBe(true)
  })
})
describe('בלי סכומים', () => {
  it('₪ לפני / אחרי, ש״ח, אלף — מוחלפים; תאריכים ומספרי משימה נשארים', () => {
    expect(noMoney('לגבות 15,000 ₪ מכהן עד 14/12')).toBe('לגבות [סכום] מכהן עד 14/12')
    expect(noMoney('שכ״ט ₪12,500 · יתרה 3000 ש״ח · 40 אלף ₪')).toBe('שכ״ט [סכום] · יתרה [סכום] · [סכום]')
    expect(noMoney('3 - להתקשר לבנק לאומי')).toBe('3 - להתקשר לבנק לאומי')
  })
})
describe('גישה לכספים', () => {
  it('דן ושותף — כן; הדס (מנהלת) — לא, אלא אם דן פתח לה', () => {
    expect(staffHasMoney(S as never, 'dan')).toBe(true)
    expect(staffHasMoney(S as never, 'nissim')).toBe(true)
    expect(staffHasMoney(S as never, 'hadas')).toBe(false)
    expect(staffHasMoney({ users: [{ username: 'hadas', resp: 'hadas', perms: { money: true } }] } as never, 'hadas')).toBe(true)
  })
})
