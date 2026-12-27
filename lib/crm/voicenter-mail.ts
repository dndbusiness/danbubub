/**
 * קליטה זמנית של שיחות וויאסנטר מהמייל (דן 27/12) — מה שקורה מול המסד. הכללים הטהורים: lib/rules/voicenter-mail.ts.
 *   · מתג: settings.vcMail.on (כבוי כברירת מחדל). עד שדן מאשר (settings.vcMail.approvedAt) — רק תצוגה מקדימה, בלי כתיבה.
 *   · כל שיחה → אותו עיבוד כמו CDR (handleCdr), אבל מספר לא מוכר לא פותח ליד (החלטה של דן), ומשימת החזרה — אחת למספר, כאן.
 *   · בלי כפילויות: אותה שיחה במייל הבא = אותו מזהה; שיחה שכבר רשומה מ-CDR / Calls.csv / בכרטיס (אותו מספר, כיוון, עד 90 שנ׳) — לא נרשמת שוב.
 *   · נוספות רק רשומות שיחה ומשימות חזרה. לא נוגע בכספים, בלקוחות, בפרטי הלידים או בנתון קיים.
 *   vcMail/state (SERVER_ONLY): preview — התצוגה המקדימה האחרונה; done — מיילים שנקלטו; last — הריצה האחרונה.
 */
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { crmSettings } from '@/lib/crm/auth'
import { phoneVariants } from '@/lib/crm/inbound'
import { clientByPhone, docById, handleCdr, leadByPhone } from '@/lib/crm/voicenter'
import { getAttachment, getMessage, listMessages } from '@/lib/google/gmail'
import { israelWallEpochToIso } from '@/lib/rules/voicenter-cdr'
import { repByName } from '@/lib/rules/voicenter-export'
import { decodeCsv, isVcMailReport, mailMissedKey, mailMissedTaskId, mailToCdr, missedNeedsCallback, parseVcMail, sameCall, VC_MAIL_QUERY, type KnownCall } from '@/lib/rules/voicenter-mail'

