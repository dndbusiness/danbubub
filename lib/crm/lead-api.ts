/**
 * API לקליטת לידים (דן 1/12: "אני רוצה לבנות API להתממשקות לידים למערכת").
 * POST /api/crm/inbound/leads — מפתח נפרד לכל ספק / מקור (leadApis/<id>, שרת בלבד, רק גיבוב של המפתח).
 * המפתח הישן (LEADS_API_KEY בסביבה) ממשיך לעבוד — בלי חיבור, המקור מהגוף.
 * הכללים הטהורים: lib/crm/inbound.ts (leadFromPayload / apiKeyHash). התיעוד למשווקים: docs/LEADS_API.md.
 */
import { randomBytes } from 'node:crypto'
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { crmSettings } from '@/lib/crm/auth'
import { apiKeyHash, keyOk, leadFromPayload, phoneVariants, type LeadConn } from '@/lib/crm/inbound'
import { assetsLabel, intakeFromLead, KIND_CTYPE } from '@/lib/rules/lead-classify'

type Doc = Record<string, unknown>
export interface ConnRec extends LeadConn { hash: string; prefix: string; active: boolean; createdAt: string; createdBy: string; count: number; lastAt: string | null; lastLead: string | null; deletedAt?: string | null }
const pub = (c: ConnRec) => { const { hash: _h, ...rest } = c; return rest }

export async function listConns(): Promise<Omit<ConnRec, 'hash'>[]> {
  const rows = await sql<{ data: ConnRec }[]>`select data from crm_docs where coll = 'leadApis' and deleted_at is null order by data->>'createdAt'`
  return rows.map((r) => pub(r.data)).filter((c) => !c.deletedAt)
}
/** מפתח חדש — מוחזר פעם אחת בלבד; נשמר רק הגיבוב */
export async function createConn(o: { name: string; division?: string | null; campaign?: string | null; resp?: string | null; ctype?: string | null }, by: string, now = new Date()): Promise<{ conn: Omit<ConnRec, 'hash'>; key: string } | { error: string }> {
  const name = String(o.name ?? '').trim().slice(0, 60); if (!name) return { error: 'חסר שם לחיבור (למשל שם הספק)' }
  const key = 'hl_' + randomBytes(24).toString('base64url'), id = 'la-' + randomBytes(5).toString('hex')
  const c: ConnRec = { id, name, division: o.division === 'realestate' ? 'realestate' : o.division === 'finance' ? 'finance' : null, campaign: String(o.campaign ?? '').trim().slice(0, 80) || null,
    resp: String(o.resp ?? '').trim() || null, ctype: String(o.ctype ?? '').trim() || null, hash: apiKeyHash(key), prefix: key.slice(0, 7), active: true, createdAt: now.toISOString(), createdBy: by, count: 0, lastAt: null, lastLead: null }
  await writeDoc('leadApis/' + id, 'set', c)
  return { conn: pub(c), key }
}
export async function revokeConn(id: string, now = new Date()): Promise<boolean> {
  const [r] = await sql<{ data: ConnRec }[]>`select data from crm_docs where coll = 'leadApis' and doc_id = ${id} and deleted_at is null`; if (!r) return false
  await writeDoc('leadApis/' + id, 'update', { active: false, deletedAt: now.toISOString() }); return true
}

/** מי שולח: חיבור לפי המפתח, או המפתח הישן מהסביבה (conn = null). undefined = מפתח שגוי */
export async function connByKey(key: string | null | undefined): Promise<ConnRec | null | undefined> {
  const k = String(key ?? '').replace(/^Bearer\s+/i, '').trim(); if (!k) return undefined
  if (process.env.LEADS_API_KEY && keyOk(k, process.env.LEADS_API_KEY)) return null
  const [r] = await sql<{ data: ConnRec }[]>`select data from crm_docs where coll = 'leadApis' and deleted_at is null and data->>'hash' = ${apiKeyHash(k)} and (data->>'active')::boolean is true limit 1`
  return r?.data ?? undefined
}

