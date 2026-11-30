/**
 * מסמכים בוואטסאפ → כרטיס הלקוח + דרייב (דן 30/11). הכללים הטהורים ב-lib/rules/wa-docs.ts.
 *   לקוח שולח תמונה / קובץ → נשמר בתיקיית הלקוח בדרייב, תת-תיקייה "מוואטסאפ", בשם "<לקוח> — <כיתוב> — <תאריך>",
 *     ונרשם בכרטיס (סריקות + יומן). אין תיקייה / אין גוגל → נשמר במערכת (stored_files) ונרשם בכרטיס עם קישור.
 *   איש צוות (דן / הדס / ניסים / כל משתמש עם טלפון) שולח → לא נפתח ליד. הלקוח מזוהה מהכיתוב (שם / טלפון);
 *     אחרת המערכת עונה בוואטסאפ "לאיזה כרטיס לקוח לשייך?", והתשובה (מספר מהרשימה / שם / טלפון) משייכת את כל מה שממתין.
 *     אחרי שיוך — 30 דקות המסמכים הבאים של אותו איש צוות הולכים לאותו לקוח.
 * המצב לכל מסמך נשמר בהודעה עצמה (waMsgs.doc) — כמה תמונות שמגיעות יחד לא דורסות זו את זו.
 */
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { googleAccessToken } from '@/lib/google/store'
import { ensureChildFolder, uploadFile } from '@/lib/google/drive'
import { storeFile, storedFileUrl } from '@/lib/files'
import { staffCommand, suggestDocType } from '@/lib/crm/wa-bot'
import { askText, docFileName, isDoc, matchClients, pickChoice, staffOf, type ClientLite, type StaffSettings } from '@/lib/rules/wa-docs'

type Doc = Record<string, unknown>
export interface WaDocMsg { id: string; type: string; text: string; at: string; media: { url?: string; mime?: string; caption?: string; filename?: string } | null }
type Send = (phone: string, text: string, dedup: string) => Promise<unknown>

export const WA_DOCS_FOLDER = 'מוואטסאפ'
const STICKY_MS = 30 * 60e3, PENDING_MS = 24 * 3600e3, MAX_BYTES = 25e6

export async function staffByPhone(phone: string): Promise<{ key: string; label: string } | null> {
  const [r] = await sql<{ data: StaffSettings }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`.catch(() => [])
  return staffOf(r?.data, phone)
}
async function clientsLite(): Promise<ClientLite[]> {
  const rows = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'clients' and deleted_at is null and coalesce(data->>'deletedAt', '') = ''`
  return rows.map((r) => ({ id: r.doc_id, name: String(r.data.name ?? ''), phone: String(r.data.phone ?? ''), spousePhone: String(r.data.spousePhone ?? r.data.phone2 ?? ''), status: String(r.data.status ?? '') }))
}
async function clientDoc(id: string): Promise<Doc | null> {
  const [r] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'clients' and doc_id = ${id} and deleted_at is null`; return r?.data && !r.data.deletedAt ? r.data : null
}

async function download(url: string, fetchImpl: typeof fetch = fetch): Promise<{ bytes: Buffer; mime: string }> {
  const r = await fetchImpl(url, { signal: AbortSignal.timeout(30000) })
  if (!r.ok) throw new Error('ההורדה מוואטסאפ נכשלה (' + r.status + ')')
  const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > MAX_BYTES) throw new Error('הקובץ גדול מ-25MB')
  return { bytes: buf, mime: (r.headers.get('content-type') || '').split(';')[0] || 'application/octet-stream' }
}

/** שמירת מסמך אחד בכרטיס הלקוח: דרייב (או המערכת) + סריקות + יומן. מחזיר את שם הקובץ והקישור */
export async function saveDocToClient(clientId: string, msgDocId: string, m: WaDocMsg, from: string, now: Date, fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; name?: string; url?: string; where?: 'drive' | 'system'; error?: string; ai?: unknown }> {
  const c = await clientDoc(clientId); if (!c) return { ok: false, error: 'הלקוח לא נמצא' }
  if (!m.media?.url) return { ok: false, error: 'אין קובץ' }
  let f: { bytes: Buffer; mime: string }
  try { f = await download(m.media.url, fetchImpl) } catch (e) { await writeDoc('waMsgs/' + msgDocId, 'update', { doc: { state: 'error', clientId, error: (e as Error).message, at: now.toISOString() } }); return { ok: false, error: (e as Error).message } }
  const mime = m.media.mime || f.mime, name = docFileName(String(c.name ?? ''), m, m.at || now.toISOString())
  let url = '', driveId: string | null = null, where: 'drive' | 'system' = 'system', driveErr = ''
  const folder = String(c.driveFolder ?? '')
  if (/^[A-Za-z0-9_-]{10,}$/.test(folder)) {
    try { const token = await googleAccessToken(), sub = await ensureChildFolder(token, folder, WA_DOCS_FOLDER, fetchImpl), up = await uploadFile(token, sub, name, mime, f.bytes, fetchImpl); url = up.webViewLink; driveId = up.id; where = 'drive' }
    catch (e) { driveErr = (e as Error).message }
  } else driveErr = 'ללקוח אין תיקייה בדרייב'
  if (!url) url = storedFileUrl(await storeFile(f.bytes, name, mime, 'whatsapp'))
  const rec = { id: 'wa-' + msgDocId, key: 'וואטסאפ', name, driveId, url, at: now.toISOString(), by: 'whatsapp', from, waMsg: msgDocId }
  const scans = (Array.isArray(c.scans) ? c.scans as Doc[] : []).filter((s) => s.id !== rec.id), log = Array.isArray(c.log) ? c.log : []
  const text = '📎 מסמך מוואטסאפ (' + from + '): ' + name + (where === 'drive' ? ' — נשמר בדרייב, תיקיית "' + WA_DOCS_FOLDER + '"' : ' — נשמר במערכת' + (driveErr ? ' (לא בדרייב: ' + driveErr + ')' : ''))
  await writeDoc('clients/' + clientId, 'update', { scans: [...scans, rec], log: [{ at: now.toISOString(), text, auto: true, by: 'whatsapp', url }, ...log].slice(0, 300), updatedAt: now.toISOString() })
  await writeDoc('waMsgs/' + msgDocId, 'update', { clientId, doc: { state: 'saved', clientId, name, url, where, at: now.toISOString() } })
  /* הבוט: איזה מסמך זה (הצעה של Claude) ולאיזה פריט ברשימת המסמכים — לאישור בכרטיס */
  const ai = await suggestDocType(clientId, rec.id, msgDocId, f.bytes, mime, name, now).catch((e) => { console.error('wa doc type:', (e as Error).message); return null })
  return { ok: true, name, url, where, ai }
}

async function pendingDocs(phone: string, now: Date): Promise<{ doc_id: string; data: Doc }[]> {
  return sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'waMsgs' and deleted_at is null and data->>'phone' = ${phone}
    and data->'doc'->>'state' = 'pending' and coalesce(data->>'at', '') >= ${new Date(now.getTime() - PENDING_MS).toISOString()} order by data->>'at'`
}
const asMsg = (d: Doc): WaDocMsg => ({ id: String(d.wamid ?? d.id), type: String(d.type), text: String(d.text ?? ''), at: String(d.at ?? ''), media: (d.media as WaDocMsg['media']) ?? null })

