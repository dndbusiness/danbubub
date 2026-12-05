/**
 * סקירת מסמכים אוטומטית (דן 5/12: "הייתי רוצה שפשוט באופן אוטומטי כל מסמך שיהיה הוא יסקר, ישמור אותם באותו מסמך, וייתן לי בסוף
 * מסמך מסכם של כל המסמכים שאכן קיימים · סריקת דוח אשראי — גם אם יש במערכת דוח אשראי, הוא לא מושך אותו אוטומטית").
 * הכללים הטהורים. השרת: lib/crm/doc-review.ts, הג'וב doc_review. הפורמט של כל פריט = של הסקירה בדף (docReview ב-crm/harel-crm.html),
 * כך שהתצוגה, ה-PDF והניתוח בדף עובדים על מה שהג'וב קרא. Claude = הצעה בלבד (הנחיה 17).
 */

export interface DriveFile { id: string; name: string; mimeType: string; modifiedTime?: string; size?: string | number; folder?: string }
export interface ReviewItem {
  id: string; title: string; cat: string; rev?: string; auto?: boolean; at?: string
  type?: string; owner?: string; issuer?: string; period?: string; facts?: string[]; amounts?: string[]; issues?: string[]; summary?: string; error?: string; tries?: number
}
export interface DocReview { at?: string; by?: string; items: ReviewItem[]; analysis?: string; analysisAt?: string; partial?: boolean; scope?: string; auto?: boolean; summaryDoc?: { id: string; url?: string; at: string } | null }

const READABLE = /^(application\/pdf|image\/(jpeg|png|webp|gif)|application\/vnd\.google-apps\.document)$/
const SKIP_NAME = /^(סקירת מסמכים|סיכום מסמכים|harel-crm)/
export const MAX_BYTES = 15e6
/** המפתח של גרסת הקובץ — קובץ שהוחלף (תאריך שינוי אחר) נקרא שוב */
export const revOf = (f: Pick<DriveFile, 'modifiedTime'>) => String(f.modifiedTime ?? '')

/** אילו קבצים בתיקייה עוד לא נקראו (או השתנו מאז). שגיאה — עד 3 ניסיונות. הסקירה המסכמת עצמה לא נקראת */
export function toReview(files: DriveFile[], prev: DocReview | null | undefined): DriveFile[] {
  const by = new Map((prev?.items ?? []).map((it) => [it.id, it]))
  return files.filter((f) => READABLE.test(f.mimeType) && !SKIP_NAME.test(f.name) && !(Number(f.size) > MAX_BYTES))
    /* פריט מהסקירה הידנית בדף (בלי rev) שנקרא בהצלחה — לא נקרא שוב */
    .filter((f) => { const it = by.get(f.id); return !it || (it.rev !== undefined && it.rev !== revOf(f)) || (!!it.error && (it.tries ?? 1) < 3) })
}

const GUESS: [string, RegExp][] = [['appraisal', /שמא(ות|י)|appraisal/i], ['agreements', /הסכ(ם|מ)|יי?פוי כו?ח|התקשרות|כתב הסכמה|כתב הסמכה|הרשאה|agreement/i], ['property', /נסח|טאבו|חוזה רכישה|היתר|תשריט|נכס|משכנתא|רישום/i],
  ['income', /תלוש|משכורת|שכר|106|עו["״]?ש|עובר ושב|דפי חשבון|תדפיס|הכנס|פנסיה|קצבה|ביטוח לאומי/i], ['business', /דו["״]?ח כספי|מאזן|רווח (ו|ו-)?הפסד|מע["״]?מ|עוסק|ח\.?פ|התאגדות|רואה חשבון|רו["״]?ח|שומה/i],
  ['private', /ת\.?ז|תעודת זהות|ספח|רישיון|דרכון|נישואין|גירושין|אשראי|BDI/i]]
/** הקטגוריה — כמו docGuess בדף: לפי שם הקובץ, ואם לא — לפי הסוג ש-Claude זיהה */
export function catOf(title: string, type = ''): string { for (const s of [title, type]) { const g = GUESS.find(([, re]) => re.test(String(s ?? ''))); if (g) return g[0] } return 'other' }

