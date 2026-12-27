/**
 * חיבור ל-Postgres. עובד מול Postgres מקומי ומול Supabase (שניהם Postgres).
 * RLS ו-Auth של Supabase — שלב 10. עד אז: חיבור ישיר, משתמש מוגדר ידנית.
 */

import postgres from 'postgres'

type Sql = ReturnType<typeof postgres>

// singleton כדי שלא ייפתח pool חדש בכל hot-reload
const globalForDb = globalThis as unknown as { __harelSql?: Sql }

function connect(): Sql {
  if (globalForDb.__harelSql) return globalForDb.__harelSql
  // POSTGRES_URL — השם שהחיבור של Vercel ל-Supabase (Storage → Supabase) מייצר לבד. כשהוא קיים הוא גובר:
  // החיבור מנוהל ע"י Vercel ומתעדכן לבד, ו-DATABASE_URL ידני שנשאר מפעם היה מפנה למסד אחר בשקט
  const url = process.env.POSTGRES_URL || process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL לא מוגדר. ראו .env.example')
  // ה-pooler של Supabase (פורט 6543, מצב transaction) לא תומך ב-prepared statements
  const pooled = /:6543\b|pooler\.supabase|pgbouncer=true/.test(url)
  const client = postgres(url, {
    max: 5,
    /* 27/12 ("שמירות שנתקעות"): ב-pooler במצב transaction — שאילתה אחת בכל פעם לכל חיבור (בלי pipelining). ביומן של המסד:
       BEGIN שהגיע לחיבור שכבר באמצע טרנזקציה (25001) ובקשות שחיכו לתשובה עד ה-300 שנ׳ של Vercel.
       idle_timeout — חיבור שלא בשימוש נסגר אחרי 20 שנ׳ (פונקציה "קפואה" לא מחזיקה חיבור פתוח); connect_timeout — 10 שנ׳ ולא 30 */
    ...(pooled ? { prepare: false, max_pipeline: 1, idle_timeout: 20, connect_timeout: 10 } : {}),
    // NUMERIC → number. SPEC §11.5: הערכים נשמרים ב-NUMERIC(14,2); בקריאה
    // הם מומרים למספר JS עם 2 ספרות — בטוח לתצוגה, וכל חישוב עובר ב-lib/rules.
    types: { numeric: { to: 1700, from: [1700], serialize: (v: number) => String(v), parse: Number } },
    transform: { undefined: null },
  })
  globalForDb.__harelSql = client
  return client
}

/**
 * 27/12: בקשה שלא חזרה תוך ms — ה-pool של התהליך נסגר ונפתח מחדש בבקשה הבאה (חיבור שתשובה "נתקעה" בו
 * היה תוקע כל בקשה אחריו באותו תהליך עד ה-300 שנ׳), והבקשה נכשלת עם code = 'db_timeout' — הדף מקבל תשובה ולא מחכה 5 דקות.
 * מה שהספיק להישמר — נשמר (טרנזקציה של כתיבה מוגבלת בצד המסד, lib/crm/store.ts). לא מוחק שום דבר.
 */
export async function withDeadline<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, rej) => {
    timer = setTimeout(() => {
      const stuck = globalForDb.__harelSql
      if (stuck) { globalForDb.__harelSql = undefined; stuck.end({ timeout: 0 }).catch(() => {}) }
      console.error(JSON.stringify({ db: 'deadline', label, ms }))
      rej(Object.assign(new Error('השרת לא קיבל תשובה מהמסד בזמן — נסו שוב'), { code: 'db_timeout' }))
    }, ms)
  })
  try { return await Promise.race([p, late]) } finally { clearTimeout(timer) }
}

/**
 * החיבור נוצר בשימוש הראשון ולא בטעינת המודול.
 * `next build` מייבא כל route כדי לאסוף את נתוני העמודים; כשהחיבור נוצר
 * בטעינה, בנייה בלי DATABASE_URL נופלת — וזה בדיוק מה שקורה בפריסה מנוהלת,
 * שבה משתני הסביבה קיימים בזמן ריצה ולא בזמן הבנייה.
 */
export const sql: Sql = new Proxy((() => {}) as unknown as Sql, {
  apply: (_t, _this, args: unknown[]) => (connect() as unknown as (...a: unknown[]) => unknown)(...args),
  get: (_t, prop: string | symbol) => {
    const client = connect() as unknown as Record<string | symbol, unknown>
    const value = client[prop]
    return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(client) : value
  },
})

/**
 * המשתמש הפועל — SPEC §1.7 (מי שינה מה) ו-§11.4 (created_by).
 * עד שלב 10 (Auth) אין התחברות; המזהה מגיע מ-HAREL_ACTOR_ID או ממשתמש ה-seed.
 * הטריגרים ב-DB קוראים אותו מ-`app.current_user_id`.
 */
export const ACTOR_ID = process.env.HAREL_ACTOR_ID ?? '00000000-0000-4000-8000-000000000001'

/** מריץ פעולה בטרנזקציה עם המשתמש הפועל מוגדר — כל כתיבה עוברת דרך כאן. */
export async function withActor<T>(fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  return sql.begin(async (tx) => {
    await tx`select set_config('app.current_user_id', ${ACTOR_ID}, true)`
    return fn(tx)
  }) as Promise<T>
}
