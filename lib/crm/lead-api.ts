/**
 * API לקליטת לידים (דן 1/12: "אני רוצה לבנות API להתממשקות לידים למערכת").
 * POST /api/crm/inbound/leads — מפתח נפרד לכל ספק / מקור (leadApis/<id>, שרת בלבד, רק גיבוב של המפתח).
 * המפתח הישן (LEADS_API_KEY בסביבה) ממשיך לעבוד — בלי חיבור, המקור מהגוף.
 * הכללים הטהורים: lib/crm/inbound.ts (leadFromPayload / apiKeyHash). התיעוד למשווקים: docs/LEADS_API.md.
 */
import { createHash, randomBytes } from 'node:crypto'
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { crmSettings } from '@/lib/crm/auth'
import { apiKeyHash, keyOk, leadFromPayload, phoneVariants, type LeadConn } from '@/lib/crm/inbound'
import { assetsLabel, intakeFromLead, KIND_CTYPE } from '@/lib/rules/lead-classify'
import { supplierFields, supplierMayMoveStage, undumpBody, type SupplierFields } from '@/lib/rules/lead-supplier'
import { autoRepPick, repKey } from '@/lib/rules/lead-pick'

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

/**
 * שם המקור של חיבור (דן 5/12: "הלידים החדשים נכנסים — תרשום 'אפטר יו' המקור, על מנת לחלץ יחס המרה").
 * הלידים הבאים נכנסים עם השם החדש; הלידים שכבר נכנסו מהחיבור (וגם ממפתח כללי עם אותו שם מקור) — מתעדכנים: מקור, ערוץ, ספק.
 */
export async function renameConn(id: string, name0: string, now = new Date()): Promise<{ ok: true; name: string; leads: number } | { ok: false; error: string }> {
  const name = String(name0 ?? '').trim().slice(0, 60); if (!name) return { ok: false, error: 'חסר שם' }
  const [r] = await sql<{ data: ConnRec }[]>`select data from crm_docs where coll = 'leadApis' and doc_id = ${id} and deleted_at is null`
  if (!r || r.data.deletedAt) return { ok: false, error: 'החיבור לא נמצא' }
  const old = r.data.name, at = now.toISOString()
  await writeDoc('leadApis/' + id, 'update', { name, renamedFrom: old, updatedAt: at })
  /* דן 25/12: "לא לגרוס כלום" — מה היה לפני השינוי נשמר בליד (srcHist), והספק המקורי (origin) לא נוגעים בו */
  const rows = await sql<{ doc_id: string }[]>`update crm_docs set data = data || jsonb_build_object('platform', ${name}::text, 'channel', ${name}::text, 'marketer', ${name}::text, 'updatedAt', ${at}::text)
        || case when coalesce(data->>'platform', '') = ${name} and coalesce(data->>'channel', '') = ${name} and coalesce(data->>'marketer', '') = ${name} then '{}'::jsonb
           else jsonb_build_object('srcHist', jsonb_build_array(jsonb_build_object('id', 'r:' || ${at}::text || ':' || ${id}::text, 'at', ${at}::text, 'by', 'שינוי שם חיבור API',
             'from', jsonb_build_object('platform', coalesce(data->>'platform', ''), 'channel', coalesce(data->>'channel', ''), 'marketer', coalesce(data->>'marketer', '')),
             'to', jsonb_build_object('platform', ${name}::text, 'channel', ${name}::text, 'marketer', ${name}::text)))
             || case when jsonb_typeof(data->'srcHist') = 'array' then data->'srcHist' else '[]'::jsonb end) end,
      seq = nextval('crm_docs_seq'), updated_at = now()
    where coll = 'leads' and deleted_at is null and data->>'source' = 'api'
      and (data->>'apiConn' = ${id} or (coalesce(data->>'apiConn', '') = '' and data->>'platform' = ${old}))
    returning doc_id`
  return { ok: true, name, leads: rows.length }
}