async function saveAll(phone: string, clientId: string, label: string, now: Date, send: Send, fetchImpl: typeof fetch, only: string | null = null): Promise<string> {
  /* only — מסמך אחד (כיתוב / שיוך פתוח); בלי — כל מה שממתין (תשובה לשאלה). כמה תמונות במקביל לא נשמרות פעמיים */
  const c = await clientDoc(clientId), docs = (await pendingDocs(phone, now)).filter((d) => !only || d.doc_id === only); let ok = 0, bad = 0, drive = 0
  for (const d of docs) { const r = await saveDocToClient(clientId, d.doc_id, asMsg(d.data), label, now, fetchImpl); if (r.ok) { ok++; if (r.where === 'drive') drive++ } else bad++ }
  await writeDoc('waPending/' + phone, 'set', { id: phone, phone, clientId, clientName: c?.name ?? null, until: new Date(now.getTime() + STICKY_MS).toISOString(), options: [], updatedAt: now.toISOString() })
  const who = String(c?.name ?? 'הלקוח'), msg = ok ? '✓ ' + (ok === 1 ? 'המסמך נשמר' : ok + ' מסמכים נשמרו') + ' בכרטיס של ' + who + (drive === ok ? ' ובדרייב' : drive ? ' (' + drive + ' בדרייב)' : ' (במערכת — אין תיקייה בדרייב)') + (bad ? ' · ' + bad + ' לא נשמרו' : '') + '. מה שתשלח בחצי השעה הקרובה יישמר גם אצלו.'
    : docs.length ? '⚠️ לא הצלחתי לשמור את המסמכים בכרטיס של ' + who + '. הם בתיבת הוואטסאפ במערכת.' : '✓ מעכשיו ולחצי שעה — מסמכים שתשלח יישמרו בכרטיס של ' + who + '.'
  await send(phone, msg, 'wa-doc-ok:' + phone + ':' + clientId + ':' + Math.floor(now.getTime() / 60e3))
  return msg
}

/**
 * הודעה מאיש צוות. מסמך → לקוח מהכיתוב / שיוך פתוח, אחרת שאלה. טקסט → תשובה לשאלה (מספר / שם / טלפון / ביטול).
 * מחזיר מה קרה (לבדיקות ולתשובת ה-webhook).
 */
