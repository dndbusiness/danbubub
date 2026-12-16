import { describe, expect, it } from 'vitest'
import { backupDue } from '../lib/rules/backup-due'

/* דן 17/12: "אין גיבוי עדכני" — הגיבוי נבדק כל 15 דק׳ ורץ אם עוד לא נשמר היום */
const at = (iso: string) => new Date(iso)
describe('backupDue', () => {
  it('לפני 03:00 בישראל — לא', () => expect(backupDue(null, at('2026-12-17T00:30:00Z')).due).toBe(false)) // 02:30 IST
  it('אין גיבוי — כן', () => expect(backupDue(null, at('2026-12-17T05:00:00Z')).due).toBe(true))
  it('הגיבוי האחרון מ-14/12 — כן', () => {
    const r = backupDue({ day: '2026-12-14', status: 'ok', via: 'nightly', driveOk: true }, at('2026-12-17T05:00:00Z'))
    expect(r.due).toBe(true); expect(r.day).toBe('2026-12-17'); expect(r.why).toContain('2026-12-14')
  })
  it('כבר נשמר היום לדרייב — לא', () => expect(backupDue({ day: '2026-12-17', status: 'ok', via: 'nightly', driveOk: true }, at('2026-12-17T09:00:00Z')).due).toBe(false))
  it('היום רק הורדה למחשב — עדיין כן (לא עותק מחוץ לשרת)', () => expect(backupDue({ day: '2026-12-17', status: 'ok', via: 'download' }, at('2026-12-17T09:00:00Z')).due).toBe(true))
  it('היום נכשל (בלי דרייב ובלי מייל) — כן, אבל לא בתוך 20 דק׳ מהניסיון', () => {
    expect(backupDue({ day: '2026-12-17', status: 'ok', via: 'nightly', tryAt: '2026-12-17T08:50:00Z' }, at('2026-12-17T09:00:00Z')).due).toBe(false)
    expect(backupDue({ day: '2026-12-17', status: 'ok', via: 'nightly', tryAt: '2026-12-17T08:30:00Z' }, at('2026-12-17T09:00:00Z')).due).toBe(true)
  })
})
