/**
 * וואטסאפ ↔ ה-CRM (דן 22/11). הכללים הטהורים ב-lib/rules/wa-cloud.ts. הנתונים ב-crm_docs:
 *   waMsgs/<id>     כל הודעה — נכנסת (in-<wamid>) או יוצאת (out-<uuid>, עם wamid אחרי השליחה) + סטטוס (נשלח / נמסר / נקרא / נכשל)
 *   waChats/<טלפון> שיחה אחת לכל מספר: הליד / הלקוח, ההודעה האחרונה, מתי הלקוח כתב לאחרונה (חלון 24 השעות), כמה לא נקראו
 *   waEvents/<id>   כל webhook גולמי (SERVER_ONLY)
 * מספר שלא מוכר (לא ליד ולא לקוח) → ליד חדש "וואטסאפ נכנס". כל שליחה — דרך תיבת היוצא (הנחיה 16).
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { sql } from '@/lib/db'
import { freeDocId, writeDoc } from '@/lib/crm/store'
import { leadByPhone } from '@/lib/crm/voicenter'
import { phoneVariants } from '@/lib/crm/inbound'
import { flushOutbox } from '@/lib/jobs/outbox'
import { fromWa, parseWebhook, waConfig, windowOpen, type WaIn } from '@/lib/rules/wa-cloud'
import { parseGreen, type GreenMsg } from '@/lib/rules/wa-green'
import { greenApiConfig } from '@/lib/outbox/green-api'
import { clientDocIn, leadDocIn, staffByPhone, staffMessage } from '@/lib/crm/wa-docs'
import { isDoc, staffOf, type StaffSettings } from '@/lib/rules/wa-docs'
import { ilHm, inQuiet, isAutoBy, quietCfg, quietText } from '@/lib/rules/wa-quiet'
import { approveId, approveWhy, needsApproval } from '@/lib/rules/wa-approve'
import { ackClient, leadBot } from '@/lib/crm/wa-bot'
import { warmInbound } from '@/lib/crm/wa-warm'
import { buildIndex, matchMail } from '@/lib/rules/mail-clients'

type Doc = Record<string, unknown>
const safe = (s: string) => String(s).replace(/[^\w.\-:]/g, '_').slice(0, 180)
async function docById(coll: string, id: string): Promise<Doc | null> {
  /* מחיקה במערכת = deletedAt במסמך — נחשב כאילו אין (שהודעה לא תיפול לליד / לקוח / שיחה שנמחקו) */
  const [r] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = ${coll} and doc_id = ${id} and deleted_at is null`; return r?.data && !r.data.deletedAt ? r.data : null
}
async function clientByPhone(phone: string): Promise<{ id: string; data: Doc } | null> {
  const v = phoneVariants(phone); if (!v.length) return null
  const [r] = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'clients' and deleted_at is null and coalesce(data->>'deletedAt', '') = ''
    and regexp_replace(coalesce(data->>'phone', ''), '\\D', '', 'g') = any(${v}::text[]) order by updated_at desc limit 1`
  return r ? { id: r.doc_id, data: r.data } : null
}
const preview = (m: { type: string; text: string; media?: unknown }) => (m.text || ({ image: '📷 תמונה', document: '📄 מסמך', audio: '🎤 הודעה קולית', video: '🎬 וידאו', sticker: 'מדבקה', location: '📍 מיקום' } as Record<string, string>)[m.type] || 'הודעה').slice(0, 160)

export async function logWaEvent(payload: unknown, now: Date): Promise<string> {
  const id = 'wa-' + now.getTime() + '-' + randomBytes(3).toString('hex')
  await writeDoc('waEvents/' + id, 'set', { payload, receivedAt: now.toISOString() }).catch(() => {}); return id
}

/* דן 5/12: "נעבוד עם הקרנות על אותו וואטסאפ, ועדכונים מהקרנות יופיעו ישירות ויתועדו בכרטיס הלקוח".
   מספר של איש קשר מקצועי (גוף מימון / בנק / עו״ד / שמאי / רו״ח — אנשי קשר או כרטיס גוף) הוא לא ליד: ההודעה נשמרת כ"גוף",
   ולקוח ששמו המלא מופיע בהודעה מקבל ביומן "🏦 עדכון מ<הגוף> בוואטסאפ". שיוך ידני של השיחה (waChats.party / clientId) גובר. */