type Doc = Record<string, unknown>
type Known = KnownCall & { id?: string }
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()
const ilDay = (sec: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(sec * 1000)

export interface VcMailResult {
  ok: boolean; error?: string; dry: boolean; rows: number; bad: number; internal: number; noNumber: number
  again: number; matched: number; added: number; lead: number; client: number; unknown: number; errors: number
  tasks: number; calledBack: number; taskOpen: number; reps: Record<string, number>; unknownReps: string[]
}

/** השיחות שכבר ידועות למספר: רשומות שיחה (CDR / Calls.csv / מייל קודם) + הרשומות בכרטיס הליד */
async function knownCalls(phone: string, lead: Doc | null): Promise<Known[]> {
  const v = phoneVariants(phone); if (!v.length) return []
  const rows = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'calls' and deleted_at is null
    and regexp_replace(coalesce(data->>'customer', ''), '\\D', '', 'g') = any(${v}::text[]) limit 2000`
  const out: Known[] = rows.map((r) => ({ id: r.doc_id, t: Date.parse(String(r.data.at ?? '')) / 1000, dir: String(r.data.dir ?? ''), answered: !!r.data.answered, by: (r.data.by as string) ?? null, src: String(r.data.source ?? 'cdr') }))
  for (const x of ((lead?.calls as Doc[] | undefined) ?? [])) {
    const id = String(x.id ?? '')
    if (id.startsWith('vc-') && out.some((k) => 'vc-' + k.id === id)) continue /* אותה שיחה כבר ברשומות */
    out.push({ id, t: Date.parse(String(x.at ?? '')) / 1000, dir: String(x.dir ?? 'out'), answered: x.kind !== 'none', by: (x.by as string) ?? null, src: id.startsWith('vc-vml-') ? 'mail' : 'card' })
  }
  return out.filter((k) => Number.isFinite(k.t))
}

/** הקובץ → שיחות בכרטיסים + משימות חזרה. dry = רק סופר (תצוגה מקדימה), בלי שום כתיבה */
export async function vcMailIngest(text: string, o: { dry: boolean; now?: Date; ref?: string }): Promise<VcMailResult> {
  const now = o.now ?? new Date()
  const out: VcMailResult = { ok: true, dry: o.dry, rows: 0, bad: 0, internal: 0, noNumber: 0, again: 0, matched: 0, added: 0, lead: 0, client: 0, unknown: 0, errors: 0, tasks: 0, calledBack: 0, taskOpen: 0, reps: {}, unknownReps: [] }
  const P = parseVcMail(text)
  if (P.error) return { ...out, ok: false, error: P.error }
  if (P.calls.length > 5000) return { ...out, ok: false, error: 'יותר מ-5,000 שיחות בקובץ' }
  out.rows = P.calls.length
  const st = (await crmSettings()) as Doc, users = ((st.users as Doc[] | undefined) ?? []).filter((u) => !u.deletedAt)
  const cand = [{ key: 'dan', names: ['דן', 'dan'] }, ...users.map((u) => ({ key: String(u.resp || norm(u.username)), names: [String(u.label ?? ''), String(u.username ?? '')] }))]
  const repCache = new Map<string, string | null>()
  const ctx = new Map<string, { lead: { id: string; data: Doc } | null; client: { id: string; data: Doc } | null; known: Known[]; file: Known[] }>()
  for (const c of P.calls) {
    if (c.bad) { out.bad++; continue }
    if (c.dir === 'internal') { out.internal++; continue }
    if (!c.customer || c.customer.length < 9) { out.noNumber++; continue }
    if (!repCache.has(c.rep)) repCache.set(c.rep, c.rep ? repByName(c.rep, cand) : null)
    const by = repCache.get(c.rep) ?? null
    if (by) out.reps[by] = (out.reps[by] ?? 0) + 1
    else if (c.rep && !out.unknownReps.includes(c.rep)) out.unknownReps.push(c.rep)
    let x = ctx.get(c.customer)
    if (!x) {
      const lead = await leadByPhone(c.customer)
      let client = lead?.data.clientId ? await docById('clients', String(lead.data.clientId)).then((d) => (d ? { id: String(lead.data.clientId), data: d } : null)) : null
      if (!client) client = await clientByPhone(c.customer)
      x = { lead, client, known: await knownCalls(c.customer, lead?.data ?? null), file: [] }
      ctx.set(c.customer, x)
    }
    const k: Known = { id: c.id, t: Date.parse(israelWallEpochToIso(c.t)) / 1000, dir: c.dir, answered: c.answered, by, src: 'mail' }
    x.file.push(k)
    if (x.known.some((q) => q.id === c.id)) { out.again++; continue }
    if (x.known.some((q) => q.src !== 'mail' && sameCall({ t: k.t, dir: c.dir, by }, q))) { out.matched++; continue }
    out.added++
    if (x.lead) out.lead++; else if (x.client) out.client++; else out.unknown++
    if (!o.dry) {
      const r = await handleCdr(mailToCdr(c), now, { by, extra: { source: 'mail', ...(o.ref ? { mailRef: o.ref } : {}) }, noNewLead: true, noMissedTask: true })
      if (!r.ok) out.errors++
    }
    x.known.push(k)
  }
  /* נכנסת שלא נענתה → "לחזור ללקוח" אחת למספר (לא אם כבר חזרו אליו אחריה) */
  for (const [phone, x] of ctx) {
    if (!x.file.some((k) => k.dir === 'in' && !k.answered)) continue
    const all = [...x.known, ...x.file.filter((f) => !x.known.some((q) => q.id === f.id))]
    const m = missedNeedsCallback(all)
    if (m.lastMissed == null) continue
    if (!m.need) { out.calledBack++; continue }
    const day = ilDay(m.lastMissed), id = mailMissedTaskId(phone, day)
    if (await docById('tasks', id)) { out.taskOpen++; continue }
    const [open] = await sql<{ n: number }[]>`select count(*)::int as n from crm_docs where coll = 'tasks' and deleted_at is null and coalesce(data->>'deletedAt', '') = ''
      and coalesce(data->>'status', 'open') not in ('done', 'canceled', 'cancelled')
      and (data->>'ruleKey' like ${mailMissedKey(phone) + ':%'} or (${x.lead?.id ?? ''} <> '' and data->>'leadId' = ${x.lead?.id ?? ''} and data->>'ruleKey' like 'vc-missed:%'))`
    if (open && open.n > 0) { out.taskOpen++; continue }
    out.tasks++
    if (o.dry) continue
    const name = String(x.lead?.data.name ?? x.client?.data.name ?? '')
    const at = new Date(m.lastMissed * 1000).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', hour12: false }).slice(0, 17)
    await writeDoc('tasks/' + id, 'set', {
      id, ruleKey: mailMissedKey(phone) + ':' + day, auto: true, title: 'לחזור ללקוח — שיחה שלא נענתה: ' + (name || 'מספר לא מוכר ' + phone),
      notes: phone + ' · ' + at + ' · מהדוח של וויאסנטר במייל', resp: (x.lead?.data.resp as string) || (x.client?.data.resp as string) || null,
      due: day, priority: 'high', status: 'open', createdAt: now.toISOString(), createdBy: 'voicenter',
      ...(x.lead ? { leadId: x.lead.id } : {}), ...(x.client ? { clientId: x.client.id } : {}),
      ...((x.lead?.data.division ?? x.client?.data.division) ? { division: x.lead?.data.division ?? x.client?.data.division } : {}),
    })
  }
  return out
}

/** הגדרות המתג: כבוי כברירת מחדל; approvedAt — דן ראה תצוגה מקדימה ואישר כתיבה */
export async function vcMailSettings(): Promise<{ on: boolean; approved: boolean }> {
  const v = (((await crmSettings()) as Doc).vcMail ?? {}) as Doc
  return { on: v.on === true, approved: v.on === true && !!v.approvedAt }
}
export async function vcMailState(): Promise<Doc> { return (await docById('vcMail', 'state')) ?? {} }
export async function saveVcMailState(patch: Doc): Promise<void> {
  const cur = await vcMailState()
  await writeDoc('vcMail/state', 'set', { ...cur, ...patch, updatedAt: new Date().toISOString() })
}

/**
 * חלק מ-gmail_scan (לא ג'וב חדש): המיילים של הדוח מהיומיים האחרונים.
 * לפני אישור — תצוגה מקדימה של הקובץ האחרון בלבד; אחרי אישור — כל מייל שעוד לא נקלט, מהישן לחדש.
 */
export async function vcMailScan(token: string, o: { approved: boolean; now?: Date }, fetchImpl: typeof fetch = fetch): Promise<Doc> {
  const ids = await listMessages(token, VC_MAIL_QUERY, fetchImpl, 20)
  const state = await vcMailState(), done = new Set(((state.done as Doc[] | undefined) ?? []).map((d) => String(d.id)))
  const todo = (o.approved ? [...ids].reverse() : ids.slice(0, 1)).filter((id) => !done.has(id))
  const doneAdd: Doc[] = []
  let last: Doc | null = null
  for (const id of todo) {
    const m = await getMessage(token, id, fetchImpl)
    if (!isVcMailReport(m.subject)) continue
    for (const a of m.attachments) {
      if (!/\.(csv|txt)$/i.test(a.fileName) && !/csv|text\/plain/i.test(a.mimeType)) continue
      if (a.size > 5_000_000) continue
      const d = decodeCsv(await getAttachment(token, id, a.attachmentId, fetchImpl))
      const r = await vcMailIngest(d.text, { dry: !o.approved, now: o.now, ref: id })
      last = { ...r, messageId: id, file: a.fileName, from: m.from, enc: d.enc, mailAt: m.date, at: (o.now ?? new Date()).toISOString(), source: 'gmail' }
    }
    if (o.approved) doneAdd.push({ id, at: (o.now ?? new Date()).toISOString(), ...(last ? { added: last.added, tasks: last.tasks } : {}) })
  }
  if (!o.approved) { if (last) await saveVcMailState({ preview: last }); return { messages: ids.length, preview: !!last } }
  if (doneAdd.length || last) await saveVcMailState({ done: [...((state.done as Doc[] | undefined) ?? []), ...doneAdd].slice(-60), ...(last ? { last } : {}) })
  return { messages: ids.length, ingested: doneAdd.length, ...(last ? { added: last.added, tasks: last.tasks } : {}) }
}
