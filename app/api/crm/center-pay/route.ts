import { NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { crmSettings, effectiveSession } from '@/lib/crm/auth'
import { CENTER_TERMS, centerPay, dealKind, type AttDay, type CenterTerms, type PayDeal } from '@/lib/rules/center-pay'

export const dynamic = 'force-dynamic'

type Doc = Record<string, unknown>
/**
 * "העמלות שלי" לנציג מוקד (דן 16/12 — רמי): שעות, חתימות, עמלות והתיקים שלו — מחושב בשרת (הנציג לא רואה כספים / תנועות).
 *   GET ?month=YYYY-MM            — של מי שנכנס
 *   GET ?month=YYYY-MM&user=<key> — דן: של כל נציג
 * בלי שמות של לקוחות אחרים ובלי סכומי שכ״ט של תיקים שאינם שלו.
 */
export async function GET(req: Request) {
  const s = await effectiveSession(req); if (!s) return NextResponse.json({ ok: false, error: 'צריך להתחבר' }, { status: 401 })
  const u = new URL(req.url), month = /^\d{4}-\d{2}$/.test(u.searchParams.get('month') || '') ? u.searchParams.get('month')! : new Date().toISOString().slice(0, 7)
  const st = (await crmSettings()) as { centerTerms?: Record<string, Partial<CenterTerms>>; users?: { username?: string; resp?: string; deletedAt?: string | null }[] }
  /* המפתח של הנציג במערכת = "המסלול" (resp) אם יש, אחרת שם המשתמש — כמו userKey בדף. הנוכחות (attendance.key) והלידים (resp) נשמרים לפיו.
     דן 17/12 ("בדוק שהנוכחות והעמלה עובדים"): שם משתמש שונה מהמסלול — לא נמצאו שעות ולידים */
  const me = (st.users || []).find((x) => x && !x.deletedAt && String(x.username ?? '').trim().toLowerCase() === s.k)
  const key = s.r === 'owner' && u.searchParams.get('user') ? String(u.searchParams.get('user')).slice(0, 60) : (me?.resp || s.k)
  const terms: CenterTerms = { ...CENTER_TERMS, ...((st.centerTerms || {})[key] || {}) }

  const leads = await sql<{ id: string; data: Doc }[]>`select doc_id as id, data from crm_docs where coll = 'leads' and deleted_at is null and coalesce(data->>'deletedAt', '') = ''
    and (data->'hot'->>'by' = ${key} or data->'verify'->>'by' = ${key} or data->>'resp' = ${key})`
  const lById = new Map(leads.map((l) => [l.id, l.data]))
  const ids = leads.map((l) => l.id)
  const clients = ids.length ? await sql<{ id: string; data: Doc }[]>`select doc_id as id, data from crm_docs where coll = 'clients' and deleted_at is null and coalesce(data->>'deletedAt', '') = ''
    and (doc_id = any(${ids}::text[]) or data->>'leadId' = any(${ids}::text[]))` : []
  const cIds = clients.map((c) => c.id)
  const txs = cIds.length ? await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'transactions' and deleted_at is null and coalesce(data->>'deletedAt', '') = ''
    and data->>'clientId' = any(${cIds}::text[]) and data->>'nature' = 'income'` : []
  const days = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'attendance' and deleted_at is null and coalesce(data->>'deletedAt', '') = '' and data->>'key' = ${key} and data->>'date' like ${month + '%'}`

  const deals: (PayDeal & { stage: string; status: string; approval: string; product: string; proc: unknown; fee: number; collected: number })[] = clients.map((c) => {
    const d = c.data, l = lById.get(String(d.leadId || c.id)) || {}, hot = (l.hot as { by?: string } | undefined)?.by === key
    const mine = hot || (l.verify as { by?: string } | undefined)?.by === key || l.resp === key
    const income = txs.filter((t) => t.data.clientId === c.id).map((t) => ({ date: String(t.data.date || ''), net: Number(t.data.net) || 0 }))
    return { id: c.id, name: String(d.name || ''), kind: mine ? dealKind(d.product as string, hot) : 'other', signedAt: String(d.createdAt || '') || null, income,
      stage: String(d.stage || ''), status: String(d.status || ''), approval: String(d.approval || ''), product: String(d.product || ''), proc: d.proc ? { type: (d.proc as Doc).type ?? null } : null,
      fee: Number(d.fee) || 0, collected: Math.round(income.reduce((a, x) => a + x.net, 0) * 100) / 100 }
  }).filter((d) => d.kind !== 'other')
  const att: AttDay[] = days.map((x) => { const a = x.data as { date?: string; in?: { at?: string }; out?: { at?: string } | null; lastActive?: string }; return { date: String(a.date || ''), inAt: a.in?.at ?? null, outAt: a.out?.at ?? null, lastActive: a.lastActive ?? null } })
  const pay = centerPay(month, deals, att, terms)

  /* מה שעוד לא נחתם: לידים שהוא עובד עליהם */
  const open = leads.filter((l) => !['won', 'lost', 'invalid', 'duplicate', 'credit', 'ineligible'].includes(String(l.data.stage || 'new')) && !cIds.some((id) => id === l.id || clients.find((c) => c.id === id)?.data.leadId === l.id))
  return NextResponse.json({
    ok: true, month, user: key, terms, pay,
    deals: deals.map(({ income, ...d }) => ({ ...d, signedThisMonth: String(d.signedAt || '').slice(0, 7) === month, paidThisMonth: income.some((x) => x.date.slice(0, 7) === month) })),
    leads: { total: leads.length, open: open.length, hot: leads.filter((l) => (l.data.hot as { by?: string } | undefined)?.by === key).length },
  })
}
