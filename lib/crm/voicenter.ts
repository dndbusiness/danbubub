/**
 * וויאסנטר ↔ ה-CRM: מה שקורה מול המסד. הכללים הטהורים ב-lib/rules/voicenter-cdr.ts.
 *
 * מותאם למה שכבר קיים: הנתונים של ה-CRM יושבים ב-crm_docs (לא בטבלאות נפרדות) —
 *   calls/<ivruniqueid>   כל שיחה (upsert לפי המזהה — וויאסנטר שולחת כל CDR פעמיים)
 *   vcEvents/<id>         כל בקשה גולמית מוויאסנטר + סטטוס עיבוד (SERVER_ONLY — לא יוצא לדפדפן)
 *   leads/<id>.calls[]    הרשומה הקצרה שהדף כבר מציג ומונה, + lastCallAt / callsCount
 *   tasks/vcm-<…>         שיחה נכנסת שלא נענתה → "לחזור ללקוח" (ruleKey ייחודי לשיחה)
 */
import { randomBytes } from 'node:crypto'
import { sql } from '@/lib/db'
import { freeDocId, writeDoc } from '@/lib/crm/store'
import { crmSettings } from '@/lib/crm/auth'
import { phoneVariants } from '@/lib/crm/inbound'
import { repMap } from '@/lib/rules/voicenter'
import { leadCallRec, missedNeedsTask, missedTaskKey, parseCdr, type CdrCall } from '@/lib/rules/voicenter-cdr'

type Doc = Record<string, unknown>
const safeId = (s: string) => String(s).replace(/[^\w.\-:]/g, '_').slice(0, 180)

export async function logEvent(kind: string, payload: unknown, now: Date): Promise<string> {
  const id = kind + '-' + now.getTime() + '-' + randomBytes(3).toString('hex')
  await writeDoc('vcEvents/' + id, 'set', { kind, payload, receivedAt: now.toISOString(), processed: false }).catch(() => {})
  return id
}
export async function markEvent(id: string, ok: boolean, info: Doc = {}): Promise<void> {
  await writeDoc('vcEvents/' + id, 'update', { processed: ok, ...info }).catch(() => {})
}

