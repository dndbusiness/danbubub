/**
 * הודעות וואטסאפ אוטומטיות ללקוחות — רק באישור (דן 17/12: "שלא ישלח וואטסאפ ללקוח באוטומציה — מסמכים וכו' — רק כאשר
 * מאשרים את ההודעה: אני, רמי, ניסים או הדס").
 * כל הודעה שהמערכת יוצרת לבד (בוט, "קיבלנו", חימום, פולו אפ, הודעת פתיחה) ללקוח / ליד — לא יוצאת; נכנסת לרשימת
 * "לאישור" (waApprove). אחד מהארבעה מאשר (אפשר לערוך) / מדלג. לצוות — כמו קודם. הודעה שאדם שולח בעצמו — כמו קודם.
 */
import { createHash } from 'node:crypto'
import { isAutoBy } from './wa-quiet'

export const APPROVERS = ['dan', 'rami', 'nissim', 'hadas'] as const
const NAMES = /^(דן|רמי|ניסים|הדס)(\s|$)/

/** ההגדרה: settings.waApproval !== false (ברירת מחדל — הכל באישור) */
export const approvalOn = (st: { waApproval?: unknown } | null | undefined) => (st?.waApproval as unknown) !== false

/** האם ההודעה הזו צריכה אישור: אוטומטית + לא לצוות + ההגדרה פעילה */
export function needsApproval(by: string, toStaff: boolean, st: { waApproval?: unknown } | null | undefined): boolean {
  return isAutoBy(by) && !toStaff && approvalOn(st)
}

/** מזהה קבוע להודעה — אותה הודעה מאותו מקור לא נכנסת לרשימה פעמיים (ג'וב שרץ שוב, בוט שנקרא שוב) */
export function approveId(o: { phone: string; text?: string; by: string; dedup?: string }): string {
  return 'ap-' + createHash('sha1').update(o.dedup ? 'd:' + o.dedup : 'p:' + o.phone + '|' + o.by + '|' + String(o.text ?? '')).digest('hex').slice(0, 24)
}

/** מי רשאי לאשר: דן (בעלים), רמי, ניסים, הדס — לפי שם המשתמש, ה"מסלול" (resp) או השם בכרטיס המשתמש; או מי שדן הוסיף (settings.waApprovers) */
export function canApprove(s: { k: string; r: string } | null, st: { users?: { username?: string; resp?: string; label?: string; deletedAt?: string | null }[]; waApprovers?: unknown } | null | undefined): boolean {
  if (!s) return false
  if (s.r === 'owner') return true
  const extra = Array.isArray(st?.waApprovers) ? (st!.waApprovers as unknown[]).map(String) : []
  if ((APPROVERS as readonly string[]).includes(s.k) || extra.includes(s.k)) return true
  const u = (st?.users ?? []).find((x) => x && !x.deletedAt && String(x.username ?? '').trim().toLowerCase() === s.k)
  return !!u && (((APPROVERS as readonly string[]).includes(String(u.resp ?? ''))) || NAMES.test(String(u.label ?? '').trim()))
}

/** מאיפה ההודעה — לתצוגה ברשימה */
export function approveWhy(by: string): string {
  const b = String(by ?? '')
  if (/^warm/.test(b)) return 'חימום / פולו אפ / הודעת פתיחה'
  if (/bot/.test(b)) return 'הבוט — תשובה ללקוח'
  if (/^journey/.test(b)) return 'מסע לקוח'
  return 'הודעה אוטומטית'
}