const PARTY_CATS = ['bank', 'fund', 'lawyer', 'appraiser', 'cpa']
export interface Party { name: string; org: string; cat: string }
async function partyByPhone(phone: string): Promise<Party | null> {
  const v = phoneVariants(phone); if (!v.length) return null
  const [c] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'contacts' and deleted_at is null and coalesce(data->>'deletedAt', '') = '' and coalesce(data->>'cat', '') = any(${PARTY_CATS}::text[])
    and regexp_replace(coalesce(data->>'phone', ''), '\\D', '', 'g') = any(${v}::text[]) limit 1`
  if (c) return { name: String(c.data.name ?? ''), org: String(c.data.org ?? ''), cat: String(c.data.cat ?? '') }
  const [l] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'lenders' and deleted_at is null and coalesce(data->>'deletedAt', '') = '' and coalesce(data->>'kind', '') <> 'developer'
    and regexp_replace(coalesce(data->>'phone', ''), '\\D', '', 'g') = any(${v}::text[]) limit 1`
  return l ? { name: String(l.data.contact ?? l.data.name ?? ''), org: String(l.data.name ?? ''), cat: 'fund' } : null
}
/** הלקוח שהשם המלא שלו מופיע בהודעה (אותו כלל כמו במיילים) */
async function clientNamedIn(text: string): Promise<{ id: string; name: string } | null> {
  if (!text.trim()) return null
  const rows = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'clients' and deleted_at is null and coalesce(data->>'deletedAt', '') = ''`
  const ix = buildIndex(rows.map((r) => ({ id: r.doc_id, name: String(r.data.name ?? '') })), []), hit = matchMail({ from: '', to: [], cc: [], subject: text.slice(0, 400) }, [], ix)
  return hit ? { id: hit.id, name: hit.name } : null
}
async function partyInbound(m: WaIn, id: string, phone: string, at: string, chat: Doc | null, party: Party, now: Date) {
  const who = party.org && party.name ? party.name + ' (' + party.org + ')' : party.org || party.name || phone
  const named = (chat?.clientId as string) ? { id: String(chat!.clientId), name: '' } : await clientNamedIn(m.text || '')
  await writeDoc('waMsgs/' + id, 'set', { id, wamid: m.id, dir: 'in', phone, name: who, type: m.type, text: m.text, media: m.media, replyTo: m.replyTo, at, leadId: null, clientId: named?.id ?? null, party, receivedAt: now.toISOString() })
  await writeDoc('waChats/' + phone, 'set', { ...(chat || {}), id: phone, phone, name: who, party, leadId: null, clientId: (chat?.clientId as string) || null, lastAt: at, lastText: preview(m), lastDir: 'in', lastInAt: at, unread: Number(chat?.unread || 0) + 1, updatedAt: now.toISOString() })
  if (named) { const c = await docById('clients', named.id)
    if (c && !(Array.isArray(c.log) ? c.log as Doc[] : []).some((x) => x.ref === 'wa:' + id))
      await writeDoc('clients/' + named.id, 'update', { log: [{ at, by: 'whatsapp', who, text: '🏦 עדכון מ' + who + ' בוואטסאפ: ' + preview(m), auto: true, ref: 'wa:' + id }, ...((c.log as Doc[]) ?? [])].slice(0, 300), lastPartyUpdate: { at, who, text: preview(m) }, updatedAt: now.toISOString() }) }
  return { id, lead: null, client: named?.id ?? null, createdLead: false, dup: false, party: true }
}

async function inbound(m: WaIn, now: Date, staff: { key: string; label: string } | null = null): Promise<{ id: string; lead: string | null; client: string | null; createdLead: boolean; dup: boolean; party?: boolean }> {
  const id = 'in-' + safe(m.id)
  if (await docById('waMsgs', id)) return { id, lead: null, client: null, createdLead: false, dup: true }
  const phone = fromWa(m.from), at = m.at || now.toISOString()
  const chat = await docById('waChats', phone)
  if (staff) {
    /* איש צוות (דן / הדס / ניסים…) — לא ליד ולא לקוח; המסמכים שלו משויכים ללקוח בנפרד (lib/crm/wa-docs.ts) */
    await writeDoc('waMsgs/' + id, 'set', { id, wamid: m.id, dir: 'in', phone, name: staff.label, type: m.type, text: m.text, media: m.media, replyTo: m.replyTo, at, leadId: null, clientId: null, staff: staff.key, receivedAt: now.toISOString() })
    await writeDoc('waChats/' + phone, 'set', { ...(chat || {}), id: phone, phone, name: staff.label, staff: staff.key, leadId: null, clientId: null, lastAt: at, lastText: preview(m), lastDir: 'in', lastInAt: at, unread: Number(chat?.unread || 0) + 1, updatedAt: now.toISOString() })
    return { id, lead: null, client: null, createdLead: false, dup: false }
  }
  /* גוף / איש מקצוע: שיוך ידני של השיחה כגוף, או מספר של איש קשר מקצועי — כל עוד השיחה לא שויכה ידנית ללקוח / ליד */
  const party = (chat?.party as Party | undefined) ?? (chat?.assignedBy ? null : await partyByPhone(phone))
  if (party) return partyInbound(m, id, phone, at, chat, party, now)
  let leadId = (chat?.leadId as string) || null, clientId = (chat?.clientId as string) || null, createdLead = false
  if (leadId && !(await docById('leads', leadId))) leadId = null; if (clientId && !(await docById('clients', clientId))) clientId = null /* הכרטיס נמחק — מחפשים שוב לפי הטלפון */
  if (!leadId && !clientId) { const l = await leadByPhone(phone); if (l) leadId = l.id; else { const c = await clientByPhone(phone); if (c) clientId = c.id } }
  if (!leadId && !clientId) {
    leadId = 'wa-' + phone + '-' + at.slice(0, 10)
    if (!(await docById('leads', leadId))) {
      leadId = await freeDocId('leads', leadId) /* ליד מאותו יום שנמחק — לא נדרס, נפתח חדש לידו */
      await writeDoc('leads/' + leadId, 'set', { id: leadId, name: m.name || 'וואטסאפ ' + phone, phone, division: 'finance', source: 'whatsapp', channel: 'וואטסאפ', platform: 'וואטסאפ', stage: 'new', createdAt: at,
        log: [{ at, by: 'whatsapp', who: 'וואטסאפ', text: 'נפתח מהודעת וואטסאפ: ' + preview(m), auto: true }] })
      createdLead = true
    }
  }
  await writeDoc('waMsgs/' + id, 'set', { id, wamid: m.id, dir: 'in', phone, name: m.name || null, type: m.type, text: m.text, media: m.media, replyTo: m.replyTo, at, leadId, clientId, receivedAt: now.toISOString() })
  await writeDoc('waChats/' + phone, 'set', { ...(chat || {}), id: phone, phone, name: m.name || (chat?.name as string) || null, leadId, clientId, lastAt: at, lastText: preview(m), lastDir: 'in', lastInAt: at, unread: Number(chat?.unread || 0) + 1, updatedAt: now.toISOString() })
  return { id, lead: leadId, client: clientId, createdLead, dup: false }
}

async function status(s: { id: string; status: string; at: string; error: string | null }): Promise<boolean> {
  const [r] = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'waMsgs' and data->>'wamid' = ${s.id} and deleted_at is null limit 1`
  if (!r) return false
  const rank: Record<string, number> = { pending: 0, queued: 0, sent: 1, delivered: 2, read: 3, failed: 4 }
  if ((rank[s.status] ?? 0) <= (rank[String(r.data.status)] ?? -1) && s.status !== 'failed') return true /* "נמסר" שמגיע אחרי "נקרא" לא מוריד */
  await writeDoc('waMsgs/' + r.doc_id, 'update', { status: s.status, [s.status + 'At']: s.at, ...(s.error ? { error: s.error } : {}) }); return true
}