/** הליד החדש ביותר עם הטלפון הזה (בכל הפורמטים שבהם הוא עשוי להיות שמור) */
export async function leadByPhone(phone: string): Promise<{ id: string; data: Doc } | null> {
  const v = phoneVariants(phone); if (!v.length) return null
  const [r] = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'leads' and deleted_at is null and coalesce(data->>'deletedAt', '') = ''
    and regexp_replace(coalesce(data->>'phone', ''), '\\D', '', 'g') = any(${v}::text[]) order by updated_at desc limit 1`
  return r ? { id: r.doc_id, data: r.data } : null
}
export async function leadsCountByPhone(phone: string): Promise<number> {
  const v = phoneVariants(phone); if (!v.length) return 0
  const [r] = await sql<{ n: number }[]>`select count(*)::int as n from crm_docs where coll = 'leads' and deleted_at is null
    and regexp_replace(coalesce(data->>'phone', ''), '\\D', '', 'g') = any(${v}::text[])`
  return r?.n ?? 0
}
export async function clientByPhone(phone: string): Promise<{ id: string; data: Doc } | null> {
  const v = phoneVariants(phone); if (!v.length) return null
  const [r] = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'clients' and deleted_at is null and coalesce(data->>'deletedAt', '') = ''
    and (regexp_replace(coalesce(data->>'phone', ''), '\\D', '', 'g') = any(${v}::text[]) or regexp_replace(coalesce(data->>'spousePhone', ''), '\\D', '', 'g') = any(${v}::text[]))
    order by updated_at desc limit 1`
  return r ? { id: r.doc_id, data: r.data } : null
}
/* דן 27/12: אותה שיחה שכבר נקלטה מהדוח במייל (source = 'mail') — אותו מספר, אותו כיוון, עד 90 שנ׳. רק רשומות שהקליטה מהמייל יצרה */
async function mailTwin(c: CdrCall): Promise<string | null> {
  const v = phoneVariants(c.customer); if (!v.length) return null
  const [r] = await sql<{ doc_id: string }[]>`select doc_id from crm_docs where coll = 'calls' and deleted_at is null and data->>'source' = 'mail'
    and coalesce(data->>'supersededBy', '') = '' and data->>'dir' = ${c.dir} and regexp_replace(coalesce(data->>'customer', ''), '\\D', '', 'g') = any(${v}::text[])
    and abs(extract(epoch from ((data->>'at')::timestamptz - ${c.at}::timestamptz))) <= 90 order by doc_id limit 1`
  return r?.doc_id ?? null
}
export async function docById(coll: string, id: string): Promise<Doc | null> {
  const [r] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = ${coll} and doc_id = ${id} and deleted_at is null`
  return r?.data ?? null
}

/** הנציג: לפי השלוחה, אחרת לפי שם / קוד הנציג (מיפוי ידני ב-voicenterReps) */
export function repKeyOf(c: Pick<CdrCall, 'ext' | 'rep' | 'repCode'>, map: Record<string, string>): string | null {
  for (const k of [c.ext, c.repCode, c.rep]) { const v = map[String(k ?? '').trim().toLowerCase()]; if (v) return v }
  return null
}

export interface CdrResult { ok: boolean; error?: string; call?: string; lead?: string | null; client?: string | null; createdLead?: boolean; task?: string | null; duplicate?: boolean; existed?: boolean }

/** השורה ביומן: מי, תיאור השיחה, הסיכום, הערות הנציג */
const aiText = (c: CdrCall) => ['📞 ' + (c.dir === 'in' ? 'שיחה נכנסת' : 'שיחה יוצאת') + (c.rep ? ' — ' + c.rep : ''), c.aiTitle ? 'תיאור: ' + c.aiTitle.slice(0, 300) : '', c.aiSummary ? '🤖 סיכום שיחה: ' + c.aiSummary.slice(0, 1500) : '', c.notes ? 'הערות הנציג: ' + c.notes.slice(0, 600) : ''].filter(Boolean).join('\n')
/** opts (ייבוא מקובץ הפורטל): by — הנציג כשהשלוחה לא בקובץ; extra — שדות לרשומת השיחה (מקור, אסמכתה) */
/* noNewLead / noMissedTask — לקליטה מהמייל (דן 27/12): מספר לא מוכר לא פותח ליד; משימת החזרה — אחת למספר, בקליטה עצמה. ברירת המחדל — כמו קודם */
export async function handleCdr(body: Doc, now: Date, opts: { by?: string | null; extra?: Doc; noNewLead?: boolean; noMissedTask?: boolean } = {}): Promise<CdrResult> {
  const c = parseCdr(body, now)
  if ('error' in c) return { ok: false, error: c.error }
  const settings = (await crmSettings()) as Doc
  const by = repKeyOf(c, repMap(settings as never)) ?? opts.by ?? null
  const callId = safeId(c.ivr)
  const prev = await docById('calls', callId)

  // הלקוח: var_leadId (מהחיוג / החייגן) גובר; אחרת לפי הטלפון — ליד, ואם אין — לקוח קיים
  let lead: { id: string; data: Doc } | null = null
  if (c.leadId) { const d = await docById('leads', c.leadId); if (d) lead = { id: c.leadId, data: d } }
  if (!lead && !c.hidden && c.dir !== 'internal' && c.customer) lead = await leadByPhone(c.customer)
  /* לקוח: לפי הטלפון, או הלקוח שנפתח מהליד (ליד שחתם) — כדי שהשיחה תופיע גם בכרטיס הלקוח (דן 3/12) */
  let client: { id: string; data: Doc } | null = null
  /* חיוג מכרטיס הלקוח — var_clientId חוזר ב-CDR: הלקוח בוודאות */
  if (c.clientId) { const d = await docById('clients', c.clientId); if (d) client = { id: c.clientId, data: d } }
  if (!client && lead?.data.clientId) { const d = await docById('clients', String(lead.data.clientId)); if (d) client = { id: String(lead.data.clientId), data: d } }
  /* דן 5/12: גם כשיש ליד שלא קושר ללקוח (או ליד כפול) — הלקוח לפי הטלפון, כדי שההקלטה והסיכום יגיעו לכרטיס הלקוח */
  if (!client && !c.hidden && c.customer && c.dir !== 'internal') client = await clientByPhone(c.customer)

  // שיחה נכנסת ממספר שלא מוכר (לא ליד ולא לקוח) → ליד חדש, "שיחה נכנסת" (או החברה לפי ה-DID בהגדרות)
  let createdLead = false
  if (!opts.noNewLead && !lead && !client && !prev && c.dir === 'in' && !c.hidden && c.customer.length >= 9) {
    const didDiv = ((settings.vcDidDivision as Record<string, string> | undefined) ?? {})[c.did] === 'realestate' ? 'realestate' : 'finance'
    const id = await freeDocId('leads', 'vc-' + c.customer + '-' + c.at.slice(0, 10)) /* ליד מאותו יום שנמחק — לא נדרס */
    const data: Doc = { id, name: 'שיחה נכנסת ' + c.customer, phone: c.customer, division: didDiv, source: 'voicenter', channel: 'שיחה נכנסת', platform: 'שיחה נכנסת',
      stage: 'new', createdAt: c.at, ...(c.did ? { did: c.did } : {}), ...(by && c.answered ? { resp: by } : {}),
      log: [{ at: c.at, by: 'voicenter', who: 'מרכזייה', text: 'נפתח משיחה נכנסת' + (c.answered ? ' (נענתה' + (c.rep ? ' ע"י ' + c.rep : '') + ')' : ' שלא נענתה'), auto: true }] }
    await writeDoc('leads/' + id, 'set', data)
    lead = { id, data }; createdLead = true
  }

  // השיחה עצמה — upsert לפי ivruniqueid (שליחה כפולה = אותו מסמך)
  /* CDR / Calls.csv שמגיע אחרי שהשיחה כבר נקלטה מהמייל — הרשומה מהמייל מוסתרת ומוחלפת (בלי כפילות). רק כשהקליטה מהמייל הופעלה ויצרה רשומות */
  const twin = !prev && opts.extra?.source !== 'mail' && !c.hidden && c.dir !== 'internal' && c.customer ? await mailTwin(c) : null
  if (twin) await writeDoc('calls/' + twin, 'update', { hidden: true, supersededBy: callId })
  const rec: Doc = { ...c, ...(opts.extra ?? {}), id: callId, leadId: lead?.id ?? null, clientId: client?.id ?? null, by, receivedAt: (prev?.receivedAt as string) ?? now.toISOString(), updatedAt: now.toISOString() }
  const same = prev && JSON.stringify({ ...prev, receivedAt: 0, updatedAt: 0 }) === JSON.stringify({ ...rec, receivedAt: 0, updatedAt: 0 })
  if (!same) await writeDoc('calls/' + callId, 'set', rec)

  // בכרטיס הליד: הרשומה הקצרה (רק leg2 / שיחה רגילה), בלי כפילויות
  if (lead && !c.hidden) {
    const short = leadCallRec(c, by), calls = (Array.isArray(lead.data.calls) ? lead.data.calls : []) as Doc[]
    const log = (Array.isArray(lead.data.log) ? lead.data.log : []) as Doc[], aiRef = 'vc-ai-' + c.ivr
    /* דן 22/11: הסיכום של וויאסנטר (AI) נכנס ליומן הליד — פעם אחת לשיחה, גם כשה-CDR עם הסיכום מגיע אחרי ה-CDR הראשון */
    const addAi = !!(c.aiSummary || c.aiTitle || c.notes) && !log.some((x) => x.ref === aiRef)
    const patch: Doc = {}
    /* השיחה כבר בכרטיס מהמייל — אותה רשומה מתעדכנת בפרטי המרכזייה (אותו מזהה: הרשימה רק מתווספת — protectDoc), בלי שורה שנייה */
    const tw = twin ? calls.findIndex((x) => x.id === 'vc-' + twin) : -1
    if (tw >= 0 && !calls.some((x) => x.id === short.id)) patch.calls = calls.map((x, i) => (i === tw ? { ...short, id: x.id, cdr: short.id } : x))
    else if (!calls.some((x) => x.id === short.id)) { const next = [...calls, short].slice(-200); Object.assign(patch, { calls: next, lastCallAt: c.at, callsCount: next.length }) }
    if (addAi) patch.log = [...log, { at: c.at, by: 'voicenter', who: 'מרכזייה', text: aiText(c), auto: true, ref: aiRef, call: callId }]
    if (Object.keys(patch).length) await writeDoc('leads/' + lead.id, 'update', patch)
  }

  // דן 3/12: בכרטיס הלקוח — תיאור השיחה + הסיכום (AI) ביומן הלקוח, פעם אחת לשיחה; ההקלטה בטבלת השיחות של הכרטיס
  if (client && !c.hidden && (c.aiSummary || c.aiTitle || c.notes)) {
    const clog = (Array.isArray(client.data.log) ? client.data.log : []) as Doc[], ref = 'vc-ai-' + c.ivr
    if (!clog.some((x) => x.ref === ref)) await writeDoc('clients/' + client.id, 'update', { log: [{ at: c.at, by: 'voicenter', text: aiText(c), auto: true, ref, call: callId }, ...clog].slice(0, 300) })
  }

  // נכנסת שלא נענתה → משימת "לחזור ללקוח" לאחראי (אחת לשיחה — ruleKey)
  let task: string | null = null
  if (!opts.noMissedTask && lead && missedNeedsTask(c)) {
    task = 'vcm-' + safeId(c.ivr).slice(0, 120)
    if (!(await docById('tasks', task))) {
      const name = String(lead.data.name ?? c.customer)
      await writeDoc('tasks/' + task, 'set', { id: task, ruleKey: missedTaskKey(c.ivr), auto: true, leadId: lead.id, title: 'לחזור ללקוח — שיחה שלא נענתה: ' + name,
        notes: c.customer + ' · ' + c.at.slice(0, 16).replace('T', ' ') + (c.queue ? ' · תור ' + c.queue : ''), resp: (lead.data.resp as string) || by || null,
        due: c.at.slice(0, 10), priority: 'high', status: 'open', createdAt: now.toISOString(), createdBy: 'voicenter',
        ...(lead.data.division ? { division: lead.data.division } : {}) })
    }
  }
  return { ok: true, call: callId, lead: lead?.id ?? null, client: client?.id ?? null, createdLead, task, duplicate: !!same, existed: !!prev }
}
