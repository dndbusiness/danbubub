import { NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { crmSettings, effectiveSession, sessionPerms } from '@/lib/crm/auth'
import { writeDoc } from '@/lib/crm/store'
import { storeFile } from '@/lib/files'
import { withPdfBrowser, withTimeout } from '@/lib/pdf'
import { createEnvelope } from '@/lib/sign/store'
import { sql } from '@/lib/db'
import {
  balanceHtml, balanceProblems, balanceTotals, crossCheck, letterHtml, letterProblems, LETTER_BASIS, type BalanceInput, type BalLine, type LetterBasis, type LetterInput, type PriorReport,
  cpaOf, payslipCalc, payslipHtml, payslipProblems, payslipYtdFrom, type PayslipYtd, pnlHtml, pnlProblems, pnlTotals, REPORT_LABEL, reportSignFields, vatHtml, vatProblems, vatReport,
  type CpaProfile, type PayslipInput, type PnlInput, type PnlLine, type ReportKind, type VatInput,
} from '@/lib/rules/cpa-reports'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

/**
 * דוחות רו"ח (דן 22/12) — POST { kind: pnl | vat | payslip, clientId, clientName, division, cpaId?, input, preview? }.
 * preview: ה-PDF בלי חתימה (טיוטה). אחרת: PDF על נייר המכתבים של רואה החשבון של הלקוח → נשלח אליו לחתימה (קוד ב-SMS / מייל)
 * ונרשם ב-cpaReports. רואי החשבון — settings.cpas (דן מזין בהגדרות; settings.cpa הישן = הראשון).
 */
const str = (v: unknown, n = 120) => String(v ?? '').trim().slice(0, n)
const amt = (v: unknown) => Number(String(v ?? '').replace(/,/g, ''))
const lines = (a: unknown): PnlLine[] => (Array.isArray(a) ? a : []).slice(0, 40).map((l) => ({ label: str((l as PnlLine)?.label, 80), amount: amt((l as PnlLine)?.amount) })).filter((l) => l.label || l.amount)

const balLines = (a: unknown): BalLine[] => (Array.isArray(a) ? a : []).slice(0, 30).map((l: Record<string, unknown>) => ({ label: str(l?.label, 80), amount: amt(l?.amount), prev: l?.prev === '' || l?.prev == null ? null : amt(l.prev) })).filter((l) => l.label || l.amount)

function parse(kind: ReportKind, i: Record<string, unknown>): { input: PnlInput | VatInput | PayslipInput | BalanceInput | LetterInput; problems: (cpa: Partial<CpaProfile>) => string[]; html: (cpa: CpaProfile, m: { reportId: string; preparedBy: string; createdAt: string }) => string; title: string; totals: unknown } {
  if (kind === 'balance') {
    const input: BalanceInput = { businessName: str(i.businessName), idNumber: str(i.idNumber).replace(/\D/g, '').slice(0, 9), ownerName: str(i.ownerName) || undefined, businessType: str(i.businessType, 20) || undefined,
      date: str(i.date, 10), prevDate: str(i.prevDate, 10) || undefined, currentAssets: balLines(i.currentAssets), fixedAssets: balLines(i.fixedAssets),
      currentLiabilities: balLines(i.currentLiabilities), longTermLiabilities: balLines(i.longTermLiabilities), equity: balLines(i.equity), audited: i.audited === true, emphasis: str(i.emphasis, 800) || undefined }
    return { input, problems: (c) => balanceProblems(input, c), html: (c, m) => balanceHtml(input, c, m), title: `${input.audited ? 'מאזן מבוקר' : 'מאזן (לא מבוקר)'} ${input.date.slice(0, 4)} — ${input.businessName}`, totals: balanceTotals(input) }
  }
  if (kind === 'letter') {
    const basis = (str(i.basis, 10) in LETTER_BASIS ? str(i.basis, 10) : '') as LetterBasis
    const input: LetterInput = { to: str(i.to, 120), businessName: str(i.businessName), idNumber: str(i.idNumber).replace(/\D/g, '').slice(0, 9), ownerName: str(i.ownerName) || undefined, businessType: str(i.businessType, 20) || undefined,
      basis, date: str(i.date, 10), years: (Array.isArray(i.years) ? i.years : []).slice(0, 8).map((y: Record<string, unknown>) => ({ year: Math.trunc(amt(y.year)), turnover: amt(y.turnover), profit: amt(y.profit) })).filter((y) => y.year) }
    return { input, problems: (c) => letterProblems(input, c), html: (c, m) => letterHtml(input, c, m), title: `אישור רו״ח — ${input.businessName} — ל${input.to}`, totals: { years: input.years } }
  }
  if (kind === 'vat') {
    const input: VatInput = { businessName: str(i.businessName), idNumber: str(i.idNumber).replace(/\D/g, '').slice(0, 9), year: Math.trunc(amt(i.year)), freq: i.freq === 'monthly' ? 'monthly' : 'bimonthly',
      rows: (Array.isArray(i.rows) ? i.rows : []).slice(0, 12).map((r: Record<string, unknown>) => ({ period: str(r.period, 7), taxable: amt(r.taxable) || 0, exempt: amt(r.exempt) || 0, zero: amt(r.zero) || 0, inputEquip: amt(r.inputEquip) || 0, inputOther: amt(r.inputOther) || 0 }))
        .filter((r) => r.taxable || r.exempt || r.zero || r.inputEquip || r.inputOther) }
    return { input, problems: (c) => vatProblems(input, c), html: (c, m) => vatHtml(input, c, m), title: `סיכום דיווחי מע״מ ${input.year} — ${input.businessName}`, totals: vatReport(input).total }
  }
  if (kind === 'payslip') {
    const o = (x: unknown) => (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, E = o(i.employer), W = o(i.employee)
    const ded = (a: unknown) => (Array.isArray(a) ? a : []).slice(0, 8).map((d: Record<string, unknown>) => ({ label: str(d.label, 60), amount: amt(d.amount) })).filter((d) => d.label && Number.isFinite(d.amount))
    const bal = (x: unknown) => { const b = o(x); return b.prev === undefined && b.accrued === undefined && b.used === undefined ? undefined : { prev: amt(b.prev) || 0, accrued: amt(b.accrued) || 0, used: amt(b.used) || 0 } }
    const optN = (v: unknown) => (v === '' || v == null || !Number.isFinite(amt(v)) ? undefined : amt(v))
    const yn = (x: unknown) => (x === true || x === 'yes' || x === 'כן' ? true : x === false || x === 'no' || x === 'לא' ? false : undefined)
    const ytdOf = (x: unknown): PayslipYtd | undefined => { const y = o(x), k = ['gross', 'taxValues', 'incomeTax', 'bl', 'health', 'pension', 'net'] as const; if (!k.some((f) => optN(y[f]) !== undefined)) return undefined; const out = { months: optN(y.months) ?? Math.max(1, Number(str(i.month, 7).slice(0, 2)) - 1) } as PayslipYtd; for (const f of k) out[f] = optN(y[f]) ?? 0; if (optN(y.blBase) !== undefined) out.blBase = optN(y.blBase); const F = o(y.funds), fe = Object.entries(F).slice(0, 8).filter(([, v]) => optN(v) !== undefined); if (fe.length) out.funds = Object.fromEntries(fe.map(([kk, v]) => [str(kk, 60), optN(v)!])); return out }
    const input: PayslipInput = {
      month: str(i.month, 7),
      employer: { name: str(E.name), companyId: str(E.companyId, 12), deductionsFile: str(E.deductionsFile, 12).replace(/\D/g, ''), blFile: str(E.blFile, 14), address: str(E.address) },
      employee: { name: str(W.name), idNumber: str(W.idNumber, 12).replace(/\D/g, ''), number: str(W.number, 10), address: str(W.address), startDate: str(W.startDate, 10), jobPct: optN(W.jobPct), department: str(W.department, 40), maritalStatus: str(W.maritalStatus, 20), bank: str(W.bank, 30),
        jobType: str(W.jobType, 20) || undefined, blJob: str(W.blJob, 20) || undefined, resident: yn(W.resident), salaryBasis: str(W.salaryBasis, 20) || undefined, rank: str(W.rank, 20) || undefined, grade: str(W.grade, 20) || undefined, controlling: yn(W.controlling), payMethod: str(W.payMethod, 30) || undefined },
      hoursPerDay: optN(i.hoursPerDay), absenceHours: optN(i.absenceHours), insuredSalary: optN(i.insuredSalary), hishtalmutBase: optN(i.hishtalmutBase), severanceTaxFree: optN(i.severanceTaxFree),
      creditPoints: optN(i.creditPoints), workDays: optN(i.workDays), workHours: optN(i.workHours),
      payments: (Array.isArray(i.payments) ? i.payments : []).slice(0, 20).map((l: Record<string, unknown>) => ({ code: str(l.code, 4), label: str(l.label, 40), amount: amt(l.amount) || 0, taxValue: amt(l.taxValue) || 0, qty: optN(l.qty), rate: optN(l.rate), grossUp: optN(l.grossUp) })).filter((l) => l.label),
      pensionFunds: ded(i.pensionFunds), voluntary: ded(i.voluntary), employerPension: optN(i.employerPension), employerHishtalmut: optN(i.employerHishtalmut), employerSeverance: optN(i.employerSeverance), ytdPrev: ytdOf(i.ytdPrev), vacation: bal(i.vacation), sick: bal(i.sick),
    }
    return { input, problems: (c) => payslipProblems(input, c), html: (c, m) => payslipHtml(input, c, m), title: `תלוש שכר ${input.month} — ${input.employee.name}`, totals: payslipCalc(input) }
  }
  const input: PnlInput = {
    businessName: str(i.businessName), ownerName: str(i.ownerName), businessType: str(i.businessType, 20) || undefined,
    idNumber: String(i.idNumber ?? '').replace(/\D/g, '').slice(0, 9), fileNumber: str(i.fileNumber, 30) || undefined,
    from: String(i.from ?? ''), to: String(i.to ?? ''),
    revenue: lines(i.revenue), openingInv: amt(i.openingInv) || 0, purchases: lines(i.purchases), closingInv: amt(i.closingInv) || 0, expenses: lines(i.expenses),
  }
  return { input, problems: (c) => pnlProblems(input, c), html: (c, m) => pnlHtml(input, c, m), title: `דוח רווח והפסד — ${input.businessName} — ${input.from.slice(0, 7)} עד ${input.to.slice(0, 7)}`, totals: pnlTotals(input) }
}

export async function POST(req: Request) {
  const s = await effectiveSession(req)
  if (!s) return NextResponse.json({ code: 'unauthenticated', message: 'צריך להיכנס' }, { status: 401 })
  if (s.r !== 'owner') return NextResponse.json({ code: 'permission_denied', message: 'כלי רו״ח — רק דן' }, { status: 403 }) /* דן 22/12: "כניסה — רק אני" */
  const st = await crmSettings() as { cpa?: Partial<CpaProfile>; cpas?: Partial<CpaProfile>[] } & Parameters<typeof sessionPerms>[1]
  if (!sessionPerms(s, st).includes('clients')) return NextResponse.json({ code: 'permission_denied', message: 'אין הרשאה לכרטיסי לקוח' }, { status: 403 })
  const b = await req.json().catch(() => null) as { kind?: string; clientId?: string; clientName?: string; division?: string; cpaId?: string; input?: Record<string, unknown>; preview?: boolean } | null
  if (!b?.clientId || !/^[^/]{1,200}$/.test(b.clientId) || !b.input) return NextResponse.json({ code: 'invalid_argument', message: 'בקשה לא תקינה' }, { status: 400 })
  const kind: ReportKind = (['vat', 'payslip', 'balance', 'letter'] as const).find((k) => k === b.kind) ?? 'pnl'
  const R = parse(kind, b.input), cpa = cpaOf(st, b.cpaId) ?? {}
  const problems = R.problems(cpa)
  if (problems.length) return NextResponse.json({ code: 'invalid_argument', message: problems.join(' · '), problems }, { status: 422 })
  /* בדיקה צולבת מול הדוחות הקודמים של הלקוח (רווח והפסד / מע״מ / אישור) — לא חוסם, נכתב לרואה החשבון */
  const prior = await sql<{ data: { kind: ReportKind; input: unknown; createdAt?: string } }[]>`
    select data from crm_docs where coll = 'cpaReports' and deleted_at is null and data->>'clientId' = ${b.clientId} order by seq desc limit 40`.catch(() => [])
  const checks = crossCheck(kind, parse(kind, b.input).input, prior.map((r) => r.data as PriorReport))
  if (kind === 'payslip') { const P = R.input as PayslipInput; if (!P.ytdPrev) P.ytdPrev = payslipYtdFrom(prior.map((r) => r.data as PriorReport), P) } /* מצטבר מינואר: מהתלושים הקודמים של אותו עובד */
  if (!b.preview && !str(cpa.phone) && !str(cpa.email)) return NextResponse.json({ code: 'failed_precondition', message: 'חסר נייד או מייל של רואה החשבון — הגדרות ← רואי חשבון' }, { status: 412 })
  const reportId = kind + '-' + randomUUID().slice(0, 8), now = new Date()
  const html = R.html(cpa as CpaProfile, { reportId, preparedBy: s.l || s.k, createdAt: now.toISOString() })
  let bytes: Buffer
  try {
    bytes = await withPdfBrowser(async (browser) => {
      const ctx = await (await browser()).newContext({ locale: 'he-IL' })
      const page = await ctx.newPage()
      await page.setContent(html, { waitUntil: 'load', timeout: 20_000 })
      return Buffer.from(await withTimeout(page.pdf({ printBackground: true, preferCSSPageSize: true, margin: { top: '0', bottom: '0', left: '0', right: '0' } }), 45_000, 'הפקת ה-PDF'))
    })
  } catch (e) {
    return NextResponse.json({ code: 'unavailable', message: 'הפקת ה-PDF נכשלה: ' + (e as Error).message }, { status: 503 })
  }
  if (b.preview) return new NextResponse(new Uint8Array(bytes), { headers: { 'x-cross-check': encodeURIComponent(checks.join(' · ')).slice(0, 2000), 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${kind}-draft.pdf"`, 'cache-control': 'no-store' } })
  const fileId = await storeFile(bytes, reportId + '.pdf', 'application/pdf', 'sign-source')
  const r = await createEnvelope({
    clientDoc: b.clientId, clientName: str(b.clientName, 200) || REPORT_LABEL[kind], division: b.division === 'realestate' ? 'realestate' : 'finance',
    title: R.title.slice(0, 190), template: '', category: 'general', templateKey: 'cpa-' + kind, fields: {},
    pdf: { fileId, fields: reportSignFields(kind) as never },
    signers: [{ label: 'רואה החשבון', name: String(cpa.name), email: str(cpa.email) || null, phone: str(cpa.phone) || null, requireOtp: true }],
    notes: (kind === 'balance' && (R.input as BalanceInput).audited
      ? 'זה מאזן מבוקר: העמוד הראשון הוא דוח רואה החשבון המבקר בשמך. חתום רק אם ביקרת את המאזן בפועל — החתימה היא חוות הדעת שלך.'
      : 'נא לעבור על הדוח. החתימה מאשרת שהדוח נבדק ואושר על ידך.') + (checks.length ? ' ⚠ לבדיקתך: ' + checks.join(' · ') : ''), sentBy: s.l || s.k, sentByKey: s.k,
  }, now, new URL(req.url).origin)
  if ('error' in r) return NextResponse.json({ code: 'invalid_argument', message: r.error }, { status: 422 })
  await writeDoc('cpaReports/' + reportId, 'set', { kind, clientId: b.clientId, cpaId: cpa.id ?? null, input: R.input, totals: R.totals, envelopeId: r.envelopeId, fileId, status: 'sent', checks, createdAt: now.toISOString(), by: s.k },
    { by: s.k, via: 'api:cpa-' + kind })
  return NextResponse.json({ ok: true, reportId, envelopeId: r.envelopeId, links: r.links, warnings: r.warnings, checks })
}
