import { describe, expect, it } from 'vitest'
import { sendSlng, PermanentSendError } from '@/lib/outbox/slng'

describe('SLNG — נוסח חופשי (קוד כניסה)', () => {
  it('ב-API: הנוסח והכותרת שנשלחו, בלי קישור חתימה', async () => {
    let body: Record<string, unknown> = {}
    const f = (async (_u: string, o: { body: string }) => { body = JSON.parse(o.body); return new Response(JSON.stringify({ Status: true, GeneralGUID: 'x' })) }) as unknown as typeof fetch
    await sendSlng({ mode: 'api', url: 'https://slng5.com/x', user: 'u', password: 'p', from: '0500000000' }, { name: 'אביב', phone: '0541234567', link: '', title: 'הר-אל השקעות · קוד כניסה', text: 'קוד: 123456' }, f)
    expect(body.MsgBody).toBe('קוד: 123456'); expect(body.MsgName).toBe('הר-אל השקעות · קוד כניסה')
  })
  it('בטופס (נוסח קבוע) — שגיאה קבועה, בלי ניסיון חוזר', async () => {
    await expect(sendSlng({ mode: 'form', url: 'https://x.y/f', fName: 'a', fPhone: 'b', fLink: 'c' }, { name: 'א', phone: '0541234567', link: '', text: 'קוד' })).rejects.toBeInstanceOf(PermanentSendError)
  })
})
