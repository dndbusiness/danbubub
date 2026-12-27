import { NextResponse } from 'next/server'
import { changesSince } from '@/lib/crm/store'
import { sql, withDeadline } from '@/lib/db'
import { waInternalFor, type StaffSettings } from '@/lib/rules/wa-docs'
import { staffHasMoney } from '@/lib/crm/auth'
import { canRead, crmSettings, effectiveSession, gateCookie, gatePassed, sanitizeSettings, sessionPerms } from '@/lib/crm/auth'

export const dynamic = 'force-dynamic'

/**
 * מה השתנה במסמכי ה-CRM אחרי seq — הדף מושך את זה כל כמה שניות (במקום האזנה בזמן אמת).
 * רק מה שהתפקיד של מי שנכנס רשאי לקרוא; לפני כניסה — ההגדרות בלבד (בלי גיבובי הסיסמאות), כדי שמסך הכניסה יעלה.
 */
async function handle(req: Request) {
  const url = new URL(req.url)
  const after = Math.max(0, Number(url.searchParams.get('after')) || 0)
  const colls = url.searchParams.get('colls')?.split(',').filter(Boolean) ?? null
  try {
    const s = await effectiveSession(req), gate = await gatePassed(req)
    /* לפני כניסה ובלי שער המשרד — מסך הכניסה צריך רק לדעת שיש סיסמה (lock בלי הגיבוב). שום דבר אחר מההגדרות.
       seq לא מתקדם; אחרי הכניסה הדף נטען מחדש ומקבל הכל */
    if (!s && !gate) {
      const lk = sanitizeSettings({ lock: (await crmSettings()).lock } as never) as { lock?: unknown }
      return NextResponse.json({ changes: lk.lock ? [{ coll: 'settings', id: 'main', seq: 0, data: { lock: lk.lock } }] : [], seq: after, more: false, session: null })
    }
    /* דן 22/12 ("לרמי לא נפתחת המערכת"): עוגיית הכניסה פגה ועוגיית שער המשרד נשארה — בלי כניסה אין מה לקרוא חוץ מההגדרות
       (canRead). קודם זה עבר על כל המסד בדפים של 2.5MB רק כדי לזרוק הכל, ומסך הכניסה לא עלה ("לא נטען אחרי 20 שנ׳").
       עכשיו — ההגדרות בלבד, מיד; seq לא מתקדם (אחרי הכניסה הדף נטען מחדש ומקבל הכל) */
    if (!s) {
      if (after > 0) return NextResponse.json({ changes: [], seq: after, more: false, session: null })
      return NextResponse.json({ changes: [{ coll: 'settings', id: 'main', seq: 0, data: sanitizeSettings(await crmSettings() as never) }], seq: 0, more: false, session: null })
    }
    /* דן 17/12: "סנכרון מלא שכלום לא מתפספס" — כמה מסמכים יש בכל אוסף (מה שהתפקיד רואה), כדי שהדף ישווה ויטען מחדש אם חסר */
    if (url.searchParams.get('counts') === '1' && s) {
      const st0 = s.r !== 'owner' ? await crmSettings() : null, perms0 = sessionPerms(s, st0)
      const hide = st0 && !staffHasMoney(st0, s.k)
      const rows = await sql<{ coll: string; n: number }[]>`select coll, count(*)::int as n from crm_docs where deleted_at is null group by coll`
      const counts = Object.fromEntries(rows.filter((r) => canRead(s, r.coll, perms0) && !(hide && (r.coll === 'waMsgs' || r.coll === 'waChats'))).map((r) => [r.coll, r.n]))
      return NextResponse.json({ counts })
    }
    const { changes: all, more } = await changesSince(after, colls)
    const st = s && s.r !== 'owner' ? await crmSettings() : null, perms = s ? sessionPerms(s, st) : null
    /* דן 13/12: בלי גישה לכספים — בלי השיחות הפנימיות בוואטסאפ (סיכום יום עם כספים, גבייה, דוחות לדן / לניסים) */
    const hideWa = s && st && !staffHasMoney(st, s.k) ? (c: { coll: string; data: unknown }) => (c.coll === 'waMsgs' || c.coll === 'waChats') && waInternalFor(st as StaffSettings, c.data as never, s.k) : null
    const changes = all.filter((c) => canRead(s, c.coll, perms) && !(hideWa && hideWa(c))).map((c) => (c.coll === 'settings' && c.data ? { ...c, data: sanitizeSettings(c.data) } : c))
    // seq מתקדם גם על מה שסונן — אחרת הדף היה מבקש אותו שוב ושוב
    const seq = all.reduce((m, c) => Math.max(m, c.seq), after) /* מה שנשלח שוב מהדקות האחרונות לא מחזיר אחורה */
    const res = NextResponse.json({ changes, seq, more, session: s ? { key: s.k, role: s.r, divs: s.d, perms } : null })
    if (s && s.r === 'owner' && !gate) { const gc = await gateCookie(new URL(req.url).protocol === 'https:'); if (gc) res.headers.append('set-cookie', gc) }
    return res
  } catch (e) {
    return NextResponse.json({ code: 'unavailable', message: (e as Error).message }, { status: 503 })
  }
}

/** 27/12 ("שמירות שנתקעות"): תשובה תוך 45 שנ׳ — לא 300 שנ׳ של Vercel. נתקע → 503 עם הסבר, והדף מציג "נכשלה — נסה שוב" (lib/db.ts withDeadline) */
export async function GET(req: Request) {
  try { return await withDeadline(handle(req), 45_000, 'sync') }
  catch (e) {
    if ((e as { code?: string }).code !== 'db_timeout') throw e
    return NextResponse.json({ code: 'unavailable', message: (e as Error).message }, { status: 503 })
  }
}
