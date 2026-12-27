import { describe, expect, it } from 'vitest'
import { withDeadline } from '@/lib/db'
import { TX_LIMITS } from '@/lib/crm/store'

/* 27/12 "שמירות שנתקעות": בקשה למסד שלא חוזרת — נכשלת בזמן ולא תוקעת את השרת עד 300 שנ׳ */
describe('withDeadline', () => {
  it('תשובה בזמן — עוברת כמו שהיא', async () => {
    await expect(withDeadline(Promise.resolve(7), 1000, 't')).resolves.toBe(7)
  })
  it('שגיאה רגילה — עוברת כמו שהיא (לא db_timeout)', async () => {
    await expect(withDeadline(Promise.reject(Object.assign(new Error('x'), { code: 'other' })), 1000, 't')).rejects.toMatchObject({ code: 'other' })
  })
  it('לא חזר בזמן — db_timeout', async () => {
    const t = Date.now()
    await expect(withDeadline(new Promise(() => {}), 50, 't')).rejects.toMatchObject({ code: 'db_timeout' })
    expect(Date.now() - t).toBeLessThan(1000)
  })
})

describe('TX_LIMITS', () => {
  it('גבולות לטרנזקציית שמירה — קצרים מ-45 שנ׳ של הנתיב', () => {
    const s = (v: string) => Number(v.replace('s', ''))
    expect(s(TX_LIMITS.lock_timeout)).toBeLessThan(s(TX_LIMITS.statement_timeout))
    expect(s(TX_LIMITS.idle_in_transaction_session_timeout)).toBeLessThan(45)
  })
})
