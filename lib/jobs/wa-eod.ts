import { crmMode } from '@/lib/crm/store'
import { eodTick } from '@/lib/crm/wa-eod'
import { runJob } from './run'

/**
 * 🌙 סיכום סוף יום בוואטסאפ לדן ולניסים (דן 9/12: "כל יום ב-20:00 · מחולק לחלקים · אם לא הגבתי 10 דק׳ — עוד אחת"). כל 5 דקות:
 * בשעה שנקבעה (הגדרות ← waEod.time) חלק 1, ואחר כך החלק הבא אחרי 10 דקות בלי תגובה ("המשך" — מיד, ב-webhook). lib/crm/wa-eod.ts.
 * הנחיה 14: הג'וב לא מופיע בחלק ג' המקורי — דן ביקש במפורש (9/12/26), כמו wa_office.
 */
export async function waEodJob(_asOf: string, opts: { now?: Date } = {}) {
  return runJob('wa_eod', async () => {
    if ((await crmMode()) !== 'live') return { rowsTouched: 0, skipped: 'מצב שכפול' }
    const r = await eodTick(opts.now ?? new Date())
    return { rowsTouched: r.started.length + r.advanced.length, detail: r }
  })
}
