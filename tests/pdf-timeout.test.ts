import { describe, expect, it } from 'vitest'
import { withTimeout } from '@/lib/pdf'

describe('withTimeout — שלב שנתקע לא עוצר את הג׳וב (דן 18/12)', () => {
  it('מחזיר את התוצאה כשהשלב מסתיים בזמן', async () => {
    await expect(withTimeout(Promise.resolve(7), 50, 'x')).resolves.toBe(7)
  })
  it('נכשל עם הסבר כשהשלב לא מסתיים', async () => {
    await expect(withTimeout(new Promise(() => {}), 20, 'הפעלת הדפדפן')).rejects.toThrow('הפעלת הדפדפן')
  })
  it('שגיאה של השלב עוברת כמו שהיא', async () => {
    await expect(withTimeout(Promise.reject(new Error('boom')), 50, 'x')).rejects.toThrow('boom')
  })
})
