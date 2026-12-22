import { describe, it, expect, beforeAll } from 'vitest'
import { edgeSession, staffPathAllowed } from '@/lib/gate'

/** דן 22/12: מערכת הכספים רק לדן — ה-middleware מזהה את הכניסה האישית (אותה עוגייה חתומה כמו ב-CRM) */
describe('finance only for the owner', () => {
  beforeAll(() => { process.env.SECRETS_KEY = 'test-secret' })
  it('edge check reads the same signed cookie as the CRM', async () => {
    const { encodeSession } = await import('@/lib/crm/auth')
    const now = Date.now(), staff = encodeSession({ k: 'rami', r: 'center', d: ['finance'], l: 'רמי', e: now + 1e6 })
    expect(await edgeSession(staff, 'test-secret', now)).toEqual({ k: 'rami', r: 'center' })
    expect(await edgeSession(encodeSession({ k: 'dan', r: 'owner', d: [], l: 'דן', e: now + 1e6 }), 'test-secret', now)).toEqual({ k: 'dan', r: 'owner' })
    expect(await edgeSession(staff, 'other', now)).toBeNull()
    const [p, sig] = staff.split('.'), forged = Buffer.from(JSON.stringify({ k: 'rami', r: 'owner', e: now + 1e6 })).toString('base64url')
    expect(await edgeSession(forged + '.' + sig, 'test-secret', now)).toBeNull()
    expect(await edgeSession(p + '.' + sig, 'test-secret', now + 2e6)).toBeNull()
    expect(await edgeSession('', 'test-secret')).toBeNull()
  })
  it('staff reach only what the CRM needs', () => {
    for (const p of ['/api/crm/write', '/api/sign/library', '/api/voicenter/call', '/api/files/x', '/api/whatsapp/send']) expect(staffPathAllowed(p)).toBe(true)
    for (const p of ['/api/tx', '/api/reports/pnl', '/api/vat', '/api/setup', '/api/crmx', '/', '/pnl']) expect(staffPathAllowed(p)).toBe(false)
  })
  it('logins last 30 days', async () => {
    expect((await import('@/lib/crm/auth')).SESSION_DAYS).toBe(30)
  })
})