export async function handleWaWebhook(body: unknown, now: Date) {
  const P = parseWebhook(body), cfg = waConfig()
  /* webhook של מספר אחר באותו חשבון (WISE יכולה לחבר כמה מספרים) — לא שלנו */
  if (cfg && P.phoneIds.length && !P.phoneIds.includes(cfg.phoneId)) return { ok: true, skipped: 'other_number', messages: 0, statuses: 0 }
  const res = []; for (const m of P.messages) {
    const r = await inbound(m, now); res.push(r)
    /* הבוט ללידים חדשים מחוץ לשעות — גם בחיבור של Meta (החלון של 24 שעות פתוח: הליד כתב עכשיו) */
    if (!r.dup && r.lead && !r.client) await leadBot(r.lead, fromWa(m.from), r.id, m.text || '', r.createdLead, now, (to, text, dedup) => sendWa({ phone: to, text, by: 'whatsapp-bot', dedup }, now)).catch((e) => console.error('wa bot:', (e as Error).message))
    if (!r.dup && r.lead && !r.createdLead) await warmInbound(r.lead, m.text || '', now).catch((e) => console.error('wa warm:', (e as Error).message))
  }
  let st = 0; for (const s of P.statuses) if (await status(s)) st++
  return { ok: true, messages: res.filter((r) => !r.dup).length, createdLeads: res.filter((r) => r.createdLead).length, statuses: st }
}