/** דוח אשראי (נתוני אשראי / BDI) — כדי למשוך אותו לסריקת דוח האשראי בלי שיעלו אותו שוב */
export const isCreditReport = (it: Pick<ReviewItem, 'title' | 'type'>) => /דו["״]?ח\s*(נתוני\s*)?אשראי|נתוני אשראי|BDI|דן אנד ברדסטריט|כ\.?א\.?ל|credit report/i.test(String(it.title ?? '') + ' ' + String(it.type ?? ''))

/** פריט חדש / מעודכן נכנס במקום הקודם (לפי הקובץ); קבצים שכבר לא בתיקייה — יוצאים. סדר: לפי סדר הקבצים בתיקייה */
export function mergeItems(prev: ReviewItem[], fresh: ReviewItem[], present: string[] | null): ReviewItem[] {
  const m = new Map(prev.map((x) => [x.id, x])); for (const x of fresh) m.set(x.id, x)
  const keep = present ? new Set(present) : null, out = [...m.values()].filter((x) => !keep || keep.has(x.id))
  if (!present) return out
  const pos = new Map(present.map((id, i) => [id, i])); return out.sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9))
}

/** הניתוח של התיק צריך רענון: יש מסמכים שנקראו אחרי הניתוח האחרון, ואין מסמך שעוד ממתין לקריאה */
export function needsAnalysis(r: DocReview | null | undefined, pending: number): boolean {
  if (!r || pending > 0) return false
  const ok = r.items.filter((x) => !x.error); if (!ok.length) return false
  return !r.analysisAt || ok.some((x) => String(x.at ?? '') > String(r.analysisAt))
}

/** תשובת Claude למסמך → פריט (שדות לא תקינים נזרקים, אורכים מוגבלים) */
export function itemFrom(f: DriveFile, r: Record<string, unknown> | null, at: string): ReviewItem {
  const arr = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 6).map((x) => x.slice(0, 240))
  const s = (v: unknown, k = 160) => String(v ?? '').trim().slice(0, k)
  return { id: f.id, title: f.name, rev: revOf(f), auto: true, at, cat: catOf(f.name, s(r?.type)), type: s(r?.type), owner: s(r?.owner), issuer: s(r?.issuer), period: s(r?.period),
    facts: arr(r?.facts), amounts: arr(r?.amounts), issues: arr(r?.issues), summary: s(r?.summary, 600) }
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)
const CATS: [string, string][] = [['income', 'הכנסות'], ['appraisal', 'שמאות'], ['business', 'מסמכים עסקיים'], ['private', 'מסמכים פרטיים'], ['property', 'נכס'], ['agreements', 'הסכמי התקשרות'], ['other', 'מסמכים נוספים']]
/** המסמך המסכם (נשמר כ-Google Doc בתיקיית הלקוח ומתעדכן): אילו מסמכים יש, מה בכל אחד, ניתוח התיק. dd/mm/yyyy */
export function summaryHtml(name: string, r: DocReview, day: string): string {
  const dmy = day.split('-').reverse().join('/'), ok = r.items.filter((x) => !x.error)
  const byCat = CATS.map(([k, l]) => [l, r.items.filter((x) => (x.cat || 'other') === k)] as const).filter(([, xs]) => xs.length)
  return '<html><head><meta charset="utf-8"></head><body dir="rtl" style="font-family:Arial">' +
    '<h1>סקירת מסמכים וניתוח תיק — ' + esc(name) + '</h1><p>עודכן ' + dmy + ' · ' + r.items.length + ' מסמכים (' + ok.length + ' נקראו). נקרא על ידי Claude — הצעה לבדיקה, לא מסמך רשמי.</p>' +
    '<h2>אילו מסמכים יש</h2><ul>' + byCat.map(([l, xs]) => '<li><b>' + esc(l) + ' (' + xs.length + '):</b> ' + xs.map((x) => esc(x.title)).join(' · ') + '</li>').join('') + '</ul>' +
    '<h2>מה יש בכל מסמך</h2>' + r.items.map((x, i) => '<h3>' + (i + 1) + '. ' + esc(x.title) + '</h3>' + (x.error ? '<p>לא נקרא: ' + esc(x.error) + '</p>' :
      '<p>' + esc([x.type, x.owner && 'על שם ' + x.owner, x.issuer, x.period].filter(Boolean).join(' · ')) + '</p>' + (x.summary ? '<p>' + esc(x.summary) + '</p>' : '') +
      ([...(x.facts ?? []), ...(x.amounts ?? [])].length ? '<ul>' + [...(x.facts ?? []), ...(x.amounts ?? [])].map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') +
      ((x.issues ?? []).length ? '<p><b>לבדוק:</b> ' + (x.issues ?? []).map(esc).join(' · ') + '</p>' : ''))).join('') +
    (r.analysis ? '<h2>ניתוח התיק על בסיס המסמכים</h2>' + String(r.analysis).split('\n').map((l) => '<p>' + esc(l) + '</p>').join('') : '') + '</body></html>'
}
