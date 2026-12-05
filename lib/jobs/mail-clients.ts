import { crmMode } from '@/lib/crm/store'
import { mailClientsRun } from '@/lib/crm/mail-clients'
import { runJob } from './run'

/**
 * מיילים → כרטיס הלקוח (דן 5/12: "סינכרון של מיילים שנכנסים בשם לקוח — לשייך לכרטיס אוטומטית, התוכן, העדכונים, ניתוח של Claude ·
 * עדכונים מהקרנות יתועדו בכרטיס"). כל 15 דקות, כל חשבון גוגל מחובר עם Gmail. lib/crm/mail-clients.ts.
 * הנחיה 14: הג'וב לא מופיע בחלק ג' המקורי — דן ביקש במפורש (5/12/26).
 */
export async function mailClientsJob(_asOf: string, opts: { now?: Date } = {}) {
  return runJob('mail_clients', async () => {
    if ((await crmMode()) !== 'live') return { rowsTouched: 0, skipped: 'מצב שכפול' }
    const r = await mailClientsRun(opts.now ?? new Date())
    return { rowsTouched: r.added, ...(r.skipped ? { skipped: r.skipped } : {}), detail: { ...r } }
  })
}