/* ── Green-API (דן 30/11): אותו מבנה בדיוק — waMsgs / waChats, כרטיס הליד / הלקוח לפי הטלפון ── */
/** הודעה שנשלחה מהטלפון עצמו או דרך ה-API ולא מה-CRM — נשמרת כיוצאת, כדי שההיסטוריה תהיה מלאה */
async function outgoing(m: GreenMsg, now: Date): Promise<{ id: string; dup: boolean }> {
  const [ex] = await sql<{ doc_id: string }[]>`select doc_id from crm_docs where coll = 'waMsgs' and data->>'wamid' = ${m.id} and deleted_at is null limit 1`
  if (ex) return { id: ex.doc_id, dup: true }
  const id = 'out-g-' + safe(m.id), phone = fromWa(m.from), at = m.at || now.toISOString(), chat = await docById('waChats', phone)
  if (await docById('waMsgs', id)) return { id, dup: true }
  let leadId = (chat?.leadId as string) || null, clientId = (chat?.clientId as string) || null
  if (leadId && !(await docById('leads', leadId))) leadId = null; if (clientId && !(await docById('clients', clientId))) clientId = null
  if (!leadId && !clientId) { const l = await leadByPhone(phone); if (l) leadId = l.id; else { const c = await clientByPhone(phone); if (c) clientId = c.id } }
  await writeDoc('waMsgs/' + id, 'set', { id, wamid: m.id, dir: 'out', phone, type: m.type, text: m.text, media: m.media, at, leadId, clientId, status: 'sent', by: 'phone', receivedAt: now.toISOString() })
  await writeDoc('waChats/' + phone, 'set', { ...(chat || {}), id: phone, phone, leadId, clientId, lastAt: at, lastText: preview(m), lastDir: 'out', updatedAt: now.toISOString() })
  return { id, dup: false }
}
export async function handleGreenWebhook(body: unknown, now: Date) {
  const P = parseGreen(body), cfg = greenApiConfig()
  /* webhook של מופע אחר — לא שלנו */
  if (cfg && P.instance && P.instance !== cfg.idInstance) return { ok: true, skipped: 'other_instance' }
  if (P.kind === 'status' && P.status) return { ok: true, status: await status(P.status) }
  if (P.kind !== 'message' || !P.message || !P.message.id) return { ok: true, skipped: P.skipped || 'ignored' }
  if (P.message.dir === 'in') {
    const m = P.message, phone = fromWa(m.from), staff = await staffByPhone(phone), r = await inbound(m, now, staff)
    let doc: unknown = null, bot: unknown = null
    if (!r.dup) {
      /* מסמכים (דן 30/11): מאיש צוות — לפי הכיתוב / שאלה "לאיזה לקוח"; מלקוח — ישר לכרטיס ולדרייב שלו */
      const send = (to: string, text: string, dedup: string) => sendWa({ phone: to, text, by: 'whatsapp-bot', dedup }, now)
      try {
        if (staff) doc = await staffMessage(staff, phone, r.id, m, now, send)
        /* גוף ששולח מסמך על לקוח (השם בכיתוב) — לכרטיס ולדרייב של הלקוח, בלי "קיבלנו" לגוף */
        else if (r.party) { if (isDoc(m) && r.client) doc = await clientDocIn(r.client, r.id, m, now) }
        else {
          const cid = r.client || (r.lead ? String((await docById('leads', r.lead))?.clientId || '') || null : null)
          if (isDoc(m) && cid) { doc = await clientDocIn(cid, r.id, m, now); if ((doc as { ok?: boolean } | null)?.ok) await ackClient(cid, phone, now, send) }
          /* ליד (עוד לא לקוח) ששולח מסמך — לתיקייה של הליד בדרייב (דן 1/12) */
          else if (isDoc(m) && r.lead) doc = await leadDocIn(r.lead, r.id, m, now)
          /* ליד חדש מחוץ לשעות הפעילות — הבוט שואל כמה שאלות (lib/crm/wa-bot.ts) */
          if (r.lead && !cid) bot = await leadBot(r.lead, phone, r.id, m.text || '', r.createdLead, now, send)
          /* ליד בחימום שענה — הרצף נעצר ונפתחת משימה לחזור אליו ("הסר" — לא שולחים יותר) */
          if (r.lead && !r.createdLead) await warmInbound(r.lead, m.text || '', now).catch((e) => console.error('wa warm:', (e as Error).message))
        }
      } catch (e) { console.error('wa doc:', (e as Error).message); doc = { error: (e as Error).message } }
    }
    return { ok: true, dir: 'in', id: r.id, dup: r.dup, leadId: r.lead, clientId: r.client, createdLead: r.createdLead, staff: staff?.key ?? null, doc, bot }
  }
  const r = await outgoing(P.message, now); return { ok: true, dir: 'out', id: r.id, dup: r.dup }
}

