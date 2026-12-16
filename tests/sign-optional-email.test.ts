import { describe, expect, it } from 'vitest'
import { renderAgreement, requiredFields } from '../lib/rules/sign'

/* דן 17/12: "שלא יהיה חייב מייל בהחתמה" — {{client_email}} תמיד רשות */
describe('מייל הלקוח בהסכם — רשות', () => {
  const t = 'בין: {{client_name}}, טל׳ {{client_phone}}, דוא"ל {{client_email}}'
  it('לא בשדות החובה', () => expect(requiredFields(t)).toEqual(['client_name', 'client_phone']))
  it('בלי מייל — "—" ולא חסר', () => {
    const r = renderAgreement(t, { client_name: 'לקוח', client_phone: '0500000000' })
    expect(r.missing).toEqual([]); expect(r.html).toContain('—')
  })
  it('שם עדיין חובה', () => expect(renderAgreement(t, { client_phone: '0500000000' }).missing).toEqual(['client_name']))
})
