import { NextResponse } from 'next/server'
import { effectiveSession } from '@/lib/crm/auth'
import { docReviewRun } from '@/lib/crm/doc-review'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

/** "סקור עכשיו" מכרטיס הלקוח — אותה פונקציה שהג'וב doc_review מריץ (הנחיה 20), רק ללקוח הזה, בלי לחכות לסבב. צוות בלבד. */
export async function POST(req: Request) {
  const s = await effectiveSession(req); if (!s || !['owner', 'admin', 'admin_re', 'partner'].includes(String(s.r))) return NextResponse.json({ ok: false, error: 'אין הרשאה' }, { status: 403 })
  const b = (await req.json().catch(() => null)) as { clientId?: string } | null
  if (!b?.clientId) return NextResponse.json({ ok: false, error: 'חסר לקוח' }, { status: 400 })
  const r = await docReviewRun(new Date(), { clientId: b.clientId, force: true, maxFiles: 8 })
  return NextResponse.json({ ok: !r.skipped, ...r })
}
