import { leadOriginJob } from '@/lib/jobs/lead-origin'
import { leadSrcCheckJob } from '@/lib/jobs/lead-src-check'
import { leadRevertJob } from '@/lib/jobs/lead-sheet-revert'
import { statusScanJob } from '@/lib/jobs/status-scan'
import { NextResponse } from 'next/server'
import { envSecret, secretEq } from '@/lib/secret'
import { githubOidc } from '@/lib/gh-oidc'
import { dayCloseJob } from '@/lib/jobs/day-close'
import { alertsEvalJob } from '@/lib/jobs/alerts-eval'
import { anchorReminderJob } from '@/lib/jobs/anchor-reminder'
import { dailySummaryJob } from '@/lib/jobs/daily-summary'
import { gmailScanJob } from '@/lib/jobs/gmail-scan'
import { driveIntakeScanJob } from '@/lib/jobs/drive-intake-scan'
import { calendarSyncJob } from '@/lib/jobs/calendar-sync'
import { accountantPackJob, pnlReportJob, weeklyReportJob } from '@/lib/jobs/reports'
import { dbBackupJob, dealDecayJob } from '@/lib/jobs/maintenance'
import { backupDue } from '@/lib/rules/backup-due'
import { writeDoc } from '@/lib/crm/store'
import { sql } from '@/lib/db'
import { greenInvoiceImportJob } from '@/lib/jobs/greeninvoice'
import { wiseImportJob } from '@/lib/jobs/wise'
import { accountantPayrollSendJob, payrollReminderJob } from '@/lib/jobs/payroll'
import { coldBackupJob, reportsToDriveJob } from '@/lib/jobs/backup'
import { dataRepairJob } from '@/lib/jobs/data-repair'
import { ramiAutoJob, ramiCheckJob, ramiNoAnswerJob } from '@/lib/jobs/rami'
import { vcCdrCheckJob, vcCheckJob, vcExtSyncJob } from '@/lib/jobs/vc-check'
import { ramiLeadsJob } from '@/lib/jobs/rami-leads'
import { finGapsJob } from '@/lib/jobs/fin-gaps'
import { finDumpJob } from '@/lib/jobs/fin-dump'
import { crmMirrorJob } from '@/lib/jobs/crm-mirror'
import { attendanceWatchJob } from '@/lib/jobs/attendance-watch'
import { waWarmJob } from '@/lib/jobs/wa-warm'
import { waOfficeJob } from '@/lib/jobs/wa-office'
import { waEodJob } from '@/lib/jobs/wa-eod'
import { docReviewJob } from '@/lib/jobs/doc-review'
import { mailClientsJob } from '@/lib/jobs/mail-clients'
import { viewsApplyJob } from '@/lib/jobs/views-apply'
import { syncSelftestJob } from '@/lib/jobs/sync-selftest'
import { waSyncJob } from '@/lib/jobs/wa-sync'

export const dynamic = 'force-dynamic'

/**
 * הפעלת ג'וב מחלק ג' של ה-ADDENDUM דרך HTTP — כך ה-cron (Supabase / GitHub Actions / crontab)
 * מריץ את אותו קוד שהמסך מריץ. מוגן ב-JOBS_SECRET (header `x-jobs-secret`; לא בכתובת — כתובות נשמרות ביומני גישה).
 *   POST /api/jobs/day_close?date=YYYY-MM-DD
 */
