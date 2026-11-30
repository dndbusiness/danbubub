import { NextResponse } from 'next/server'
import { handleGreenWebhook, logWaEvent } from '@/lib/crm/whatsapp'
import { secretEq } from '@/lib/secret'

export const dynamic = 'force-dynamic'
export const maxDuration = 60 /* הורדת מסמך מוואטסאפ והעלאה לדרייב */

/**
 * Green-API → ה-CRM (דן 30/11). הכתובת שמזינים ב-Green-API (הגדרות המופע ← Webhook URL):
 *   https://<האתר>/api/whatsapp/green?key=<GREEN_API_WEBHOOK_SECRET>
 * מאובטח במפתח בכתובת (או Authorization: Bearer <אותו מפתח> — "webhookUrlToken" ב-Green-API).
 * כל הודעה נכנסת נשמרת בכרטיס הליד / הלקוח לפי הטלפון (מספר לא מוכר → ליד חדש), ומופיעה בהיסטוריית השיחה.
 * תמיד 200 על בקשה מאומתת — אחרת Green-API מנסה שוב שוב.
 */
function authorized(req: Request): boolean {
  const want = process.env.GREEN_API_WEBHOOK_SECRET
  if (!want) return false
  const u = new URL(req.url), q = u.searchParams.get('key') ?? '', h = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  return secretEq(q, want) || secretEq(h, want)
}

export async function GET(req: Request) {
  if (!process.env.GREEN_API_WEBHOOK_SECRET) return NextResponse.json({ ok: false, error: 'not configured' }, { status: 503 })
  return authorized(req) ? NextResponse.json({ ok: true, ready: true }) : NextResponse.json({ ok: false }, { status: 401 })
}

export async function POST(req: Request) {
  if (!process.env.GREEN_API_WEBHOOK_SECRET) return NextResponse.json({ ok: false, error: 'not configured' }, { status: 503 })
  if (!authorized(req)) return NextResponse.json({ ok: false }, { status: 401 })
  const now = new Date(); let body: unknown = null
  try { body = await req.json() } catch { return NextResponse.json({ ok: true }) }
  await logWaEvent({ source: 'green', body }, now)
  try { return NextResponse.json(await handleGreenWebhook(body, now)) } catch (e) { console.error('green webhook:', (e as Error).message); return NextResponse.json({ ok: true, error: 'internal' }) }
}
