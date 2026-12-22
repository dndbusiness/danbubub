import { NextResponse } from 'next/server'
import { crmSettings, effectiveSession, sessionPerms } from '@/lib/crm/auth'
import { capacity, mixCheck, recognizedIncome, salaryNet, selfEmployedNet, TAX_2026, TRACKS, vatPeriod, type BuyerKind, type Track } from '@/lib/rules/fin-calc'

export const dynamic = 'force-dynamic'

/** מחשבונים (דן 22/12) — POST { kind: salary | self | vat | mortgage, input } → התוצאה עם הפירוק. חישוב בלבד, לא נשמר ולא יוצא. */
export async function POST(req: Request) {
  const s = await effectiveSession(req)
  if (!s) return NextResponse.json({ code: 'unauthenticated', message: 'צריך להיכנס' }, { status: 401 })
  if (s.r !== 'owner') return NextResponse.json({ code: 'permission_denied', message: 'כלי רו״ח — רק דן' }, { status: 403 }) /* דן 22/12: "כניסה — רק אני" */
  if (!sessionPerms(s, await crmSettings()).includes('clients')) return NextResponse.json({ code: 'permission_denied', message: 'אין הרשאה' }, { status: 403 })
  const b = await req.json().catch(() => null) as { kind?: string; input?: Record<string, unknown> } | null
  const i = b?.input ?? {}, n = (k: string) => Number(String(i[k] ?? '').replace(/,/g, '')) || 0
  const pct = (k: string, d: number) => (i[k] === '' || i[k] == null ? d : n(k) / 100)
  const buyer = (['single', 'replace', 'investor'].includes(String(i.buyer)) ? i.buyer : 'single') as BuyerKind
  switch (b?.kind) {
    case 'salary': return NextResponse.json({ year: TAX_2026.year, r: salaryNet({ gross: n('gross'), taxBenefits: n('benefits'), creditPoints: i.points === '' || i.points == null ? 2.25 : n('points'), pensionPct: pct('pension', 0.06) }) })
    case 'self': return NextResponse.json({ year: TAX_2026.year, r: selfEmployedNet(n('profit'), i.points === '' || i.points == null ? 2.25 : n('points'), n('deductions')) })
    case 'vat': return NextResponse.json({ year: TAX_2026.year, r: vatPeriod({ sales: n('sales'), purchases: n('purchases'), equipment: n('equipment'), incl: i.incl === true || i.incl === 'true' }) })
    case 'mortgage': {
      const tracks: Track[] = (Object.keys(TRACKS) as Track['kind'][]).map((k) => ({ kind: k, amount: n(k + '_a'), ratePct: n(k + '_r'), years: n(k + '_y') || 30 }))
      const inc = recognizedIncome([
        { label: 'שכר נטו', monthly: n('incSalary'), pct: pct('incSalaryPct', 1) }, { label: 'עצמאי (ממוצע שנתיים, נטו לחודש)', monthly: n('incSelf'), pct: pct('incSelfPct', 1) },
        { label: 'שכירות', monthly: n('incRent'), pct: pct('incRentPct', 0.8) }, { label: 'אחר (קצבה / פנסיה)', monthly: n('incOther'), pct: pct('incOtherPct', 1) },
      ])
      const other = n('otherMonthly'), pv = n('propertyValue')
      return NextResponse.json({ year: TAX_2026.year, income: inc, mix: mixCheck(tracks, { propertyValue: pv, buyer, netIncome: inc.total, otherMonthly: other }),
        cap: [0.4, 0.5].map((p) => ({ pti: p, ...capacity({ income: inc.total, otherMonthly: other, ptiPct: p, ratePct: n('capRate') || 5, years: n('capYears') || 30, propertyValue: pv, buyer }) })) })
    }
  }
  return NextResponse.json({ code: 'invalid_argument', message: 'סוג חישוב לא מוכר' }, { status: 400 })
}