/** מי ששולח לבד (לא איש צוות): הבוט, אישור קבלה, מנהל המשרד, חימום לידים */
export const isAutoSender = (by: string) => /^(whatsapp|wa-|warm)/.test(String(by ?? ''))
/** מחיקת שיחה (דן 8/12 — לדן בלבד): השיחה וכל ההודעות של המספר — מחיקה רכה (deleted_at), כמו כל מחיקה במערכת.
    הודעה חדשה מאותו מספר פותחת שיחה חדשה; ההודעות שנמחקו לא חוזרות. מחזיר כמה הודעות נמחקו */
export async function deleteChat(phone0: string): Promise<{ ok: boolean; messages: number; error?: string }> {
  const phone = fromWa(phone0); if (!/^0\d{8,9}$/.test(phone)) return { ok: false, messages: 0, error: 'מספר לא תקין' }
  const msgs = await sql<{ doc_id: string }[]>`update crm_docs set deleted_at = now(), seq = nextval('crm_docs_seq')
    where coll = 'waMsgs' and deleted_at is null and data->>'phone' = ${phone} returning doc_id`
  await sql`update crm_docs set deleted_at = now(), seq = nextval('crm_docs_seq') where coll in ('waChats', 'waPending') and doc_id = ${phone} and deleted_at is null`
  return { ok: true, messages: msgs.length }
}
/** ההודעה נשמרת ב-waApprove/<מזהה קבוע>. כבר אושרה ונשלחה — כאילו נשלחה (dup); דולגה — לא שולחים; ממתינה — ממתינה */
async function holdForApproval(o: WaSend, phone: string, now: Date): Promise<{ ok: boolean; id?: string; error?: string; status?: string; dup?: boolean }> {
  const id = approveId({ phone, text: o.text, by: o.by, dedup: o.dedup })
  const cur = await docById('waApprove', id)
  if (cur?.status === 'sent') return { ok: true, dup: true, id }
  if (cur?.status === 'skipped') return { ok: false, status: 'skipped', error: 'דולג (לא אושר)', id }
  if (cur) return { ok: false, status: 'approval', error: 'ממתין לאישור', id }
  let leadId = o.leadId ?? null, clientId = o.clientId ?? null
  if (!leadId && !clientId) { const l = await leadByPhone(phone); if (l) leadId = l.id; else { const c = await clientByPhone(phone); if (c) clientId = c.id } }
  const name = clientId ? String((await docById('clients', clientId))?.name ?? '') : leadId ? String((await docById('leads', leadId))?.name ?? '') : ''
  await writeDoc('waApprove/' + id, 'set', { id, phone, name, leadId, clientId, text: o.text ?? '', template: o.template ?? null, by: o.by, why: approveWhy(o.by), dedup: o.dedup ?? null,
    status: 'pending', createdAt: now.toISOString() }, { via: 'wa-approve' })
  return { ok: false, status: 'approval', error: 'ממתין לאישור', id }
}
/** אישור / דילוג — דן, רמי, ניסים או הדס (app/api/crm/whatsapp action approve / skip). העריכה נשמרת ונשלחת */
export async function decideApproval(id: string, act: 'send' | 'skip', by: string, text: string | null, now: Date): Promise<{ ok: boolean; error?: string; status?: string }> {
  const q = await docById('waApprove', id)
  if (!q) return { ok: false, error: 'ההודעה לא נמצאה' }
  if (q.status !== 'pending') return { ok: false, error: q.status === 'sent' ? 'כבר נשלחה' : 'כבר דולגה' }
  if (act === 'skip') { await writeDoc('waApprove/' + id, 'update', { status: 'skipped', decidedBy: by, decidedAt: now.toISOString() }, { by, via: 'wa-approve' }); return { ok: true, status: 'skipped' } }
  const body = (text ?? String(q.text ?? '')).trim()
  const r = await sendWa({ phone: String(q.phone), leadId: (q.leadId as string) ?? null, clientId: (q.clientId as string) ?? null, text: body, template: (q.template as WaSend['template']) ?? null, by, dedup: q.dedup ? String(q.dedup) : undefined }, now)
  if (!r.ok && r.status !== 'queued' && !r.dup) return { ok: false, error: r.error || 'לא נשלח' }
  await writeDoc('waApprove/' + id, 'update', { status: 'sent', text: body, edited: body !== String(q.text ?? ''), decidedBy: by, decidedAt: now.toISOString() }, { by, via: 'wa-approve' })
  return { ok: true, status: 'sent' }
}
export interface WaSend { phone: string; leadId?: string | null; clientId?: string | null; text?: string; template?: { name: string; lang?: string; params?: string[]; body?: string } | null; by: string; /** אותו מפתח = נשלח פעם אחת */ dedup?: string }
export async function sendWa(o: WaSend, now: Date): Promise<{ ok: boolean; id?: string; error?: string; status?: string; dup?: boolean }> {
  /* Meta (ה-API הרשמי) כשמוגדר; אחרת Green-API — שם אין חלון 24 שעות ואין תבניות */
  const cfg = waConfig(), green = !cfg && !!greenApiConfig(); if (!cfg && !green) return { ok: false, error: 'וואטסאפ לא מחובר בשרת (Green-API: GREEN_API_ID_INSTANCE + GREEN_API_TOKEN)' }
  const phone = fromWa(o.phone); if (!/^0\d{8,9}$/.test(phone)) return { ok: false, error: 'מספר טלפון לא תקין' }
  const chat = await docById('waChats', phone), tpl = o.template && o.template.name ? o.template : null, text = String(o.text || '').trim()
  if (!tpl && !text) return { ok: false, error: 'אין מה לשלוח' }
  /* דן 14/12: אחרי 20:30 (עד 08:00) — בלי הודעות אוטומטיות ללקוחות. לצוות ולמה שאדם שולח בעצמו — כן. לא נכנס לתור (ננסה שוב בבוקר) */
  if (isAutoBy(o.by)) { const st = await docById('settings', 'main'), q = quietCfg(st?.waQuiet as never), toStaff = !!staffOf(st as StaffSettings, phone)
    /* דן 17/12: הודעה אוטומטית ללקוח / ליד — לא יוצאת לבד. נכנסת לרשימת "לאישור" (דן / רמי / ניסים / הדס), ויוצאת רק כשמאשרים */
    if (needsApproval(o.by, toStaff, st)) return holdForApproval(o, phone, now)
    if (inQuiet(ilHm(now), q) && !toStaff) return { ok: false, status: 'quiet', error: quietText(q) } }
  if (tpl && green) return { ok: false, error: 'תבניות — רק בחיבור הרשמי של Meta. ב-Green-API שולחים הודעה רגילה' }
  if (!tpl && !green && !windowOpen(chat?.lastInAt as string, now.getTime())) return { ok: false, error: 'עברו 24 שעות מההודעה האחרונה של הלקוח (או שהוא עוד לא כתב) — אפשר לשלוח רק תבנית מאושרת' }
  const local = 'out-' + randomUUID(), shown = tpl ? (tpl.body || ('תבנית: ' + tpl.name)).replace(/\{\{\s*(\d+)\s*\}\}/g, (m, i) => (tpl.params || [])[Number(i) - 1] ?? m) : text
  let leadId = o.leadId ?? (chat?.leadId as string) ?? null, clientId = o.clientId ?? (chat?.clientId as string) ?? null
  /* כפתור וואטסאפ מכל מקום במערכת — ההודעה נשמרת בכרטיס הליד / הלקוח של המספר */
  if (!leadId && !clientId) { const l = await leadByPhone(phone); if (l) leadId = l.id; else { const c = await clientByPhone(phone); if (c) clientId = c.id } }
  const key = o.dedup ? 'wa:' + o.dedup : 'wa:' + local
  const [ins] = await sql<{ id: string }[]>`insert into outbox (channel, target, subject, body, payload, dedup_key)
    values ('whatsapp', ${phone}, ${'וואטסאפ'}, ${shown}, ${sql.json((tpl ? { wa: { kind: 'template', name: tpl.name, lang: tpl.lang || 'he', params: tpl.params || [] } } : { wa: { kind: 'text', text } }) as never)}, ${key})
    on conflict (dedup_key) where dedup_key is not null and deleted_at is null do nothing returning id`
  if (!ins) return { ok: true, dup: true }
  await writeDoc('waMsgs/' + local, 'set', { id: local, dir: 'out', phone, type: tpl ? 'template' : 'text', text: shown, template: tpl ? { name: tpl.name, lang: tpl.lang || 'he', params: tpl.params || [] } : null, at: now.toISOString(), by: o.by, leadId, clientId, status: 'pending' })
  await flushOutbox({ ids: [ins.id] }).catch((e) => console.error('outbox:', (e as Error).message))
  const [r] = await sql<{ status: string; last_error: string | null; payload: { messageId?: string } | null }[]>`select status, last_error, payload from outbox where id = ${ins.id}`
  const sent = r?.status === 'sent', st = sent ? 'sent' : r?.status === 'failed' ? 'failed' : 'queued'
  await writeDoc('waMsgs/' + local, 'update', { status: st, ...(sent ? { wamid: r?.payload?.messageId ?? null, sentAt: now.toISOString() } : {}), ...(r?.last_error ? { error: r.last_error } : {}), outboxId: ins.id })
  /* דן 5/12 (וואטסאפ קבוע): תשובה אוטומטית (הבוט, "קיבלנו", מנהל המשרד, חימום) לא מסמנת "נקרא" — רק תשובה של איש צוות */
  const auto = isAutoSender(o.by)
  await writeDoc('waChats/' + phone, 'set', { ...(chat || {}), id: phone, phone, leadId, clientId, lastAt: now.toISOString(), lastText: shown.slice(0, 160), lastDir: 'out', unread: auto ? Number(chat?.unread || 0) : 0, updatedAt: now.toISOString() })
  return sent ? { ok: true, id: local, status: st } : { ok: false, id: local, status: st, error: r?.last_error || (st === 'queued' ? 'ממתין בתור — ננסה שוב אוטומטית' : 'לא נשלח') }
}
