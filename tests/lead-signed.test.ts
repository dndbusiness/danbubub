import { describe, expect, it } from 'vitest'
import { clientFromSignedLead, signedFee, signedProduct } from '@/lib/rules/lead-signed'

/* דן 17/12: "אם מסמך נחתם — הלקוח מועבר ישירות ללקוחות. השכ״ט לפי הטופס: סכום מבוקש ואחוז / סכום קבוע → השכ״ט הצפוי" */
describe('ליד שחתם → לקוח עם השכ״ט שנחתם', () => {
  it('אחוז מהסכום המבוקש', () => {
    expect(signedFee({ amount: 80000, feeMode: 'pct', feePct: 10 })).toMatchObject({ fee: 8000, feePct: 0.1, feeFixed: null, baseAmount: 80000 })
  })
  it('סכום קבוע', () => {
    expect(signedFee({ amount: 150000, feeMode: 'fixed', feeFixed: 6500 })).toMatchObject({ fee: 6500, feePct: null, feeFixed: 6500, baseAmount: 150000 })
  })
  it('אחוז בלי סכום — 0, לא ממציאים', () => {
    expect(signedFee({ feeMode: 'pct', feePct: 8 }).fee).toBe(0)
  })
  it('סוג: מההסכם (💳 פרטית / 🚗 רכב), אחרת מהליד / מ"הכר את הלקוח"', () => {
    expect(signedProduct({ ctype: 'נכסים' }, { ctype: 'פרטית' }).product).toBe('private_loan')
    expect(signedProduct({ ctype: 'רכב' }, null).product).toBe('car_loan')
    expect(signedProduct({}, null, 'business').product).toBe('business_nonbank')
  })
  it('פרטית: לקוח בציר הקצר, שלב "העברה לגורם המממן", שכ״ט צפוי, בלי "הכר את הלקוח"', () => {
    const c = clientFromSignedLead({ id: 'L1', name: 'יוסי', phone: '050', ctype: 'פרטית', resp: 'rami' }, { amount: 80000, feeMode: 'pct', feePct: 10, ctype: 'פרטית' },
      { envId: 'E1', signedAt: '2026-12-17T08:00:00Z', title: 'הסכם הלוואה פרטית', at: '2026-12-17T08:01:00Z', addDays3: '2026-12-20' })
    expect(c).toMatchObject({ id: 'L1', leadId: 'L1', product: 'private_loan', stage: 'signed_collecting_docs', fee: 8000, feePct: 0.1, baseAmount: 80000, agreementStatus: 'signed', agreementSignId: 'E1', resp: 'rami', convertPending: true })
    expect(c.proc).toMatchObject({ type: 'private', step: 'submit' })
    expect(String((c.log as { text: string }[])[0]!.text)).toMatch(/בלי "הכר את הלקוח"/)
  })
  it('משכנתא: לתפעול אצל הדס, איסוף מסמכים; בלי snapshot — מהליד', () => {
    const c = clientFromSignedLead({ id: 'L2', name: 'דנה', ctype: 'נכסים', sign: { amount: 500000, feeMode: 'fixed', feeFixed: 12000 } }, null,
      { envId: 'E2', signedAt: '2026-12-17T08:00:00Z', title: 'הסכם', at: '2026-12-17T08:01:00Z', addDays3: '2026-12-20' })
    expect(c).toMatchObject({ product: 'nonbank_mortgage', resp: 'hadas', fee: 12000, feeFixed: 12000, nextAction: { text: 'איסוף מסמכים' } })
    expect(c.proc).toBeUndefined()
  })
})
