import { crmMode } from '@/lib/crm/store'
import { docReviewRun } from '@/lib/crm/doc-review'
import { runJob } from './run'

/**
 * סקירת מסמכים אוטומטית (דן 5/12: "כל מסמך שיהיה — יסקר, ישמור, וייתן לי בסוף מסמך מסכם · דוח אשראי שכבר במערכת — שימשך לסריקה").
 * כל 15 דקות: עד 4 מסמכים חדשים בריצה (תקרת Claude היומית שומרת על העלות), ניתוח + מסמך מסכם למי שגמר. lib/crm/doc-review.ts.
 * הנחיה 14: הג'וב לא מופיע בחלק ג' המקורי — דן ביקש במפורש (5/12/26).
 */
export async function docReviewJob(_asOf: string, opts: { now?: Date } = {}) {
  return runJob('doc_review', async () => {
    if ((await crmMode()) !== 'live') return { rowsTouched: 0, skipped: 'מצב שכפול' }
    const r = await docReviewRun(opts.now ?? new Date())
    return { rowsTouched: r.read + r.analyzed, detail: { ...r } }
  })
}
