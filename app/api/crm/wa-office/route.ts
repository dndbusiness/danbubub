import { NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { effectiveSession } from '@/lib/crm/auth'
import { collRows, eodItems, officeSettings, sendColl, sendEod } from '@/lib/crm/wa-office'
import { staffAll, type StaffSettings } from '@/lib/rules/wa-docs'
import { collDue, weekOf } from '@/lib/rules/wa-office'

export const dynamic = 'force-dynamic'

/**
 * וואטסאפ כמנהל המשרד (דן 5/12) — המסך בהגדרות. בעלים בלבד. אותן פונקציות שהג'וב wa_office מריץ (הנחיה 20).
 *   GET                                     מה יישאל עכשיו: לכל איש צוות — הפריטים הפתוחים; הגבייה השבוע; הסבבים האחרונים והתשובות
 *   POST { action: 'send', what: 'eod' | 'week' | 'soon', only? }   שלח עכשיו (לבדיקה / בלי לחכות לשעה)
 */
async function owner(req: Request) { const s = await effectiveSession(req); return s && s.r === 'owner' ? s : null }
const ilDay = (now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(now)

export async function GET(req: Request) {
  if (!(await owner(req))) return NextResponse.json({ ok: false, error: 'רק לבעלים' }, { status: 403 })
  const now = new Date(), today = ilDay(now)
  const [st] = await sql<{ data: Record<string, unknown> }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`
  const s = st?.data ?? {}, people = await Promise.all(staffAll(s as StaffSettings).map(async (p) => ({ key: p.key, label: p.label, phone: p.phone.slice(0, 3) + '…' + p.phone.slice(-3), items: await eodItems(p.key, today) })))
  const rows = await collRows(Number(s.vatRate) || 0.18), w = weekOf(today)
  const asks = await sql<{ data: Record<string, unknown> }[]>`select data from crm_docs where coll = 'waAsks' and deleted_at is null order by data->>'sentAt' desc limit 12`
  return NextResponse.json({ ok: true, cfg: await officeSettings(), today, people, week: rows.filter((r) => r.date >= w.from && r.date <= w.to).sort((a, b) => a.date.localeCompare(b.date)), soon: collDue(rows, 'soon', today),
    asks: asks.map((a) => ({ id: a.data.id, kind: a.data.kind, who: a.data.who, sentAt: a.data.sentAt, n: ((a.data.items as unknown[]) ?? []).length, answered: Object.keys((a.data.answers as object) ?? {}).length })) })
}

export async function POST(req: Request) {
  if (!(await owner(req))) return NextResponse.json({ ok: false, error: 'רק לבעלים' }, { status: 403 })
  const b = (await req.json().catch(() => null)) as { action?: string; what?: string; only?: string } | null
  if (b?.action !== 'send') return NextResponse.json({ ok: false, error: 'פעולה לא מוכרת' }, { status: 400 })
  const now = new Date()
  if (b.what === 'eod') return NextResponse.json({ ok: true, ...(await sendEod(now, { force: true, only: b.only || undefined })) })
  if (b.what === 'week' || b.what === 'soon') { const r = await sendColl(b.what, now, { force: true }); return NextResponse.json({ ok: r.sent, ...r }) }
  return NextResponse.json({ ok: false, error: 'מה לשלוח?' }, { status: 400 })
}
