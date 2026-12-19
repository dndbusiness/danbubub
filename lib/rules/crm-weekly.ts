/**
 * הדוח השבועי מנתוני ה-CRM (דן 18/12: "הדוח השבועי מראה 0 בכל השורות" — אחרי המעבר המערכת כותבת ל-crm_docs,
 * והטבלאות הישנות (transactions / deals) לא מתעדכנות. דן אישר: לחשב מה-CRM, באותם חישובים שהמסכים מציגים).
 *
 * פונקציה טהורה: מקבלת את המסמכים (לקוחות, תנועות, לידים) ואת הטווח, ומחזירה את סעיפי הדוח:
 *   נגבה / יצא בשבוע · נגבה בחודש מול אותו שלב בחודש הקודם · פתוח לגבייה (אחרי / לפני אישור) · נחתם · לידים לפי ערוץ.
 * החישובים זהים לדף (crm/harel-crm.html):
 *   clientMoney  — נגבה = הכנסות העסקה הנוכחית (caseNo) + paidBefore; פתוח = שכ״ט פחות נגבה; בוטל / אבוד = 0;
 *                  הסתיים וסומן settledAt = נמחל; במדף = לא פתוח לגבייה.
 *   afterApproval — אישור (approved / finished), הסתיים, שלב אחרי אישור עקרוני, או הגשה שאושרה / בוצעה.
 *   נדל״ן לא נכלל בגרסת ניסים; בגרסת אביב — רק נדל״ן (כמו בדוח הקודם).
 */
type Doc = Record<string, unknown>

export type CrmDivision = 'finance' | 'realestate' | 'all'

export interface CrmWeeklyInput {
  start: string
  end: string
  asOf: string
  division: CrmDivision
  clients: Doc[]
  transactions: Doc[]
  leads: Doc[]
}

export interface CrmWeekly {
  week: { collected: number; out: number }
  mtd: { month: string; collected: number; prevSamePoint: number; direct: number }
  collections: { committed: number; expected: number; top: { client: string; amount: number; daysOverdue: number; missing: string | null }[]; movedIn: number; newOpen: number; rotted: number }
  pipeline: { signedThisWeek: number; signedAmount: number; lostThisWeek: number; leads: number; conversionPct: number; byChannel: { channel: string; leads: number; signings: number; cost: number }[] }
}

