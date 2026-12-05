import { crmMode } from '@/lib/crm/store'
import { officeSettings, sendColl, sendEod } from '@/lib/crm/wa-office'
import { dueNow } from '@/lib/rules/wa-office'
import { runJob } from './run'

/**
 * וואטסאפ כמנהל המשרד (דן 5/12). כל 15 דקות; שולח רק בחלון של שעתיים מהשעות בהגדרות (lib/rules/wa-office.ts dueNow),
 * ופעם אחת ביום לכל סבב (waAsks/<סבב>-<יום>). סוף יום — א׳–ה׳ לכל איש צוות; גבייה — לדן, בתחילת השבוע כל השבוע ובשאר הימים מחר–מחרתיים.
 * הנחיה 14: הג'וב לא מופיע בחלק ג' המקורי — דן ביקש במפורש (5/12/26), כמו wa_warm.
 */
export async function waOfficeJob(_asOf: string, opts: { now?: Date } = {}) {
  return runJob('wa_office', async () => {
    if ((await crmMode()) !== 'live') return { rowsTouched: 0, skipped: 'מצב שכפול' }
    const now = opts.now ?? new Date(), cfg = await officeSettings()
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, x.value]))
    const today = p.year + '-' + p.month + '-' + p.day, due = dueNow(cfg, today, p.hour + ':' + p.minute)
    const eod = due.eod ? await sendEod(now) : null, coll = due.coll ? await sendColl(due.coll, now) : null
    return { rowsTouched: (eod?.sent.length ?? 0) + (coll?.sent ? 1 : 0), detail: { due, eod, coll } }
  })
}
