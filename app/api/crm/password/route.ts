import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { changeOwnPassword, crmSettings, effectiveSession, throttle } from '@/lib/crm/auth'
import { writeDoc } from '@/lib/crm/store'

export const dynamic = 'force-dynamic'

/** כל עובד משנה את הסיסמה שלו: הנוכחית + חדשה. נבדק ונשמר בשרת (גיבוב בלבד) */
export async function POST(req: Request) {
  const s = await effectiveSession(req)
  if (!s) return NextResponse.json({ ok: false, error: 'צריך להיכנס' }, { status: 401 })
  const b = (await req.json().catch(() => null)) as { current?: string; next?: string } | null
  if (!b) return NextResponse.json({ ok: false, error: 'בקשה לא תקינה' }, { status: 400 })
  if (throttle('pw:' + s.k)) return NextResponse.json({ ok: false, error: 'יותר מדי ניסיונות — נסה שוב בעוד כמה דקות' }, { status: 429 })
  const r = changeOwnPassword(await crmSettings(), s, String(b.current ?? ''), String(b.next ?? ''), randomBytes(16).toString('hex'))
  throttle('pw:' + s.k, r.ok)
  if (!r.ok) return NextResponse.json(r, { status: 400 })
  await writeDoc('settings/main', 'update', { users: r.users })
  return NextResponse.json({ ok: true })
}