const AFTER_STAGES = ['approved_in_principle', 'appraisal', 'lawyer_signing', 'execution', 'post_execution', 'completed']
const CLOSED = ['lost', 'cancelled', 'rejected']
const N = (v: unknown) => Number(v) || 0
const r2 = (v: number) => Math.round(v * 100) / 100
const divOf = (x: Doc) => String(x.division || 'finance')
const live = (x: Doc) => !!x && !x.deletedAt
const ilDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(iso))
/** תאריך של שדה: "2026-12-14" כמו שהוא, חותמת זמן ISO — היום בישראל */
export const dayOf = (v: unknown): string => { const s = String(v ?? ''); if (!s) return ''; return /T\d/.test(s) ? (Number.isFinite(Date.parse(s)) ? ilDay(s) : '') : s.slice(0, 10) }
const addDays = (d: string, k: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10) }
const prevMonthOf = (m: string) => { const [y, mo] = m.split('-').map(Number) as [number, number]; return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}` }

export const afterApproval = (c: Doc): boolean => ['approved', 'finished'].includes(String(c.approval ?? '')) || c.status === 'won' || AFTER_STAGES.includes(String(c.stage ?? '')) ||
  ((c.submissions as Doc[] | undefined) ?? []).some((s) => !!s && ['approved', 'executed'].includes(String(s.status ?? '')))

/** אותו חישוב כמו clientMoney בדף */
export function clientMoney(c: Doc, txs: Doc[]): { fee: number; collected: number; direct: number; open: number; shelf: number; writeOff: number } {
  const mine = txs.filter((t) => t.clientId === c.id && N(t.caseNo || 1) === N(c.caseNo || 1))
  const collected = r2(mine.filter((t) => t.nature === 'income').reduce((a, t) => a + N(t.net), 0) + N(c.paidBefore))
  const direct = r2(mine.filter((t) => t.nature === 'expense').reduce((a, t) => a + N(t.net), 0))
  const fee = N(c.fee)
  const gap = CLOSED.includes(String(c.status ?? '')) ? 0 : Math.max(0, r2(fee - collected))
  const writeOff = c.status === 'won' && c.settledAt ? gap : 0, rest = r2(gap - writeOff)
  const shelf = c.status === 'hold' ? rest : 0, open = c.status === 'hold' ? 0 : rest
  return { fee, collected, direct, open, shelf, writeOff }
}

export function crmWeekly(inp: CrmWeeklyInput): CrmWeekly {
  const { start, end, asOf } = inp
  const inDiv = (x: Doc) => inp.division === 'all' || divOf(x) === inp.division
  const C = inp.clients.filter((c) => live(c) && inDiv(c))
  const T = inp.transactions.filter((t) => live(t) && inDiv(t))
  const L = inp.leads.filter((l) => live(l) && inDiv(l) && !l.dupOf)
  const month = asOf.slice(0, 7), prevMonth = prevMonthOf(month), dom = asOf.slice(8, 10)
  const sum = (A: Doc[]) => r2(A.reduce((a, t) => a + N(t.net), 0))
  const inc = T.filter((t) => t.nature === 'income'), exp = T.filter((t) => t.nature === 'expense')
  const inWeek = (t: Doc) => { const d = dayOf(t.date); return d >= start && d <= end }

  /* 1 — השבוע: הכנסות נכנסו / הוצאות יצאו (נטו, כמו בדף). מקדמות ומשיכות לא בשורות האלה */
  const week = { collected: sum(inc.filter(inWeek)), out: Math.abs(sum(exp.filter(inWeek))) }

  /* 2 — חודש עד היום מול אותו יום בחודש הקודם */
  const mtd = {
    month,
    collected: sum(inc.filter((t) => dayOf(t.date).slice(0, 7) === month && dayOf(t.date) <= asOf)),
    prevSamePoint: sum(inc.filter((t) => dayOf(t.date).slice(0, 7) === prevMonth && dayOf(t.date).slice(8, 10) <= dom)),
    direct: Math.abs(sum(exp.filter((t) => t.clientId && dayOf(t.date).slice(0, 7) === month))),
  }

  /* 5 — פתוח לגבייה: לכל לקוח clientMoney; אחרי אישור = ודאי, לפני = פוטנציאל (כמו "גבייה פתוחה" בדף) */
  const money = C.map((c) => ({ c, m: clientMoney(c, T) }))
  const openItems = money.filter((x) => x.m.open > 0)
  const days = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5)
  const lastAct = (c: Doc) => [dayOf(c.updatedAt), ...(((c.log as Doc[] | undefined) ?? []).map((e) => dayOf(e && e.at)))].filter(Boolean).sort().pop() || dayOf(c.createdAt)
  const signedWeek = C.filter((c) => { const d = dayOf(c.signDate); return d >= start && d <= end && !CLOSED.includes(String(c.status ?? '')) })
  const collections = {
    committed: r2(openItems.filter((x) => afterApproval(x.c)).reduce((a, x) => a + x.m.open, 0)),
    expected: r2(openItems.filter((x) => !afterApproval(x.c)).reduce((a, x) => a + x.m.open, 0)),
    top: [...openItems].sort((a, b) => b.m.open - a.m.open).slice(0, 5).map((x) => {
      const due = dayOf(x.c.expectedPayDate)
      return { client: String(x.c.name ?? ''), amount: x.m.open, daysOverdue: due && due < asOf ? days(due, asOf) : 0, missing: null }
    }),
    movedIn: sum(inc.filter((t) => inWeek(t) && t.clientId)),
    newOpen: r2(signedWeek.reduce((a, c) => a + N(c.fee), 0)),
    rotted: C.filter((c) => c.status === 'open' && (lastAct(c) || '9999') <= addDays(asOf, -30)).length,
  }

  /* 6 — נחתם השבוע (תאריך חתימה בכרטיס), אבוד השבוע (סטטוס סגור שעודכן השבוע), לידים שנכנסו השבוע לפי ערוץ */
  const chan = (l: Doc) => String(l.channel || l.marketer || l.platform || 'אחר')
  const leadsWeek = L.filter((l) => { const d = dayOf(l.createdAt); return d >= start && d <= end })
  const leadById = new Map(L.map((l) => [String(l.id), l]))
  const byCh = new Map<string, { channel: string; leads: number; signings: number; cost: number }>()
  const row = (k: string) => byCh.get(k) ?? byCh.set(k, { channel: k, leads: 0, signings: 0, cost: 0 }).get(k)!
  for (const l of leadsWeek) row(chan(l)).leads++
  for (const c of signedWeek) { const l = c.leadId ? leadById.get(String(c.leadId)) : null; row(l ? chan(l) : String(c.source || 'ללא ערוץ')).signings++ }
  const pipeline = {
    signedThisWeek: signedWeek.length,
    signedAmount: r2(signedWeek.reduce((a, c) => a + N(c.fee), 0)),
    lostThisWeek: C.filter((c) => CLOSED.includes(String(c.status ?? '')) && dayOf(c.updatedAt) >= start && dayOf(c.updatedAt) <= end).length,
    leads: leadsWeek.length,
    conversionPct: leadsWeek.length ? Math.round((signedWeek.length / leadsWeek.length) * 1000) / 10 : 0,
    byChannel: [...byCh.values()].sort((a, b) => b.leads - a.leads || b.signings - a.signings),
  }
  return { week, mtd, collections, pipeline }
}
