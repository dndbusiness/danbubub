import { sql } from '@/lib/db'

/** חלק ג' — "כל ריצה נרשמת ב-scheduled_jobs_log (התחלה, סיום, סטטוס, שורות שנגעו, שגיאה)". */
/** חלק ג' הוא המקור היחיד לאוטומציות (הנחיה 14) — אין כאן שם שלא מופיע שם. */
export type JobName =
  | 'gmail_scan' | 'drive_intake_scan' | 'day_close' | 'alerts_eval' | 'daily_summary' | 'anchor_reminder'
  | 'calendar_sync' | 'weekly_report' | 'pnl_draft' | 'pnl_final' | 'accountant_pack' | 'deal_decay' | 'db_backup'
  | 'greeninvoice_import' | 'wise_import' | 'payroll_reminder' | 'accountant_payroll_send'
  | 'reports_to_drive' | 'cold_backup'
  /** שלב המעבר מהדף ב-Claude — לא בחלק ג' המקורי; נוסף באישור דן (09/10/26) ונעצר לבד אחרי המעבר. */
  | 'crm_mirror'
  /** שעון נוכחות כשהמערכת סגורה — לא בחלק ג' המקורי; סטייה שדן אישר (17/10/26). */
  | 'attendance_watch'
  /** חימום לידים בוואטסאפ — לא בחלק ג' המקורי; דן ביקש במפורש (2/12/26). */
  | 'wa_warm'
  /** סנכרון וואטסאפ — webhook + השלמה מהיומן של Green; דן ביקש במפורש (2/12/26). */
  | 'wa_sync'
  | 'wa_office'
  | 'wa_eod'
  | 'doc_review'
  | 'mail_clients'
  /** סריקה ושחזור של מה שהמערכת הורידה לבד — דן ביקש במפורש (17/12/26). ידני בלבד, לא מתוזמן */
  | 'data_scan' | 'data_repair'
  /** העברת לידים לרמי — דן ביקש במפורש (17/12/26). ידני בלבד */
  | 'rami_leads' | 'rami_leads_scan'
  /** רמי — דן ביקש במפורש (21/12/26): בדיקת המשתמש וההעברה ידניות; rami_auto כל 15 דק׳ (שיוך ליד עד 100K) */
  | 'rami_check' | 'rami_na' | 'rami_auto' | 'vc_check' | 'vc_ext_sync' | 'vc_cdr_check'
  /** השוואת הכספים לתאריכים קודמים — דן ביקש במפורש (17/12/26). ידני, רק סופר */
  | 'fin_gap_scan' | 'fin_dump_mail' | 'sync_selftest'
  /** עדכון v_deal_month במסד (18/12/26): הדוח השבועי / ההתראות / היומן עברו 60 שנ׳ בכרטיס ניסים. ידני בלבד, לא מוחק כלום */
  | 'views_apply'
  /** מאיפה נכנסים הלידים ולאיזה ספק הם נספרים — דן שאל (24/12/26) "למה אבינועם נעלם". ידני, רק סופר */
  | 'lead_src_check'
  /** הספק המקורי של לידים ישנים מיומן השינויים — דן אישר (25/12/26): "לא לגרוס כלום מכל מקור". ידני; fill רק מוסיף */
  | 'lead_origin_scan' | 'lead_origin_fill'
  /** לפני כרטיס לקוח "מצב אחד" ורשימת "נדחו" — דן 26/12: "תיקים שהשדות בהם סותרים: לא לתקן לבד, רק לומר כמה יש". ידני, רק סופר */
  | 'status_scan'
  /** דן 30/12: "הסטטוסים של הלידים לא מדווחים כמו שצריך" — סנכרון טבלה ממסך חלקי כתב לידים קיימים כ"חדש". ידני: scan סופר, lead_revert מחזיר רק מה שלא שונה מאז */
  | 'lead_revert_scan' | 'lead_revert'

export interface JobOutcome { rowsTouched: number; detail?: Record<string, unknown>; skipped?: string }

export async function runJob<T extends JobOutcome>(name: JobName, fn: () => Promise<T>): Promise<T> {
  const [log] = await sql<{ id: number }[]>`insert into scheduled_jobs_log (job_name) values (${name}) returning id`
  try {
    const out = await fn()
    await sql`
      update scheduled_jobs_log
      set finished_at = now(), status = ${out.skipped ? 'skipped' : 'succeeded'}, rows_touched = ${out.rowsTouched},
          error = ${out.skipped ?? null}, detail = ${out.detail ? sql.json(out.detail as never) : null}
      where id = ${log!.id}`
    return out
  } catch (e) {
    await sql`update scheduled_jobs_log set finished_at = now(), status = 'failed', error = ${(e as Error).message} where id = ${log!.id}`
    throw e
  }
}

export async function lastJobRuns(days = 7) {
  return sql<{ job_name: string; runs_7d: number; succeeded: number; failed: number; last_run_at: string | null; last_success_at: string | null; last_error: string | null }[]>`
    select job_name, runs_7d::int, succeeded::int, failed::int, last_run_at::text, last_success_at::text, last_error from v_system_health order by job_name`
}
