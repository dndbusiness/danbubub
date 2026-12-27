import { NextResponse } from 'next/server'
import { effectiveSession } from '@/lib/crm/auth'
import { saveVcMailState, vcMailIngest, vcMailScan, vcMailSettings, vcMailState } from '@/lib/crm/voicenter-mail'
import { googleAccessToken, googleIntegration, hasScope } from '@/lib/google/store'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

type Doc = Record<string, unknown>
const owner = async (req: Request) => { const s = await effectiveSession(req); return !!s && s.r === 'owner' }
const deny = () => NextResponse.json({ code: 'permission_denied', message: 'רק דן' }, { status: 403 })

/**
 * קליטת שיחות וויאסנטר מהמייל (דן 27/12) — רק דן.
 * GET → המתג, התצוגה המקדימה האחרונה, הריצה האחרונה.
 * POST { action: 'preview', text? } → תצוגה מקדימה בלי כתיבה: מקובץ שהועלה, או מהמייל האחרון של הדוח.
 * POST { action: 'run', text? } → קליטה עכשיו (רק אחרי אישור בהגדרות): מקובץ שהועלה, או מהמיילים שעוד לא נקלטו.
 * לא שולח שום דבר החוצה. נוספות רק רשומות שיחה ומשימות חזרה.
 */
export async function GET(req: Request) {
  if (!(await owner(req))) return deny()
  const st = await vcMailState()
  return NextResponse.json({ ok: true, ...(await vcMailSettings()), preview: st.preview ?? null, last: st.last ?? null, doneCount: ((st.done as Doc[] | undefined) ?? []).length })
}

export async function POST(req: Request) {
  if (!(await owner(req))) return deny()
  const b = (await req.json().catch(() => null)) as { action?: unknown; text?: unknown; file?: unknown } | null
  const action = b?.action === 'run' ? 'run' : 'preview'
  const text = typeof b?.text === 'string' ? b.text : ''
  if (text.length > 5_000_000) return NextResponse.json({ code: 'invalid_argument', message: 'הקובץ גדול מדי' }, { status: 400 })
  const cfg = await vcMailSettings()
  if (action === 'run' && !cfg.approved) return NextResponse.json({ code: 'failed_precondition', message: 'קודם להפעיל ולאשר אחרי התצוגה המקדימה' }, { status: 409 })
  const now = new Date()
  if (text) {
    const r = await vcMailIngest(text, { dry: action === 'preview', now, ref: 'upload' })
    if (!r.ok) return NextResponse.json({ code: 'invalid_argument', message: r.error }, { status: 422 })
    const rec = { ...r, file: typeof b?.file === 'string' ? b.file.slice(0, 120) : 'קובץ שהועלה', at: now.toISOString(), source: 'upload' }
    await saveVcMailState(action === 'preview' ? { preview: rec } : { last: rec })
    return NextResponse.json(rec)
  }
  const integ = await googleIntegration()
  if (!hasScope(integ, 'https://www.googleapis.com/auth/gmail.readonly')) return NextResponse.json({ code: 'failed_precondition', message: 'Gmail לא מחובר — הגדרות ← חבר את גוגל' }, { status: 409 })
  const res = await vcMailScan(await googleAccessToken(), { approved: action === 'run', now })
  const st = await vcMailState()
  if (action === 'preview' && !res.preview) return NextResponse.json({ ok: true, none: true, message: 'עוד לא הגיע מייל של הדוח "רשימת שיחות למערכת הר-אל" ביומיים האחרונים' })
  return NextResponse.json({ ok: true, ...res, preview: st.preview ?? null, last: st.last ?? null })
}