/** מי שולח: חיבור לפי המפתח, או המפתח הישן מהסביבה (conn = null). undefined = מפתח שגוי */
export async function connByKey(key: string | null | undefined): Promise<ConnRec | null | undefined> {
  const k = String(key ?? '').replace(/^Bearer\s+/i, '').trim(); if (!k) return undefined
  if (process.env.LEADS_API_KEY && keyOk(k, process.env.LEADS_API_KEY)) return null
  const [r] = await sql<{ data: ConnRec }[]>`select data from crm_docs where coll = 'leadApis' and deleted_at is null and data->>'hash' = ${apiKeyHash(k)} and (data->>'active')::boolean is true limit 1`
  return r?.data ?? undefined
}

export type Ingest = { ok: true; id: string; duplicate?: boolean; dryRun?: boolean; created?: boolean; updated?: boolean; merged?: boolean; action?: string; stage?: string | null; lead?: Doc; intake?: Doc } | { ok: false; status: number; code: string; message: string }
const sidDocId = (conn: ConnRec | null, sid: string) => 'api-' + createHash('sha1').update((conn?.id ?? 'legacy') + '|sid|' + sid).digest('hex').slice(0, 16)
/** ליד קיים לפי המזהה אצל הספק (המזהה שנוצר ממנו, או שהוצמד לליד קיים) */
async function leadBySid(conn: ConnRec | null, sid: string): Promise<{ id: string; data: Doc; deleted: boolean } | null> {
  const id = sidDocId(conn, sid)
  const [a] = await sql<{ doc_id: string; data: Doc; deleted_at: string | null }[]>`select doc_id, data, deleted_at from crm_docs where coll = 'leads' and doc_id = ${id}`
  if (a) return { id: a.doc_id, data: a.data, deleted: !!a.deleted_at }
  const [b] = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'leads' and deleted_at is null and data->>'supplierLeadId' = ${sid}
    and coalesce(data->>'apiConn', '') = ${conn?.id ?? ''} order by updated_at desc limit 1`
  return b ? { id: b.doc_id, data: b.data, deleted: false } : null
}
/** עדכון ליד קיים מהספק: הסיווג אצלו + מזהה; השלב אצלנו רק אם הצוות עוד לא הזיז אותו. בלי שינוי — לא נכתב כלום */
async function supplierUpdate(id: string, l: Doc, f: SupplierFields, conn: ConnRec | null, now: Date, dry: boolean, how: 'updated' | 'merged'): Promise<Ingest> {
  const at = now.toISOString(), patch: Doc = {}, notes: string[] = []
  if (f.sid && l.supplierLeadId !== f.sid) patch.supplierLeadId = f.sid
  if (conn && !l.apiConn) patch.apiConn = conn.id
  if (f.status && f.status !== l.supplierStatus) { patch.supplierStatus = f.status; patch.supplierStatusAt = at; notes.push('הסיווג אצל ' + (conn?.name || 'הספק') + ': ' + f.status) }
  const move = f.stage && f.stage !== l.stage && supplierMayMoveStage(l as never)
  if (move) { patch.stage = f.stage; patch.stageBy = 'supplier'; notes.push('השלב: ' + f.stage) }
  if (dry) return { ok: true, id, dryRun: true, action: how, stage: move ? f.stage : (l.stage as string) ?? null }
  if (!Object.keys(patch).length) return { ok: true, id, [how]: true, duplicate: true, stage: (l.stage as string) ?? null }
  if (notes.length) patch.log = [...(Array.isArray(l.log) ? l.log as Doc[] : []), { at, by: 'api', who: conn?.name || 'API', text: notes.join(' · '), auto: true }]
  await writeDoc('leads/' + id, 'update', { ...patch, updatedAt: at })
  return { ok: true, id, [how]: true, stage: (patch.stage as string) ?? (l.stage as string) ?? null }
}
/**
 * ליד אחד. דן 3/12 — עבודה מול המערכת של הספק:
 *   lead_id     אותו מזהה שוב = עדכון של אותו ליד (הסיווג אצל הספק, השלב), לא ליד חדש. גם בלי טלפון — רק עדכון סיווג.
 *   history=1   העברה רטרואקטיבית: התאריך המקורי (created_at), וליד שכבר קיים אצלנו לפי הטלפון — מתעדכן ומוצמד, לא נכפל.
 *   בלי אלה — כמו תמיד: אותו טלפון ב-10 דקות = אותו ליד; כפילות מאוחרת מסומנת בדף כ"כפול".
 */
export async function ingestLead(body: Doc, conn: ConnRec | null, now = new Date(), dry = false): Promise<Ingest> {
  const s = await crmSettings() as Doc, f = supplierFields(body, now)
  /* ליד שכבר נשלח (לפי המזהה אצל הספק) — עדכון */
  if (f.sid) {
    const ex = await leadBySid(conn, f.sid)
    if (ex?.deleted) return { ok: true, id: ex.id, duplicate: true, action: 'deleted' }
    if (ex) return supplierUpdate(ex.id, ex.data, f, conn, now, dry, 'updated')
  }
  const r = leadFromPayload(body, now, { defaultResp: (s.defaultResp as Record<string, string | null>) ?? undefined, conn })
  if ('error' in r) return f.sid && f.status ? { ok: false, status: 404, code: 'not_found', message: 'ליד עם המזהה ' + f.sid + ' לא נמצא — לשלוח אותו קודם עם שם וטלפון' } : { ok: false, status: 400, code: 'invalid_argument', message: r.error }
  const phone = String(r.doc.phone || '')
  /* העברה רטרואקטיבית: הטלפון כבר אצלנו (מכל מקור) — מצמידים את הסיווג לליד הקיים */
  if (f.history && phone) {
    const [old] = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'leads' and deleted_at is null
      and regexp_replace(coalesce(data->>'phone', ''), '\\D', '', 'g') = any(${phoneVariants(phone)}::text[]) order by updated_at desc limit 1`
    if (old) return supplierUpdate(old.doc_id, old.data, f, conn, now, dry, 'merged')
  }
  if (f.sid) r.id = sidDocId(conn, f.sid), r.doc.id = r.id
  const born = f.history && f.at ? f.at : String(r.doc.createdAt)
  r.doc.createdAt = born; r.doc.updatedAt = now.toISOString()
  if (f.sid) r.doc.supplierLeadId = f.sid
  if (f.status) { r.doc.supplierStatus = f.status; r.doc.supplierStatusAt = now.toISOString() }
  if (f.stage) { r.doc.stage = f.stage; r.doc.stageBy = 'supplier' }
  if (f.history) r.doc.backfill = true
  /* סיווג + "הכר את הלקוח" מהשדות של הספק (lib/rules/lead-classify.ts) — לא לנדל״ן */
  const ik = r.doc.division === 'realestate' ? null : intakeFromLead(r.doc as never, born)
  /* דן 2/12: כל ליד מה-API נכנס כנכס; רכב / עסק (גם מהסוג של החיבור או מהקמפיין) — סיווגים נוספים ב-assets */
  if (ik) r.doc.ctype = KIND_CTYPE[ik.kind]
  /* דן 2/12: נכס + רכב / הכל — כל מה שיש ללקוח; ctype נשאר הסוג הראשי (חיובים, קמפיינים, הטופס) */
  if (ik && ik.assets.length) { r.doc.assets = ik.assets; r.doc.assetsLabel = assetsLabel(ik.assets) }
  if (Array.isArray(r.doc.log) && r.doc.log[0]) {
    const L0 = r.doc.log[0] as Doc; L0.at = born
    L0.text = String(L0.text) + (f.history ? ' (העברה רטרואקטיבית)' : '') + (f.status ? ' · הסיווג אצל הספק: ' + f.status : '') +
      (ik ? (ik.assets.length ? ' · סווג: ' + assetsLabel(ik.assets) : '') + (ik.paths.length ? ' · ' + ik.paths.length + ' שדות ב"הכר את הלקוח"' : '') + (ik.interests.length ? ' · מבקש גם: ' + ik.interests.join(', ') : '') : '')
  }
  if (dry) return { ok: true, id: r.id, dryRun: true, action: 'create', stage: (r.doc.stage as string) ?? 'new', lead: { name: r.doc.name, phone: r.doc.phone, email: r.doc.email, campaign: r.doc.campaign, source: r.doc.platform, division: r.doc.division, resp: r.doc.resp, ctype: r.doc.ctype, createdAt: born, supplierLeadId: f.sid || null, supplierStatus: f.status || null, answers: r.doc.answers },
    ...(ik ? { intake: { kind: ik.kind, assets: ik.assets, assetsLabel: assetsLabel(ik.assets), interests: ik.interests, filled: Object.fromEntries(ik.paths.map((p) => [p, p.split('.').reduce<unknown>((o, k) => (o as Doc | null)?.[k], ik.intake)])) } } : {}) }
  if (phone && !f.history) {
    const [dup] = await sql<{ doc_id: string }[]>`select doc_id from crm_docs where coll = 'leads' and deleted_at is null
      and regexp_replace(coalesce(data->>'phone', ''), '\\D', '', 'g') = any(${phoneVariants(phone)}::text[]) and updated_at > now() - interval '10 minutes' limit 1`
    if (dup) return { ok: true, id: dup.doc_id, duplicate: true }
  }
  const [ex] = await sql<{ doc_id: string }[]>`select doc_id from crm_docs where coll = 'leads' and doc_id = ${r.id}`
  if (ex) return { ok: true, id: r.id, duplicate: true }
  /* דן 21/12: "כל מה שנכנס ורוצה הלוואה עד 100K — אוטומטית לרמי בשיוך" (אותו כלל כמו הג'וב rami_auto, lib/rules/lead-pick.ts) */
  const rep = repKey(s as never), repU = ((s.users as Doc[] | undefined) ?? []).find((u) => rep && String(u.resp || String(u.username ?? '').trim().toLowerCase()) === rep)
  if (rep && !(s.ramiAuto as Doc | undefined)?.off && autoRepPick([{ ...r.doc, id: r.id }], new Map(ik ? [[r.id, ik.intake as Doc]] : []), { to: rep, max: Number(repU?.leadMax) || 100000, since: '' }).length) {
    const max = Number(repU?.leadMax) || 100000, at = now.toISOString()
    r.doc.respPrev = r.doc.resp ?? null; r.doc.resp = rep; r.doc.repAutoAt = at; r.doc.assignedAt = at
    r.doc.log = [...(Array.isArray(r.doc.log) ? r.doc.log as Doc[] : []), { at, by: 'system', who: 'שיוך', auto: true, text: '↪ שויך לרמי אוטומטית (ביקש עד ' + max.toLocaleString('he-IL') + ' ₪)' }]
  }
  await writeDoc('leads/' + r.id, 'set', r.doc)
  if (ik && (ik.paths.length || ik.freeText || ik.interests.length)) {
    const [has] = await sql<{ doc_id: string }[]>`select doc_id from crm_docs where coll = 'intakes' and doc_id = ${r.id}`
    if (!has) await writeDoc('intakes/' + r.id, 'set', { ...ik.intake, id: r.id, clientId: r.id, freeText: ik.freeText,
      fromSupplier: { at: born, source: r.doc.platform, paths: ik.paths, kindAuto: !!ik.kind, interests: ik.interests }, createdAt: born, updatedAt: now.toISOString(), createdBy: 'api', by: 'api' })
  }
  /* מונה בעדכון אחד במסד — כמה לידים במקביל לא דורסים זה את זה (העברה רטרואקטיבית — מונה נפרד) */
  if (conn) await sql`update crm_docs set data = data || jsonb_build_object(${f.history ? 'histCount' : 'count'}::text, coalesce((data->>${f.history ? 'histCount' : 'count'}::text)::int, 0) + 1, 'lastAt', ${now.toISOString()}::text, 'lastLead', ${r.id}::text),
    seq = nextval('crm_docs_seq') where coll = 'leadApis' and doc_id = ${conn.id}`
  return { ok: true, id: r.id, created: true, stage: (r.doc.stage as string) ?? 'new' }
}