const JOBS = {
  day_close: (d: string) => dayCloseJob(d),
  alerts_eval: (d: string) => alertsEvalJob(d),
  anchor_reminder: (d: string) => anchorReminderJob(d),
  daily_summary: (d: string) => dailySummaryJob(d),
  gmail_scan: (d: string) => gmailScanJob(d),
  drive_intake_scan: (d: string) => driveIntakeScanJob(d),
  calendar_sync: (d: string) => calendarSyncJob(d),
  weekly_report: (d: string) => weeklyReportJob(d),
  pnl_draft: (d: string) => pnlReportJob(d, 'draft'),
  pnl_final: (d: string) => pnlReportJob(d, 'final'),
  accountant_pack: (d: string) => accountantPackJob(d),
  deal_decay: (d: string) => dealDecayJob(d),
  db_backup: (d: string) => dbBackupJob(d),
  /** דן 17/12: "אין גיבוי עדכני" — כל 15 דק׳: אם עוד לא נשמר היום (שעון ישראל, מ-03:00) עותק בדרייב / במייל, מריץ את db_backup עכשיו */
  db_backup_ensure: async () => {
    const [r] = await sql<{ data: Record<string, unknown> }[]>`select data from crm_docs where coll = 'runs' and doc_id = 'drive' and deleted_at is null`
    const now = new Date(), due = backupDue((r?.data ?? null) as never, now)
    if (!due.due) return { rowsTouched: 0, skipped: due.why }
    await writeDoc('runs/drive', 'update', { tryAt: now.toISOString() }, { via: 'job' }).catch(() => {})
    const out = await dbBackupJob(due.day)
    return { ...out, ensure: due.why }
  },
  greeninvoice_import: (d: string) => greenInvoiceImportJob(d),
  wise_import: (d: string) => wiseImportJob(d),
  payroll_reminder: (d: string) => payrollReminderJob(d),
  accountant_payroll_send: (d: string) => accountantPayrollSendJob(d),
  reports_to_drive: (d: string) => reportsToDriveJob(d),
  cold_backup: (d: string) => coldBackupJob(d),
  crm_mirror: (d: string) => crmMirrorJob(d),
  /** לא בחלק ג' — סטייה שדן אישר (17/10/26): נוכחות כשהמערכת סגורה */
  attendance_watch: (d: string) => attendanceWatchJob(d),
  wa_warm: (d: string) => waWarmJob(d),
  wa_sync: (d: string) => waSyncJob(d),
  wa_office: (d: string) => waOfficeJob(d),
  wa_eod: (d: string) => waEodJob(d),
  doc_review: (d: string) => docReviewJob(d),
  mail_clients: (d: string) => mailClientsJob(d),
  /** דן 17/12: סריקה (ספירה בלבד) / שחזור של מה שהמערכת הורידה לבד. ידני — workflow_dispatch או מהמסך */
  data_scan: (d: string) => dataRepairJob(d, false),
  data_repair: (d: string) => dataRepairJob(d, true),
  /** דן 17/12: 100 לידים של אפטר יו עד 100K מתחילת החודש → רמי (מהחדש לישן). ידני */
  rami_leads_scan: (d: string) => ramiLeadsJob(d, false),
  rami_leads: (d: string) => ramiLeadsJob(d, true),
  rami_check: (d: string) => ramiCheckJob(d),
  lead_src_check: (d: string) => leadSrcCheckJob(d),
  status_scan: () => statusScanJob(),
  /** דן 30/12: לידים שסנכרון טבלה ממסך חלקי כתב כ"חדש" — scan סופר, lead_revert מחזיר. ידני */
  lead_revert_scan: () => leadRevertJob(false),
  lead_revert: () => leadRevertJob(true),
  lead_origin_scan: () => leadOriginJob(false),
  lead_origin_fill: () => leadOriginJob(true),
  rami_na: (d: string) => ramiNoAnswerJob(d),
  rami_auto: () => ramiAutoJob(),
  vc_check: () => vcCheckJob(),
  vc_ext_sync: () => vcExtSyncJob(),
  vc_cdr_check: () => vcCdrCheckJob(),
  /** דן 17/12: הכספים ב-13/11, 24/11, 1/12 מול היום — ספירות בלבד. ידני */
  fin_gap_scan: (d: string) => finGapsJob(d),
  /** דן 17/12 (הנחיות שחזור, שלב 1): כל התנועות בשרת + ההיסטוריה — במייל לדן בלבד; בלוג רק ספירות. ידני */
  fin_dump_mail: (d: string) => finDumpJob(d),
  sync_selftest: () => syncSelftestJob(Number(process.env.SYNC_SELFTEST_BYTES) || undefined),
  /** 18/12: v_deal_month מהיר (כרטיס ניסים עבר 60 שנ׳). ידני, create or replace בלבד */
  views_apply: (d: string) => viewsApplyJob(d),
} as const

/**
 * הרשאה: אסימון OIDC של GitHub Actions (`x-gh-oidc`, בלי סוד), או `x-jobs-secret`, או `Authorization: Bearer $CRON_SECRET`
 * (הפורמט ש-Vercel Cron שולח). בלי סוד מוגדר — רק בפיתוח. רווחים בקצוות לא נחשבים (lib/secret.ts).
 */
async function authorized(req: Request): Promise<{ ok: boolean; why?: Record<string, boolean | string> }> {
  const secret = envSecret('JOBS_SECRET'), cronSecret = envSecret('CRON_SECRET')
  const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const given = req.headers.get('x-jobs-secret') ?? ''
  if (secretEq(given, secret) || secretEq(bearer, secret) || secretEq(bearer, cronSecret)) return { ok: true }
  // GitHub Actions של המאגר הזה, מ-main — בלי סוד משותף (lib/gh-oidc.ts)
  const oidc = await githubOidc(req)
  if (oidc.ok) return { ok: true }
  if (!secret && !cronSecret && process.env.NODE_ENV !== 'production') return { ok: true }
  // לאבחון בלי לחשוף את הסוד: רק מה הגיע ומה מוגדר — אף פעם לא ערכים
  return { ok: false, why: { serverHasSecret: Boolean(secret || cronSecret), sentJobsHeader: Boolean(given.trim()), sentBearer: Boolean(bearer.trim()), oidc: oidc.reason } }
}

async function run(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const auth = await authorized(req)
  if (!auth.ok) return NextResponse.json({ error: 'לא מורשה', ...auth.why }, { status: 401 })
  const { name } = await params
  const job = JOBS[name as keyof typeof JOBS]
  if (!job) return NextResponse.json({ error: `ג'וב לא מוכר: ${name}`, jobs: Object.keys(JOBS) }, { status: 404 })
  const date = new URL(req.url).searchParams.get('date') ?? new Date().toISOString().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: 'date בפורמט YYYY-MM-DD' }, { status: 400 })
  try {
    const out = await job(date)
    return NextResponse.json({ job: name, date, ...out })
  } catch (e) {
    return NextResponse.json({ job: name, date, error: (e as Error).message }, { status: 500 })
  }
}

export const POST = run
/** Vercel Cron שולח GET. אותה פעולה בדיוק. */
export const GET = run
