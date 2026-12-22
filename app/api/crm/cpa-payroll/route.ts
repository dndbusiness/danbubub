import { NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { effectiveSession } from '@/lib/crm/auth'
import { writeDoc } from '@/lib/crm/store'
import { sql } from '@/lib/db'
import type { Deduction, PayLine } from '@/lib/rules/cpa-reports'
import { monthKey, monthOk, payrollRun, report102, type ClientEmployee, type ClientEmployer, type MonthVars, type StoredSlip } from '@/lib/rules/client-payroll'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * שכר ללקוחות (דן 22/12). רק דן (כלי רו"ח). SERVER_ONLY — שכר ות"ז של עובדים לא נשלחים בסנכרון.
 *   cpaPayroll/<clientId>            — המעסיק והעובדים (עובד לא נמחק: active=false)
 *   cpaPayslips/<clientId>~<empId>~<YYYY-MM> — התלוש של החודש (טיוטה / מאושר — מאושר לא נדרס)
 *   GET  ?client=                    — מעסיק, עובדים, החודשים שהורצו
 *   GET  ?client=&month=MM/YYYY      — התלושים של החודש + סיכום 102
 *   POST { action: employer | employee | run | approve | reopen, clientId, … }
 */
interface PayrollDoc { clientId: string; employer: ClientEmployer; employees: ClientEmployee[]; updatedAt?: string }
interface SlipDoc extends StoredSlip { clientId: string; name: string; createdAt: string; by: string; approvedAt?: string }
const idOk = (s: unknown): s is string => typeof s === 'string' && /^[^/~]{1,200}$/.test(s)
const bad = (message: string, status = 400) => NextResponse.json({ code: status === 404 ? 'not_found' : 'invalid_argument', message }, { status })
const str = (v: unknown, n = 120) => String(v ?? '').trim().slice(0, n)
const optN = (v: unknown) => { if (v === '' || v == null) return undefined; const n = Number(String(v).replace(/,/g, '')); return Number.isFinite(n) ? n : undefined }
const yn = (x: unknown) => (x === true || x === 'yes' ? true : x === false || x === 'no' ? false : undefined)
const lines = (a: unknown, max = 20): PayLine[] => (Array.isArray(a) ? a : []).slice(0, max).map((l: Record<string, unknown>) => ({ code: str(l.code, 4) || undefined, label: str(l.label, 40), amount: optN(l.amount) ?? 0, taxValue: optN(l.taxValue), qty: optN(l.qty), rate: optN(l.rate), grossUp: optN(l.grossUp) })).filter((l) => l.label)
const deds = (a: unknown): Deduction[] => (Array.isArray(a) ? a : []).slice(0, 8).map((d: Record<string, unknown>) => ({ label: str(d.label, 60), amount: optN(d.amount) ?? 0 })).filter((d) => d.label)

async function gate(req: Request) {
  const s = await effectiveSession(req)
  if (!s) return { err: NextResponse.json({ code: 'unauthenticated', message: 'צריך להיכנס' }, { status: 401 }) }
  if (s.r !== 'owner') return { err: NextResponse.json({ code: 'permission_denied', message: 'כלי רו״ח — רק דן' }, { status: 403 }) }
  return { s }
}
async function payroll(clientId: string): Promise<PayrollDoc> {
  const [r] = await sql<{ data: PayrollDoc }[]>`select data from crm_docs where coll = 'cpaPayroll' and doc_id = ${clientId} and deleted_at is null`
  return { clientId, employer: r?.data?.employer ?? { name: '', companyId: '', deductionsFile: '' }, employees: r?.data?.employees ?? [] }
}
async function slips(clientId: string): Promise<(SlipDoc & { docId: string })[]> {
  const rows = await sql<{ doc_id: string; data: SlipDoc }[]>`select doc_id, data from crm_docs where coll = 'cpaPayslips' and deleted_at is null and data->>'clientId' = ${clientId} order by doc_id`
  return rows.map((r) => ({ ...r.data, docId: r.doc_id }))
}

export async function GET(req: Request) {
  const g = await gate(req); if (g.err) return g.err
  const u = new URL(req.url), client = u.searchParams.get('client'), month = u.searchParams.get('month')
  if (!idOk(client)) return bad('בקשה לא תקינה')
  const P = await payroll(client), all = await slips(client)
  if (month) {
    if (!monthOk(month)) return bad('חודש לא תקין (MM/YYYY)')
    const m = all.filter((s) => s.month === month)
    return NextResponse.json({ month, slips: m.map((s) => ({ empId: s.empId, name: s.name, status: s.status, input: s.input, calc: s.calc })), r102: report102(m.map((s) => s.calc)) })
  }
  const months = [...new Set(all.map((s) => s.month))].sort((a, b) => monthKey(b).localeCompare(monthKey(a))).map((m) => {
    const x = all.filter((s) => s.month === m)
    return { month: m, count: x.length, approved: x.every((s) => s.status === 'approved'), net: Math.round(x.reduce((a, s) => a + s.calc.net, 0) * 100) / 100 }
  })
  return NextResponse.json({ employer: P.employer, employees: P.employees, months })
}

export async function POST(req: Request) {
  const g = await gate(req); if (g.err) return g.err
  const b = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!b || !idOk(b.clientId)) return bad('בקשה לא תקינה')
  const clientId = b.clientId, by = g.s!.l || g.s!.k, now = new Date().toISOString(), P = await payroll(clientId)
  const save = (next: PayrollDoc) => writeDoc('cpaPayroll/' + clientId, 'set', { ...next, updatedAt: now }, { by: g.s!.k, via: 'cpa-payroll' })

  if (b.action === 'employer') {
    const E = (b.employer ?? {}) as Record<string, unknown>
    const employer: ClientEmployer = { name: str(E.name), companyId: str(E.companyId, 12), deductionsFile: str(E.deductionsFile, 12).replace(/\D/g, ''), blFile: str(E.blFile, 14) || undefined, address: str(E.address) || undefined }
    if (!employer.name) return bad('חסר שם המעסיק')
    if (!/^\d{8,9}$/.test(employer.deductionsFile)) return bad('תיק ניכויים לא תקין (8–9 ספרות)')
    await save({ ...P, employer }); return NextResponse.json({ ok: true, employer })
  }
  if (b.action === 'employee') {
    const W = (b.employee ?? {}) as Record<string, unknown>
    const id = idOk(W.id) ? W.id : 'emp-' + randomUUID().slice(0, 8)
    const e: ClientEmployee = {
      id, active: W.active !== false, name: str(W.name), idNumber: str(W.idNumber, 12).replace(/\D/g, ''), number: str(W.number, 10) || undefined, address: str(W.address) || undefined,
      startDate: /^\d{4}-\d{2}-\d{2}$/.test(str(W.startDate, 10)) ? str(W.startDate, 10) : undefined, jobPct: optN(W.jobPct), department: str(W.department, 40) || undefined, maritalStatus: str(W.maritalStatus, 20) || undefined, bank: str(W.bank, 30) || undefined,
      salaryBasis: str(W.salaryBasis, 20) || undefined, jobType: str(W.jobType, 20) || undefined, blJob: str(W.blJob, 20) || undefined, resident: yn(W.resident), rank: str(W.rank, 20) || undefined, grade: str(W.grade, 20) || undefined, controlling: yn(W.controlling), payMethod: str(W.payMethod, 30) || undefined,
      creditPoints: optN(W.creditPoints), hoursPerDay: optN(W.hoursPerDay), fixed: lines(W.fixed), pensionFunds: deds(W.pensionFunds), voluntary: deds(W.voluntary),
      employerPension: optN(W.employerPension), employerHishtalmut: optN(W.employerHishtalmut), employerSeverance: optN(W.employerSeverance), insuredSalary: optN(W.insuredSalary), hishtalmutBase: optN(W.hishtalmutBase), severanceTaxFree: optN(W.severanceTaxFree),
      vacationAccrual: optN(W.vacationAccrual), sickAccrual: optN(W.sickAccrual), vacationOpening: optN(W.vacationOpening), sickOpening: optN(W.sickOpening),
    }
    if (!e.name) return bad('חסר שם העובד')
    if (!/^\d{5,9}$/.test(e.idNumber)) return bad('מספר זהות לא תקין')
    if (P.employees.some((x) => x.id !== id && x.idNumber === e.idNumber)) return bad('כבר יש עובד עם מספר הזהות הזה')
    const employees = P.employees.some((x) => x.id === id) ? P.employees.map((x) => (x.id === id ? e : x)) : [...P.employees, e]
    if (employees.length > 300) return bad('עד 300 עובדים ללקוח')
    await save({ ...P, employees }); return NextResponse.json({ ok: true, employee: e })
  }
  const month = str(b.month, 7)
  if (!monthOk(month)) return bad('חודש לא תקין (MM/YYYY)')
  const ym = monthKey(month), all = await slips(clientId)
  if (b.action === 'run') {
    if (!P.employer.name || !P.employer.deductionsFile) return bad('קודם פרטי המעסיק (שם ותיק ניכויים)')
    const V = (b.vars ?? {}) as Record<string, Record<string, unknown>>, vars: Record<string, MonthVars> = {}
    for (const [k, v] of Object.entries(V)) vars[k] = { workDays: optN(v.workDays), workHours: optN(v.workHours), absenceHours: optN(v.absenceHours), extra: lines(v.extra, 12), vacationUsed: optN(v.vacationUsed), sickUsed: optN(v.sickUsed), skip: v.skip === true }
    const locked = new Set(all.filter((s) => s.month === month && s.status === 'approved').map((s) => s.empId))
    const emps = P.employees.filter((e) => !locked.has(e.id))
    const R = payrollRun(P.employer, emps, month, vars, all.filter((s) => s.month !== month))
    const blocked = R.slips.filter((s) => s.problems.length)
    if (blocked.length) return bad(blocked.map((s) => s.name + ': ' + s.problems.join(', ')).join(' · '), 422)
    for (const s of R.slips) await writeDoc(`cpaPayslips/${clientId}~${s.empId}~${ym}`, 'set', { clientId, empId: s.empId, name: s.name, month, input: s.input, calc: s.calc, status: 'draft', createdAt: now, by } satisfies SlipDoc, { by: g.s!.k, via: 'cpa-payroll' })
    return NextResponse.json({ ok: true, made: R.slips.length, locked: locked.size, skipped: R.skipped })
  }
  if (b.action === 'approve' || b.action === 'reopen') {
    const m = all.filter((s) => s.month === month)
    if (!m.length) return bad('אין תלושים לחודש הזה', 404)
    for (const s of m) { const { docId, ...d } = s; await writeDoc('cpaPayslips/' + docId, 'set', { ...d, status: b.action === 'approve' ? 'approved' : 'draft', ...(b.action === 'approve' ? { approvedAt: now } : {}) }, { by: g.s!.k, via: 'cpa-payroll' }) }
    return NextResponse.json({ ok: true, count: m.length })
  }
  return bad('פעולה לא מוכרת')
}
