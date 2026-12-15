import { NextResponse } from 'next/server'
import { effectiveSession } from '@/lib/crm/auth'

export const dynamic = 'force-dynamic'

/**
 * תקלות מהדף (דן 15/12: "טוען…" בלי סוף בנייד) — נרשמות ביומן השרת (Vercel → Logs) כדי שיהיה מה לבדוק.
 * רק הודעת השגיאה, המסך והדפדפן. בלי נתוני לקוחות.
 */
export async function POST(req: Request) {
  const s = await effectiveSession(req).catch(() => null)
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!b) return NextResponse.json({ ok: false }, { status: 400 })
  const str = (v: unknown, n: number) => String(v ?? '').slice(0, n)
  console.error(JSON.stringify({ clientError: str(b.kind, 20), user: s?.k ?? null, view: str(b.view, 30), ready: !!b.ready, msg: str(b.msg, 300), stack: str(b.stack, 1200), ua: str(b.ua, 160) }))
  return NextResponse.json({ ok: true })
}
