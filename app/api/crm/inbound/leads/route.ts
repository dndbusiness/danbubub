import { NextResponse } from 'next/server'
import { throttle } from '@/lib/crm/auth'
import { connByKey, ingestLead } from '@/lib/crm/lead-api'
import { explodeDump } from '@/lib/rules/lead-supplier'

export const dynamic = 'force-dynamic'

/**
 * לידים ממערכות חיצוניות (ספקי לידים, דפי נחיתה, פייסבוק דרך Zapier / Make). התיעוד למשווקים: docs/LEADS_API.md.
 * מפתח: כותרת x-api-key, או Authorization: Bearer <מפתח>, או ?key=, או שדה key בתוך ה-POST עצמו (דן 2/12). מפתח לכל ספק — הגדרות ← "חיבור לידים (API)";
 * המפתח הישן LEADS_API_KEY (סביבה) ממשיך לעבוד.
 *   POST  ליד אחד (JSON / טופס רגיל / רק פרמטרים בכתובת, בלי גוף), או { leads: [...] } עד 100 בבת אחת.  ?dry_run=1 — בודק ומחזיר איך יישמר, בלי לשמור.
 *   GET   בדיקת חיבור: מחזיר את שם החיבור והשדות — בלי לשמור כלום.
 * אותו טלפון שכבר נכנס ב-10 הדקות האחרונות = אותו ליד (duplicate: true). כפילות מאוחרת יותר — מסומנת בדף כ"כפול".
 * עם המערכת של הספק (דן 3/12): lead_id = אותו ליד שוב → עדכון (updated); lead_status = הסיווג אצל הספק; history=1 + created_at = לידים מהעבר
 * (ליד שכבר אצלנו לפי הטלפון → merged). התיעוד לספק: docs/LEADS_API.md.
 */
const FIELDS = { lead_id: 'המזהה של הליד אצלכם — אותו מזהה שוב = עדכון', lead_status: 'הסיווג של הליד אצלכם', created_at: 'תאריך הליד (בהעברה רטרואקטיבית, עם history=1)', name: 'שם מלא (חובה: שם או טלפון)', phone: 'טלפון נייד (05XXXXXXXX / 972…)', email: 'מייל', campaign: 'קמפיין', ad: 'מודעה', city: 'עיר', type: 'סוג: נכסים / רכב / עסקים', notes: 'הערות', '*': 'כל שדה אחר נשמר כתשובה בכרטיס הליד' }
const ipOf = (req: Request) => (req.headers.get('x-forwarded-for') ?? '').split(',')[0]?.trim() || 'local'
const BODY_KEYS = ['key', 'api_key', 'apikey', 'apiKey', 'מפתח']
const keyOf = (req: Request, url: URL, body?: Record<string, unknown>) => {
  const fromBody = body && !Array.isArray(body) ? BODY_KEYS.map((k) => body[k]).find((v) => typeof v === 'string' && v.trim()) as string | undefined : undefined
  return req.headers.get('x-api-key') ?? req.headers.get('authorization') ?? url.searchParams.get('key') ?? fromBody ?? null
}

async function auth(req: Request, url: URL, body?: Record<string, unknown>) {
  const ip = ipOf(req), wait = throttle('leadapi:' + ip)
  if (wait) return { res: NextResponse.json({ ok: false, code: 'rate_limited', message: `יותר מדי ניסיונות עם מפתח שגוי — נסו בעוד ${wait} שניות` }, { status: 429 }) }
  const conn = await connByKey(keyOf(req, url, body))
  throttle('leadapi:' + ip, conn !== undefined)
  if (conn === undefined) return { res: NextResponse.json({ ok: false, code: 'unauthenticated', message: 'מפתח חסר או שגוי (x-api-key)' }, { status: 401 }) }
  return { conn }
}

export async function GET(req: Request) {
  const url = new URL(req.url), a = await auth(req, url); if ('res' in a) return a.res
  return NextResponse.json({ ok: true, connection: a.conn ? a.conn.name : 'מפתח כללי', division: a.conn?.division ?? null, fields: FIELDS })
}

export async function POST(req: Request) {
  const url = new URL(req.url)
  let body: Record<string, unknown> = {}
  try {
    const ct = (req.headers.get('content-type') ?? '').toLowerCase()
    if (ct.includes('json')) body = await req.json()
    else if (ct.includes('multipart/form-data')) body = Object.fromEntries((await req.formData()).entries()) as Record<string, unknown>
    else {
      /* טופס רגיל (name=…&phone=…), טקסט, או בלי גוף בכלל — רק פרמטרים בכתובת (?name=…&phone=…) */
      const t = (await req.text()).trim()
      /* טקסט של "שאלה: תשובה" בכל שורה (ליד שהועתק כמו שהוא) → שדות */
      body = !t ? {} : /^[[{]/.test(t) ? JSON.parse(t) : (explodeDump(t) ?? Object.fromEntries(new URLSearchParams(t).entries()))
    }
  } catch {
    const a0 = await auth(req, url); if ('res' in a0) return a0.res
    return NextResponse.json({ ok: false, code: 'invalid_argument', message: 'גוף הבקשה לא נקרא (JSON, טופס או פרמטרים בכתובת)' }, { status: 400 })
  }
  const a = await auth(req, url, body); if ('res' in a) return a.res
  /* המפתח לא נשמר בליד */
  if (body && !Array.isArray(body)) for (const k of BODY_KEYS) delete body[k]
  const dry = /^(1|true|yes)$/i.test(url.searchParams.get('dry_run') ?? String((body as Record<string, unknown>)?.dry_run ?? ''))
  const extra = Object.fromEntries([...url.searchParams].filter(([k]) => !['key', 'dry_run'].includes(k)))
  const now = new Date()
  const many = Array.isArray(body) ? body : Array.isArray(body.leads) ? body.leads as unknown[] : null
  if (many) {
    if (many.length > 100) return NextResponse.json({ ok: false, code: 'invalid_argument', message: 'עד 100 לידים בבקשה' }, { status: 400 })
    const results = []
    /* שדות ברמה העליונה (history, קמפיין…) חלים על כל ליד בקבוצה; שדה בליד עצמו גובר */
    const top = Array.isArray(body) ? {} : Object.fromEntries(Object.entries(body).filter(([k]) => k !== 'leads'))
    for (const one of many) results.push(one && typeof one === 'object' ? await ingestLead({ ...extra, ...top, ...(one as Record<string, unknown>) }, a.conn, now, dry) : { ok: false, status: 400, code: 'invalid_argument', message: 'ליד לא תקין' })
    return NextResponse.json({ ok: results.every((r) => r.ok), results: results.map((r) => r.ok ? r : { ok: false, code: r.code, message: r.message }) })
  }
  const r = await ingestLead({ ...extra, ...body }, a.conn, now, dry)
  if (!r.ok) return NextResponse.json({ ok: false, code: r.code, message: r.message }, { status: r.status })
  return NextResponse.json(r, { status: r.created ? 201 : 200 })
}
