/**
 * שעות שקט ללקוחות (דן 14/12: "הודעות לא יבוצעו ללקוחות אחרי השעה 20:30, למעט הודעות יזומות ולא אוטומטיות").
 * בין from ל-to (שעון ישראל) — שום הודעה אוטומטית ללקוח / ליד: חימום, פולו אפ, פתיחה, הבוט, "קיבלנו", מסע לקוח.
 * הודעה שאדם שלח בעצמו מהמערכת — כן. הודעות לצוות (סיכום יום, מנהל המשרד) — לא בכלל הזה.
 * ההגדרה: settings.waQuiet = { from: 'HH:MM', to: 'HH:MM' }; ברירת מחדל 20:30–08:00.
 */
export interface QuietCfg { from: string; to: string }
const HM = /^([01]\d|2[0-3]):[0-5]\d$/
export function quietCfg(x: Partial<QuietCfg> | null | undefined): QuietCfg {
  return { from: HM.test(String(x?.from ?? '')) ? String(x!.from) : '20:30', to: HM.test(String(x?.to ?? '')) ? String(x!.to) : '08:00' }
}
/** השעה בישראל, HH:MM */
export const ilHm = (now: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)
/** האם hm בתוך שעות השקט (כולל טווח שחוצה חצות: 20:30–08:00) */
export function inQuiet(hm: string, c: QuietCfg = quietCfg(null)): boolean {
  if (c.from === c.to) return false
  return c.from < c.to ? hm >= c.from && hm < c.to : hm >= c.from || hm < c.to
}
/** מי שולח באופן אוטומטי (לא אדם): הבוט, "קיבלנו", חימום / פולו אפ / פתיחה, ג'ובים */
export const isAutoBy = (by: string) => /^(whatsapp|wa-|warm|auto|journey)/.test(String(by ?? ''))
export const quietText = (c: QuietCfg) => 'שעות שקט (' + c.from + '–' + c.to + ') — הודעות אוטומטיות ללקוחות לא נשלחות. הודעה שאתה שולח בעצמך — כן'