export type Ingest = { ok: true; id: string; duplicate?: boolean; dryRun?: boolean; lead?: Doc; intake?: Doc } | { ok: false; status: number; code: string; message: string }
/** ליד אחד: בדיקה → כפילות (אותו טלפון ב-10 דקות = אותו ליד; כפילות מאוחרת מסומנת בדף כ"כפול") → שמירה */
export async function ingestLead(body: Doc, conn: ConnRec | null, now = new Date(), dry = false): Promise<Ingest> {
  const s = await crmSettings() as Doc
  const r = leadFromPayload(body, now, { defaultResp: (s.defaultResp as Record<string, string | null>) ?? undefined, conn })
  if ('error' in r) return { ok: false, status: 400, code: 'invalid_argument', message: r.error }
  /* סיווג + "הכר את הלקוח" מהשדות של הספק (lib/rules/lead-classify.ts) — לא לנדל״ן */
  const ik = r.doc.division === 'realestate' ? null : intakeFromLead(r.doc as never, String(r.doc.createdAt))
  if (ik?.kind && !r.doc.ctype) r.doc.ctype = KIND_CTYPE[ik.kind]
  /* דן 2/12: נכס + רכב / הכל — כל מה שיש ללקוח; ctype נשאר הסוג הראשי (חיובים, קמפיינים, הטופס) */
  if (ik && ik.assets.length) { r.doc.assets = ik.assets; r.doc.assetsLabel = assetsLabel(ik.assets) }
  if (ik && Array.isArray(r.doc.log) && r.doc.log[0]) {
    const L0 = r.doc.log[0] as Doc; L0.text = String(L0.text) + (ik.assets.length ? ' · סווג: ' + assetsLabel(ik.assets) : ik.kind ? ' · סווג: ' + KIND_CTYPE[ik.kind] : '') + (ik.paths.length ? ' · ' + ik.paths.length + ' שדות ב"הכר את הלקוח"' : '') + (ik.interests.length ? ' · מבקש גם: ' + ik.interests.join(', ') : '')
  }
  if (dry) return { ok: true, id: r.id, dryRun: true, lead: { name: r.doc.name, phone: r.doc.phone, email: r.doc.email, campaign: r.doc.campaign, source: r.doc.platform, division: r.doc.division, resp: r.doc.resp, ctype: r.doc.ctype, answers: r.doc.answers },
    ...(ik ? { intake: { kind: ik.kind, assets: ik.assets, assetsLabel: assetsLabel(ik.assets), interests: ik.interests, filled: Object.fromEntries(ik.paths.map((p) => [p, p.split('.').reduce<unknown>((o, k) => (o as Doc | null)?.[k], ik.intake)])) } } : {}) }
  const phone = String(r.doc.phone || '')
  if (phone) {
    const [dup] = await sql<{ doc_id: string }[]>`select doc_id from crm_docs where coll = 'leads' and deleted_at is null
      and regexp_replace(coalesce(data->>'phone', ''), '\\D', '', 'g') = any(${phoneVariants(phone)}::text[]) and updated_at > now() - interval '10 minutes' limit 1`
    if (dup) return { ok: true, id: dup.doc_id, duplicate: true }
  }
  const [ex] = await sql<{ doc_id: string }[]>`select doc_id from crm_docs where coll = 'leads' and doc_id = ${r.id}`
  if (ex) return { ok: true, id: r.id, duplicate: true }
  await writeDoc('leads/' + r.id, 'set', r.doc)
  if (ik && (ik.paths.length || ik.freeText || ik.interests.length)) {
    const [has] = await sql<{ doc_id: string }[]>`select doc_id from crm_docs where coll = 'intakes' and doc_id = ${r.id}`
    if (!has) await writeDoc('intakes/' + r.id, 'set', { ...ik.intake, id: r.id, clientId: r.id, freeText: ik.freeText,
      fromSupplier: { at: r.doc.createdAt, source: r.doc.platform, paths: ik.paths, kindAuto: !!ik.kind, interests: ik.interests }, createdAt: r.doc.createdAt, updatedAt: r.doc.createdAt, createdBy: 'api', by: 'api' })
  }
  /* מונה בעדכון אחד במסד — כמה לידים במקביל לא דורסים זה את זה */
  if (conn) await sql`update crm_docs set data = data || jsonb_build_object('count', coalesce((data->>'count')::int, 0) + 1, 'lastAt', ${now.toISOString()}::text, 'lastLead', ${r.id}::text),
    seq = nextval('crm_docs_seq') where coll = 'leadApis' and doc_id = ${conn.id}`
  return { ok: true, id: r.id }
}