/**
 * סיווג מחדש של הלידים שכבר נכנסו מה-API (דן 2/12: "הכל נכנס לי ברכב — אני רוצה שיכנס בנכס, כולם, עם תוספת סיווגים").
 * לכל ליד: הסוג = נכס, הסיווגים (נכס + רכב / הכל) מחדש מהשדות שנשלחו.
 * "הכר את הלקוח": שאף אחד לא נגע בו (by = api) — נבנה מחדש מהשדות; שאדם כבר עבד עליו — רק סוג התיק = נכס, שום שדה לא נדרס.
 * חוזר על עצמו בלי נזק (idempotent): ריצה שנייה לא משנה כלום ולא מוסיפה שורות ליומן.
 */
export async function reclassifyApiLeads(now = new Date()): Promise<{ leads: number; changed: number; undumped: number; intakesNew: number; intakesRebuilt: number; intakesKind: number }> {
  const rows = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'leads' and deleted_at is null and data->>'source' = 'api'`
  const out = { leads: 0, changed: 0, undumped: 0, intakesNew: 0, intakesRebuilt: 0, intakesKind: 0 }, at = now.toISOString()
  for (const { doc_id: id, data: l } of rows) {
    if (l.division === 'realestate') continue
    out.leads++
    /* דן 3/12: ליד שהגיע כטקסט אחד בשדה אחד (קמפיין / מודעה / שם / הערות / תשובה) — מפרקים לשדות ומנקים */
    /* שם שהוא בעצם הטלפון (כשהשם היה בתוך הטקסט) — לא שם */
    const nm = String(l.name ?? ''), nameIsPhone = !nm.trim() || nm.replace(/\D/g, '').length >= 9 && !/[א-תa-z]/i.test(nm)
    const raw: Doc = { ...(nameIsPhone ? {} : { name: l.name }), phone: l.phone, email: l.email, campaign: l.campaign, ad: l.ad, city: l.city, notes: l.note, ...((l.answers as Doc) ?? {}) }
    const ud = undumpBody(raw)
    if (ud.from.length) {
      const re = leadFromPayload(ud.body, new Date(String(l.createdAt || at)), {})
      if (!('error' in re)) {
        const fix: Doc = { name: re.doc.name || l.name, city: re.doc.city || l.city || '', campaign: re.doc.campaign || '', ad: re.doc.ad || '', note: re.doc.note || '', email: re.doc.email || l.email || '', answers: re.doc.answers }
        Object.assign(l, fix); out.undumped++
        await writeDoc('leads/' + id, 'update', { ...fix, updatedAt: at })
      }
    }
    const ik = intakeFromLead(l as never, String(l.createdAt || at)), label = assetsLabel(ik.assets), ctype = KIND_CTYPE[ik.kind]
    if (l.ctype !== ctype || JSON.stringify(l.assets ?? []) !== JSON.stringify(ik.assets)) {
      out.changed++
      await writeDoc('leads/' + id, 'update', { ctype, assets: ik.assets, assetsLabel: label, updatedAt: at,
        log: [...(Array.isArray(l.log) ? l.log as Doc[] : []), { at, by: 'api', who: 'סיווג', text: 'סווג מחדש: ' + label + ' (התיק: נכס)', auto: true }] })
    }
    const [x0] = await sql<{ data: Doc; deleted_at: string | null }[]>`select data, deleted_at from crm_docs where coll = 'intakes' and doc_id = ${id}`
    if (x0?.deleted_at) continue /* "הכר את הלקוח" שנמחק — לא מחזירים */
    const x = x0
    const fresh = { ...ik.intake, id, clientId: id, freeText: ik.freeText, fromSupplier: { at: l.createdAt, source: l.platform, paths: ik.paths, kindAuto: true, interests: ik.interests } }
    if (!x) {
      if (ik.paths.length || ik.freeText || ik.interests.length) { await writeDoc('intakes/' + id, 'set', { ...fresh, createdAt: l.createdAt || at, updatedAt: at, createdBy: 'api', by: 'api' }); out.intakesNew++ }
    } else if (x.data.by === 'api') {
      if (x.data.kind !== 'property' || JSON.stringify((x.data.fromSupplier as Doc | undefined)?.paths ?? []) !== JSON.stringify(ik.paths)) {
        await writeDoc('intakes/' + id, 'set', { ...fresh, createdAt: x.data.createdAt || l.createdAt || at, updatedAt: at, createdBy: x.data.createdBy || 'api', by: 'api' }); out.intakesRebuilt++
      }
    } else if (x.data.kind !== 'property') { await writeDoc('intakes/' + id, 'update', { kind: 'property', updatedAt: at }); out.intakesKind++ }
  }
  return out
}
