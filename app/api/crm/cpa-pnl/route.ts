import { NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { crmSettings, effectiveSession, sessionPerms } from '@/lib/crm/auth'
import { writeDoc } from '@/lib/crm/store'
import { storeFile } from '@/lib/files'
import { withPdfBrowser, withTimeout } from '@/lib/pdf'
import { createEnvelope } from '@/lib/sign/store'
import { cpaSignFields, pnlHtml, pnlProblems, pnlTotals, type CpaProfile, type PnlInput, type PnlLine } from '@/lib/rules/cpa-pnl'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

/**
 * דוח רווח והפסד של רו"ח (דן 22/12) — POST { clientId, clientName, division, input, preview? }.
 * preview: מחזיר את ה-PDF (טיוטה, בלי חתימה) לצפייה. אחרת: PDF → נשלח לחתימת רואה החשבון (מערכת החתימות, קוד לנייד / מייל שלו)
 * ונרשם ב-cpaReports. רק מי שיש לו את אזור הלקוחות. פרטי רואה החשבון — settings.cpa (דן מזין בהגדרות).
 */
const lines = (a: unknown): PnlLine[] => (Array.isArray(a) ? a : []).slice(0, 40).map((l) => ({ label: String((l as PnlLine)?.label ?? '').trim().slice(0, 80), amount: Number((l as PnlLine)?.amount) }))
  .filter((l) => l.label || l.amount)

export async function POST(req: Request) {
  const s = await effectiveSession(req)
  if (!s) return NextResponse.json({ code: 'unauthenticated', message: 'צריך להיכנס' }, { status: 401 })
  const st = await crmSettings() as { cpa?: Partial<CpaProfile> } & Parameters<typeof sessionPerms>[1]
  if (!sessionPerms(s, st).includes('clients')) return NextResponse.json({ code: 'permission_denied', message: 'אין הרשאה לכרטיסי לקוח' }, { status: 403 })
  const b = await req.json().catch(() => null) as { clientId?: string; clientName?: string; division?: string; input?: Record<string, unknown>; preview?: boolean } | null
  if (!b?.clientId || !/^[^/]{1,200}$/.test(b.clientId) || !b.input) return NextResponse.json({ code: 'invalid_argument', message: 'בקשה לא תקינה' }, { status: 400 })
  const i = b.input
  const input: PnlInput = {
    businessName: String(i.businessName ?? '').trim().slice(0, 120), ownerName: String(i.ownerName ?? '').trim().slice(0, 120),
    idNumber: String(i.idNumber ?? '').replace(/\D/g, '').slice(0, 9), fileNumber: String(i.fileNumber ?? '').trim().slice(0, 30) || undefined,
    from: String(i.from ?? ''), to: String(i.to ?? ''),
    revenue: lines(i.revenue), openingInv: Number(i.openingInv) || 0, purchases: lines(i.purchases), closingInv: Number(i.closingInv) || 0, expenses: lines(i.expenses),
  }
  const cpa = st.cpa ?? {}
  const problems = pnlProblems(input, cpa)
  if (problems.length) return NextResponse.json({ code: 'invalid_argument', message: problems.join(' · '), problems }, { status: 422 })
  if (!b.preview && !String(cpa.phone ?? '').trim() && !String(cpa.email ?? '').trim()) return NextResponse.json({ code: 'failed_precondition', message: 'חסר נייד או מייל של רואה החשבון — הגדרות ← רואה חשבון' }, { status: 412 })
  const reportId = 'pnl-' + randomUUID().slice(0, 8), now = new Date()
  const html = pnlHtml(input, cpa as CpaProfile, { reportId, preparedBy: s.l || s.k, createdAt: now.toISOString() })
  let bytes: Buffer
  try {
    bytes = await withPdfBrowser(async (browser) => {
      const ctx = await (await browser()).newContext({ locale: 'he-IL' })
      const page = await ctx.newPage()
      await page.setContent(html, { waitUntil: 'load', timeout: 20_000 })
      return Buffer.from(await withTimeout(page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, margin: { top: '0', bottom: '0', left: '0', right: '0' } }), 45_000, 'הפקת ה-PDF'))
    })
  } catch (e) {
    return NextResponse.json({ code: 'unavailable', message: 'הפקת ה-PDF נכשלה: ' + (e as Error).message }, { status: 503 })
  }
  if (b.preview) return new NextResponse(new Uint8Array(bytes), { headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline; filename="pnl-draft.pdf"', 'cache-control': 'no-store' } })
  const title = `דוח רווח והפסד — ${input.businessName} — ${input.from.slice(0, 7)} עד ${input.to.slice(0, 7)}`.slice(0, 190)
  const fileId = await storeFile(bytes, reportId + '.pdf', 'application/pdf', 'sign-source')
  const r = await createEnvelope({
    clientDoc: b.clientId, clientName: String(b.clientName || input.ownerName).slice(0, 200), division: b.division === 'realestate' ? 'realestate' : 'finance',
    title, template: '', category: 'general', templateKey: 'cpa-pnl', fields: {},
    pdf: { fileId, fields: cpaSignFields() as never },
    signers: [{ label: 'רואה החשבון', name: String(cpa.name), email: String(cpa.email ?? '').trim() || null, phone: String(cpa.phone ?? '').trim() || null, requireOtp: true }],
    notes: 'נא לעבור על הדוח. החתימה מאשרת שהדוח נבדק על ידך.', sentBy: s.l || s.k, sentByKey: s.k,
  }, now, new URL(req.url).origin)
  if ('error' in r) return NextResponse.json({ code: 'invalid_argument', message: r.error }, { status: 422 })
  await writeDoc('cpaReports/' + reportId, 'set', { clientId: b.clientId, input, totals: pnlTotals(input), envelopeId: r.envelopeId, fileId, status: 'sent', createdAt: now.toISOString(), by: s.k },
    { by: s.k, via: 'api:cpa-pnl' })
  return NextResponse.json({ ok: true, reportId, envelopeId: r.envelopeId, links: r.links, warnings: r.warnings })
}