export async function staffMessage(staff: { key: string; label: string }, phone: string, msgDocId: string, m: WaDocMsg, now: Date, send: Send, fetchImpl: typeof fetch = fetch): Promise<{ action: string; clientId?: string }> {
  const [p] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'waPending' and doc_id = ${phone} and deleted_at is null`
  const pend = p?.data ?? null, sticky = pend?.clientId && String(pend.until ?? '') > now.toISOString() ? String(pend.clientId) : null
  if (isDoc(m)) {
    const cap = String(m.media?.caption || m.text || '').trim(), hits = cap ? matchClients(await clientsLite(), cap) : []
    const target = hits.length === 1 ? hits[0]!.id : sticky
    await writeDoc('waMsgs/' + msgDocId, 'update', { doc: { state: 'pending', at: now.toISOString() }, staff: staff.key })
    if (target) { await saveAll(phone, target, staff.label, now, send, fetchImpl, msgDocId); return { action: 'saved', clientId: target } }
    const n = (await pendingDocs(phone, now)).length, opts = hits.slice(0, 9)
    await writeDoc('waPending/' + phone, 'set', { id: phone, phone, clientId: null, until: null, options: opts.map((c) => c.id), askedAt: now.toISOString(), updatedAt: now.toISOString() })
    /* כמה תמונות יחד = שאלה אחת (אותה דקה) */
    await send(phone, askText(n, opts, opts.length ? cap : ''), 'wa-ask:' + phone + ':' + Math.floor(now.getTime() / 120e3))
    return { action: 'asked' }
  }
  const t = String(m.text ?? '').trim(); if (!t) return { action: 'ignored' }
  /* פקודות לבוט: "סטטוס כהן" / "חסר כהן" / "משימה כהן: …" / "עזרה" (lib/crm/wa-bot.ts) */
  const cmd = await staffCommand(staff, phone, msgDocId, t, now, send); if (cmd) return { action: 'cmd:' + cmd.action, ...(cmd.clientId ? { clientId: cmd.clientId } : {}) }
  const waiting = (await pendingDocs(phone, now)).length
  if (/^(ביטול|בטל|cancel)$/i.test(t)) {
    if (!waiting && !sticky) return { action: 'ignored' }
    for (const d of await pendingDocs(phone, now)) await writeDoc('waMsgs/' + d.doc_id, 'update', { doc: { state: 'inbox', at: now.toISOString() } })
    await writeDoc('waPending/' + phone, 'set', { id: phone, phone, clientId: null, until: null, options: [], updatedAt: now.toISOString() })
    await send(phone, 'בוטל. ' + (waiting ? 'המסמכים נשארו בתיבת הוואטסאפ במערכת.' : ''), 'wa-cancel:' + msgDocId); return { action: 'cancelled' }
  }
  if (!waiting) {
    /* בלי מסמך שממתין: "לקוח: <שם>" קובע לאן ילכו המסמכים הבאים */
    const opts0 = Array.isArray(pend?.options) ? (pend!.options as string[]) : [], pick0 = pickChoice(t, opts0)
    if (pick0 && String(pend?.askedAt ?? '') >= new Date(now.getTime() - 3600e3).toISOString()) { await saveAll(phone, pick0, staff.label, now, send, fetchImpl); return { action: 'sticky', clientId: pick0 } }
    const lead = t.match(/^(?:לקוח|תיק|כרטיס)\s*[:：-]?\s*(.+)$/)
    if (!lead) return { action: 'chat' }
    const hits = matchClients(await clientsLite(), lead[1]!)
    if (hits.length === 1) { await saveAll(phone, hits[0]!.id, staff.label, now, send, fetchImpl); return { action: 'sticky', clientId: hits[0]!.id } }
    await send(phone, hits.length ? askText(0, hits.slice(0, 9), lead[1]!) : 'לא מצאתי לקוח "' + lead[1] + '".', 'wa-ask:' + msgDocId)
    await writeDoc('waPending/' + phone, 'set', { id: phone, phone, clientId: null, until: null, options: hits.slice(0, 9).map((c) => c.id), askedAt: now.toISOString(), updatedAt: now.toISOString() })
    return { action: 'asked' }
  }
  const options = Array.isArray(pend?.options) ? (pend!.options as string[]) : []
  const pick = pickChoice(t, options), hits = pick ? [] : matchClients(await clientsLite(), t)
  const target = pick || (hits.length === 1 ? hits[0]!.id : null)
  if (target) { await saveAll(phone, target, staff.label, now, send, fetchImpl); return { action: 'saved', clientId: target } }
  const opts = hits.slice(0, 9)
  await writeDoc('waPending/' + phone, 'set', { id: phone, phone, clientId: null, until: null, options: opts.map((c) => c.id), askedAt: now.toISOString(), updatedAt: now.toISOString() })
  await send(phone, askText(waiting, opts, t), 'wa-ask:' + msgDocId)
  return { action: 'asked' }
}

/** מסמך מלקוח (הטלפון שלו בכרטיס) — ישר לתיקייה שלו */
export async function clientDocIn(clientId: string, msgDocId: string, m: WaDocMsg, now: Date, fetchImpl: typeof fetch = fetch) {
  const c = await clientDoc(clientId); if (!c || !isDoc(m)) return null
  return saveDocToClient(clientId, msgDocId, m, 'הלקוח', now, fetchImpl)
}
