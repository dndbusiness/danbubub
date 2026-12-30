/**
 * 🛡️ סנכרון טבלת לידים לא דורס ליד קיים (דן 30/12: "הסטטוסים של הלידים לא מדווחים כמו שצריך").
 *
 * מה קרה: מסך שלא החזיק את כל הלידים הריץ את סנכרון הטבלה. ליד שלא היה אצלו נחשב "חדש", והסנכרון
 * כתב אותו מחדש — סטטוס "חדש", האחראי של ברירת המחדל, הערה ריקה — על ליד שכבר טופל.
 *
 * הכלל: כתיבה של "ליד חדש" מהטבלה (source = 'sheet' עם resp — רק היצירה שולחת אחראי; עדכון של ליד מוכר לא שולח)
 * על ליד שכבר קיים = רק משלימה שדות שאין בו. שום ערך קיים (סטטוס, אחראי, הערה, תאריך, שם) לא מוחלף.
 * עדכון רגיל מהסנכרון (ליד שהמסך מכיר, op = update) — בלי שינוי.
 * פונקציה טהורה (tests/lead-sheet-guard.test.ts).
 */
type Doc = Record<string, unknown>

const blank = (v: unknown) => v === undefined || v === null || v === '' ||
  (Array.isArray(v) && !v.length) || (typeof v === 'object' && v !== null && !Array.isArray(v) && !Object.keys(v as object).length)

/** כתיבת יצירה מסנכרון הטבלה (מי שכתב חשב שהליד לא קיים) */
export function isSheetCreateWrite(data: unknown): boolean {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false
  const d = data as Doc
  return d.source === 'sheet' && 'resp' in d
}

/** הליד הקיים + רק מה שחסר בו מהכתיבה. log / stHist / calls — מצטרפים (protectDoc ממזג אחר כך) */
export function fillOnlyLead(prev: Doc, data: Doc): { doc: Doc; filled: string[]; kept: string[] } {
  const doc: Doc = { ...prev }, filled: string[] = [], kept: string[] = []
  for (const [k, v] of Object.entries(data)) {
    if (k === 'log' || k === 'stHist' || k === 'calls') { if (Array.isArray(v) && v.length) doc[k] = v; continue }
    if (k === 'updatedAt') continue
    if (blank(prev[k])) { if (!blank(v)) { doc[k] = v; filled.push(k) } }
    else if (!blank(v) && JSON.stringify(prev[k]) !== JSON.stringify(v)) kept.push(k)
  }
  return { doc, filled, kept }
}

/**
 * שחזור ליד שהסנכרון דרס (דן 30/12): הגרסה שלפני הדריסה (prev), מה שהדריסה כתבה (hit) והליד עכשיו (cur).
 * מוחזר רק שדה שעדיין בדיוק כמו שהדריסה השאירה אותו — מה שמישהו שינה אחר כך (סטטוס חדש, אחראי אחר) לא נוגעים.
 */
export function revertPatch(prev: Doc, hit: Doc, cur: Doc): Doc {
  const patch: Doc = {}
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  for (const k of new Set([...Object.keys(prev), ...Object.keys(hit)])) {
    if (k === 'updatedAt' || k === 'log' || k === 'stHist' || k === 'calls' || k === 'id') continue
    if (same(prev[k], hit[k])) continue
    if (!same(cur[k], hit[k])) continue
    if (prev[k] === undefined) continue
    patch[k] = prev[k]
  }
  return patch
}
