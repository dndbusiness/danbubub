import { describe, expect, it } from 'vitest'
import { approveId, canApprove, needsApproval } from '@/lib/rules/wa-approve'

/* דן 17/12: "שלא ישלח וואטסאפ ללקוח באוטומציה — רק כאשר מאשרים את ההודעה: אני, רמי, ניסים או הדס" */
describe('וואטסאפ אוטומטי ללקוח — רק באישור', () => {
  it('אוטומטי ללקוח — לאישור; לצוות / אדם ששולח / כבוי — לא', () => {
    expect(needsApproval('warm', false, {})).toBe(true)
    expect(needsApproval('whatsapp-bot', false, {})).toBe(true)
    expect(needsApproval('warm', true, {})).toBe(false)
    expect(needsApproval('hadas', false, {})).toBe(false)
    expect(needsApproval('warm', false, { waApproval: false })).toBe(false)
  })
  it('אותה הודעה = אותו מזהה (לא נכנסת פעמיים)', () => {
    expect(approveId({ phone: '050', text: 'א', by: 'warm', dedup: 'x' })).toBe(approveId({ phone: '052', text: 'ב', by: 'bot', dedup: 'x' }))
    expect(approveId({ phone: '050', text: 'א', by: 'warm' })).not.toBe(approveId({ phone: '050', text: 'ב', by: 'warm' }))
  })
  it('מאשרים: דן, רמי, ניסים, הדס — לא עובד אחר', () => {
    const st = { users: [{ username: 'r1', label: 'רמי כהן' }, { username: 'n', resp: 'nissim' }, { username: 'x', label: 'יוסי' }] }
    expect(canApprove({ k: 'dan', r: 'owner' }, st)).toBe(true)
    expect(canApprove({ k: 'r1', r: 'center' }, st)).toBe(true)
    expect(canApprove({ k: 'n', r: 'partner' }, st)).toBe(true)
    expect(canApprove({ k: 'hadas', r: 'admin' }, st)).toBe(true)
    expect(canApprove({ k: 'x', r: 'center' }, st)).toBe(false)
    expect(canApprove({ k: 'x', r: 'center' }, { ...st, waApprovers: ['x'] })).toBe(true)
  })
})
