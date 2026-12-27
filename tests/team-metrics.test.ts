import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

/** ע12 + ע16 (27/12): הרמות, שיחות אפקטיביות והחתמות לכל עובד מיום ההפעלה — אותו קוד שרץ במסך (בין TM-START ל-TM-END). נתונים סינתטיים. */
const html = readFileSync('crm/harel-crm.html', 'utf8')
const a = html.indexOf('/* TM-START */'), b = html.indexOf('/* TM-END */')
const F = new Function(html.slice(a, b) + '; return { teamMetricsCalc };')() as { teamMetricsCalc: (l: unknown[], from: string, to: string | null) => any[] }

const C = (by: string, kind: string, at: string) => ({ by, kind, at })
const leads = [
  { id: 'l1', stage: 'won', wonResp: 'rami', wonAt: '2026-12-28T10:00:00Z', calls: [C('rami', 'pickup', '2026-12-28T09:00:00Z'), C('rami', 'pickup', '2026-12-28T09:30:00Z'), C('rami', 'effective', '2026-12-28T09:40:00Z')] },
  { id: 'l2', stage: 'won', wonResp: 'nissim', wonAt: '2026-12-20T10:00:00Z', calls: [C('nissim', 'effective', '2026-12-20T09:00:00Z')] },
  { id: 'l3', stage: 'won', wonAt: '2026-12-29T10:00:00Z', calls: [C('nissim', 'none', '2026-12-29T09:00:00Z'), C('nissim', 'status', '2026-12-29T09:00:00Z'), C('nissim', 'effective', '2026-12-29T09:10:00Z')] },
  { id: 'l4', stage: 'lost', wonResp: 'rami', wonAt: '2026-12-28T10:00:00Z', calls: [] },
  { id: 'l5', stage: 'won', wonResp: 'rami', wonAt: '2026-12-28T10:00:00Z', deletedAt: '2026-12-28T11:00:00Z', calls: [C('rami', 'effective', '2026-12-28T09:00:00Z')] },
]
describe('teamMetricsCalc', () => {
  const R = F.teamMetricsCalc(leads, '2026-12-27', null), r = (k: string) => R.find((x: any) => x.k === k)
  it('רק מיום ההפעלה — שיחות והחתמות לפני לא נספרות', () => {
    expect(r('nissim').signed).toEqual([]) /* l2 נחתם ב-20/12 */
    expect(r('nissim').effective).toEqual(['l3'])
  })
  it('ליד נספר פעם אחת לכל עובד בכל סוג · "לא ענה" / סימון סטטוס — לא הרמה ולא אפקטיבית', () => {
    expect(r('rami').pickup).toEqual(['l1'])
    expect(r('rami').effective).toEqual(['l1'])
    expect(r('nissim').pickup).toEqual([])
  })
  it('החתמה לאחראי ברגע המעבר (wonResp) · בלי wonResp (לפני ע16) לא נספר · ליד שכבר לא "חתם" / נמחק — לא', () => {
    expect(r('rami').signed).toEqual(['l1'])
    expect(R.flatMap((x: any) => x.signed)).not.toContain('l3')
  })
  it('עד תאריך', () => { expect(F.teamMetricsCalc(leads, '2026-12-27', '2026-12-28').find((x: any) => x.k === 'nissim')).toBeUndefined() })
})
