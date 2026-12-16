import { effectiveSession } from '@/lib/crm/auth'
import { finSnapshotAt, finSnapshotDiff } from '@/lib/crm/fin-snapshot'
import { writeDoc } from '@/lib/crm/store'
import { sql } from '@/lib/db'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

type Doc = Record<string, unknown>
/**
 * 📒 הכספים כמו שהיו בתאריך מול היום — רק דן (דן 17/12: "הדוח של היום חסר חלקים שהיו בדוח מ-24/11").
 * GET ?at=YYYY-MM-DD  → מה היה פעיל אז ואיננו / שונה, כרטיסי לקוח ששמם השתנה, ושדות הגדרות שהשתנו
 * POST {auditId}      → מחזיר את המסמך בדיוק לגרסה שהייתה באותו תאריך (גם זה נרשם ביומן, אפשר לחזור)
 */
const PICK = ['date', 'nature', 'net', 'gross', 'amount', 'vat', 'description', 'counterparty', 'clientId', 'clientName', 'division', 'label', 'kind', 'category', 'month', 'name', 'paidVia', 'direction']
const pick = (d: Doc | null) => d ? Object.fromEntries(PICK.filter((k) => d[k] !== undefined).map((k) => [k, d[k]])) : null

export async function GET(req: Request) {
  const s = await effectiveSession(req)
  if (s?.r !== 'owner') return Response.json({ code: 'permission_denied', message: 'רק דן' }, { status: 403 })
  const day = new URL(req.url).searchParams.get('at') || '2026-11-24'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return Response.json({ code: 'invalid_argument', message: 'תאריך YYYY-MM-DD' }, { status: 400 })
  /* full=1: כל מסמכי הכספים וההגדרות כמו שהיו — הדף מחשב מהם את אותו מצב חשבון ומשווה שורה מול שורה להיום */
  if (new URL(req.url).searchParams.get('full') === '1') return Response.json({ at: day, ...(await finSnapshotAt(day + 'T23:59:00+02:00')) })
  const d = await finSnapshotDiff(day + 'T23:59:00+02:00')
  const names = new Map((await sql<{ id: string; name: string }[]>`select doc_id as id, data->>'name' as name from crm_docs where coll = 'clients'`).map((r) => [r.id, r.name]))
  const nm = (x: Doc | null) => x && x.clientId ? names.get(String(x.clientId)) ?? '' : ''
  return Response.json({ at: day, added: d.added, settingsKeys: d.settingsKeys, renamed: d.renamed,
    gaps: d.gaps.map((g) => ({ path: g.path, coll: g.coll, kind: g.kind, auditId: g.auditId, at: g.at, keys: g.keys, then: pick(g.then), now: pick(g.now), clientThen: nm(g.then), clientNow: nm(g.now) })) })
}

export async function POST(req: Request) {
  const s = await effectiveSession(req)
  if (s?.r !== 'owner') return Response.json({ code: 'permission_denied', message: 'רק דן' }, { status: 403 })
  const b = (await req.json().catch(() => ({}))) as { auditId?: string }
  const id = String(b.auditId ?? ''); if (!/^\d+$/.test(id)) return Response.json({ code: 'invalid_argument', message: 'חסר auditId' }, { status: 400 })
  const [a] = await sql<{ row_id: string; data: Doc | null }[]>`select row_id, new_value->'data' as data from audit_log where id = ${id}::bigint and table_name = 'crm_docs'`
  if (!a?.data) return Response.json({ code: 'not_found', message: 'הגרסה לא נמצאה' }, { status: 404 })
  const r = await writeDoc(a.row_id, 'set', { ...a.data, deletedAt: null, restoredAt: new Date().toISOString(), restoredFrom: 'v:' + id }, { by: s.k, via: 'restore' })
  return Response.json({ ok: true, path: a.row_id, seq: r.seq })
}
