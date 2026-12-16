/**
 * וואטסאפ כמנהל המשרד (דן 5/12: "סוף יום וואטסאפ ישאל שאלות לגבי לקוחות, דברים שנשארו פתוחים, והתשובות יישמרו בכרטיס הלקוח ·
 * גבייה — שואל אותי יום–יומיים לפני, או בתחילת שבוע, אם זה עתיד להתבצע או לשנות תאריך").
 * הכללים הטהורים: lib/rules/wa-office.ts. הג'וב: lib/jobs/wa-office.ts (כל 15 דקות, לפי השעות בהגדרות). התשובה: staffMessage → officeReply.
 *   waAsks/<id>   כל סבב שאלות: למי, הפריטים הממוספרים, מה נענה. כל שליחה דרך תיבת היוצא (הנחיה 16), מפתח כפילות = הסבב.
 */
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { sendWa } from '@/lib/crm/whatsapp'
import { noMoney, staffAll, type StaffSettings } from '@/lib/rules/wa-docs'
import { staffHasMoney } from '@/lib/crm/auth'
import {
  ackText, collDue, collText, collVerdict, dmy, eodText, isApprTask, logText, officeCfg, parseAnswers, parseTime, taskVerdict,
  type CollAsk, type OfficeCfg, type OfficeItem,
} from '@/lib/rules/wa-office'

type Doc = Record<string, unknown>
type Send = (phone: string, text: string, dedup: string) => Promise<unknown>
const MAX_ITEMS = 10, REPLY_MS = 36 * 3600e3
const live = (d: Doc) => !d.deletedAt
const ilDay = (now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(now)

async function settings(): Promise<Doc> {
  const [r] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`.catch(() => [])
  return r?.data ?? {}
}
export async function officeSettings(): Promise<OfficeCfg> { return officeCfg((await settings()).waOffice as Partial<OfficeCfg>) }
async function rows(coll: string): Promise<{ id: string; data: Doc }[]> {
  const r = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = ${coll} and deleted_at is null and coalesce(data->>'deletedAt', '') = ''`
  return r.map((x) => ({ id: x.doc_id, data: x.data }))
}
async function docById(coll: string, id: string): Promise<Doc | null> {
  const [r] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = ${coll} and doc_id = ${id} and deleted_at is null`; return r?.data && live(r.data) ? r.data : null
}
const CLOSED = new Set(['lost', 'cancelled', 'rejected', 'done', 'completed', 'closed'])

/** מה פתוח אצל איש צוות: משימות להיום ובאיחור (של לקוח / ליד), ותיקים שלו שהצעד הבא שלהם הגיע */
export async function eodItems(key: string, today: string): Promise<OfficeItem[]> {
  const [tasks, clients, leads] = await Promise.all([rows('tasks'), rows('clients'), rows('leads')])
  const cl = new Map(clients.map((c) => [c.id, c.data])), ld = new Map(leads.map((l) => [l.id, l.data]))
  const nm = (t: Doc) => String((t.clientId && cl.get(String(t.clientId))?.name) || (t.leadId && ld.get(String(t.leadId))?.name) || '')
  const T = tasks.filter(({ data: t }) => t.status !== 'done' && t.resp === key && t.due && String(t.due) <= today && (t.clientId || t.leadId) && nm(t))
    .sort((a, b) => String(a.data.due).localeCompare(String(b.data.due)))
  const out: OfficeItem[] = T.map(({ id, data: t }) => ({ n: 0, kind: 'task' as const, taskId: id, pk: (t.procKey as string) || null, clientId: (t.clientId as string) || null, leadId: (t.leadId as string) || null, name: nm(t),
    what: String(t.title ?? '').replace(/\s+—\s+[^—]+$/, '').slice(0, 90), date: String(t.due) }))
  const seen = new Set(out.map((x) => x.clientId).filter(Boolean))
  for (const { id, data: c } of clients) {
    const na = c.nextAction as { text?: string; date?: string } | null
    if (!na?.date || na.date > today || !na.text || CLOSED.has(String(c.status ?? '')) || seen.has(id)) continue
    if ((c.ownerId || 'dan') !== key) continue
    out.push({ n: 0, kind: 'next', clientId: id, name: String(c.name ?? ''), what: String(na.text).slice(0, 90), date: na.date })
  }
  return out.slice(0, MAX_ITEMS).map((x, i) => ({ ...x, n: i + 1 }))
}

/** הגבייה הצפויה: לקוחות עם צפי תשלום ויתרה פתוחה (שכ״ט פחות מה שנכנס בתיק הנוכחי), בלי "לא לבנות על זה" */
export async function collRows(vatRate: number): Promise<{ clientId: string; name: string; date: string; amount: number; open: number; ask: CollAsk | null }[]> {
  const [clients, inc] = await Promise.all([rows('clients'), sql<{ cid: string; cno: string; s: string }[]>`select data->>'clientId' as cid, coalesce(data->>'caseNo', '1') as cno,
      sum(coalesce((data->>'net')::numeric, 0))::text as s from crm_docs where coll = 'transactions' and deleted_at is null and coalesce(data->>'deletedAt', '') = '' and data->>'nature' = 'income'
      and coalesce(data->>'clientId', '') <> '' group by 1, 2`])
  const got = new Map(inc.map((r) => [r.cid + '|' + r.cno, Number(r.s) || 0]))
  return clients.filter(({ data: c }) => c.expectedPayDate && !CLOSED.has(String(c.status ?? '')) && c.payConf !== 'low').map(({ id, data: c }) => {
    const open = Math.max(0, (Number(c.fee) || 0) - (got.get(id + '|' + String(c.caseNo ?? 1)) ?? 0) - (Number(c.paidBefore) || 0))
    const amount = Number(c.expectedPayAmount) > 0 ? Number(c.expectedPayAmount) : Math.round(open * (c.vatExempt ? 1 : 1 + vatRate) * 100) / 100
    return { clientId: id, name: String(c.name ?? ''), date: String(c.expectedPayDate), amount, open, ask: (c.collAsk as CollAsk) ?? null }
  }).filter((r) => r.open > 0)
}

async function sendAsk(id: string, staff: { key: string; label: string; phone: string }, kind: 'eod' | 'coll', items: OfficeItem[], text: string, today: string, now: Date): Promise<{ sent: boolean; error?: string }> {
  if (await docById('waAsks', id)) return { sent: false, error: 'כבר נשלח' }
  const r = await sendWa({ phone: staff.phone, text, by: 'wa-office', dedup: 'wa-office:' + id }, now)
  if (!r.ok && !r.dup && r.status !== 'queued') return { sent: false, error: r.error || 'לא נשלח' }
  await writeDoc('waAsks/' + id, 'set', { id, kind, staff: staff.key, who: staff.label, phone: staff.phone, day: today, items, answers: {}, sentAt: now.toISOString(), createdAt: now.toISOString(), createdBy: 'wa-office' })
  return { sent: true }
}

/** סוף יום: לכל איש צוות עם טלפון ודברים פתוחים. force = מהמסך ("שלח עכשיו") — מזהה נפרד מזה של הג'וב */
export async function sendEod(now: Date, opts: { force?: boolean; only?: string } = {}): Promise<{ sent: string[]; skipped: Record<string, string> }> {
  const s = await settings(), cfg = officeCfg(s.waOffice as Partial<OfficeCfg>), today = ilDay(now), sent: string[] = [], skipped: Record<string, string> = {}
  for (const st of staffAll(s as StaffSettings)) {
    if (opts.only && st.key !== opts.only) continue
    if (cfg.people && !cfg.people.includes(st.key)) { skipped[st.key] = 'לא ברשימה'; continue }
    const items = await eodItems(st.key, today); if (!items.length) { skipped[st.key] = 'אין פתוחים'; continue }
    const id = 'eod-' + today + '-' + st.key + (opts.force ? '-m' + now.getTime() : '')
    const txt = eodText(st.label, items), r = await sendAsk(id, st, 'eod', items, staffHasMoney(s as never, st.key) ? txt : noMoney(txt), today, now) /* בלי סכומים למי שאין לו גישה לכספים (דן 13/12) */
    if (r.sent) sent.push(st.key); else skipped[st.key] = r.error || ''
  }
  return { sent, skipped }
}

/** גבייה: לדן — בתחילת השבוע כל השבוע, ובשאר הימים מחר ומחרתיים (מה שעוד לא נענה) */
export async function sendColl(kind: 'week' | 'soon', now: Date, opts: { force?: boolean } = {}): Promise<{ sent: boolean; count: number; error?: string }> {
  const s = await settings(), today = ilDay(now), dan = staffAll(s as StaffSettings).find((x) => x.key === 'dan')
  if (!dan) return { sent: false, count: 0, error: 'אין טלפון לדן (הגדרות ← הטלפון שלי)' }
  const due = collDue(await collRows(Number(s.vatRate) || 0.18), kind, today); if (!due.length) return { sent: false, count: 0, error: 'אין גבייה צפויה' }
  const items: OfficeItem[] = due.slice(0, 15).map((r, i) => ({ n: i + 1, kind: 'coll', clientId: r.clientId, name: r.name, what: 'גבייה', date: r.date, amount: r.amount }))
  const id = 'coll-' + kind + '-' + today + (opts.force ? '-m' + now.getTime() : '')
  const r = await sendAsk(id, dan, 'coll', items, collText(kind, items), today, now)
  if (r.sent) for (const it of items) { const c = await docById('clients', it.clientId!); if (!c) continue
    const prev = (c.collAsk as CollAsk | undefined)?.date === it.date ? c.collAsk as CollAsk : { date: it.date! }
    await writeDoc('clients/' + it.clientId, 'update', { collAsk: { ...prev, [kind]: true, at: now.toISOString() } }) }
  return { sent: r.sent, count: items.length, ...(r.error ? { error: r.error } : {}) }
}

/**
 * דן 5/12: "צריך עדכון מניסים עבור השמאות — האם היא מתבצעת. ניסים מתקן … שמאות תהיה במועד XYZ".
 * תאריך בתשובה למשימת שמאות = מועד הביקור: נרשם בתיק (proc.appr.date / time), תיאום ושליחה נסגרים, ומשימת "ביקור שמאי" בתאריך הזה
 * (אותם כללים כמו בכרטיס — apprBook ב-crm/harel-crm.html).
 */
async function apprBookServer(clientId: string, date: string, time: string | null, by: string, now: Date): Promise<string> {
  const c = await docById('clients', clientId); if (!c) return ''
  const at = now.toISOString(), proc = { ...((c.proc as Doc) ?? {}) }, appr: Doc = { ...((proc.appr as Doc) ?? {}), date, ...(time ? { time } : {}) }
  await writeDoc('clients/' + clientId, 'update', { proc: { ...proc, appr }, updatedAt: at })
  const open = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'tasks' and deleted_at is null and coalesce(data->>'status', '') <> 'done'
    and data->>'procKey' = any(${[clientId + ':apprPre', clientId + ':apprGo', clientId + ':apprVisit']}::text[])`
  for (const t of open.filter((x) => x.data.procKey !== clientId + ':apprVisit')) await writeDoc('tasks/' + t.doc_id, 'update', { status: 'done', doneAt: at, doneBy: by, doneNote: 'נקבע מועד לשמאי (וואטסאפ)', repeatDays: null })
  const st = await settings(), owners = ((st.procOwners as Record<string, Record<string, string>>) ?? {}).mortgage ?? {}, who = owners.appraisal || 'nissim'
  const title = 'ביקור שמאי' + (appr.appraiser ? ' (' + String(appr.appraiser) + (appr.phone ? ' ' + String(appr.phone) : '') + ')' : '') + ' — ' + String(c.name ?? '')
  const visit = open.find((x) => x.data.procKey === clientId + ':apprVisit')
  if (visit) await writeDoc('tasks/' + visit.doc_id, 'update', { due: date, time: time || visit.data.time || null, title, updatedAt: at })
  else { const id = 'apv-' + clientId.replace(/[^\w.\-]/g, '_').slice(0, 100); await writeDoc('tasks/' + id, 'set', { id, title, resp: who, due: date, time, priority: 'high', status: 'open', clientId,
    notes: 'אחרי הביקור: למלא "שווי שהתקבל" ולוודא שהדוח הגיע לקרן', procKey: clientId + ':apprVisit', createdAt: at, createdBy: 'wa-office', division: (c.division as string) || 'finance' }) }
  return 'ביקור שמאי נקבע ל-' + dmy(date) + (time ? ' ' + time : '')
}

/**
 * התשובה של איש הצוות לסבב האחרון שנשלח אליו (36 שעות). null = זו לא תשובה לסבב — ההודעה ממשיכה לטיפול הרגיל.
 * notBefore — שאלה אחרת שנשאלה אחרי הסבב (למשל "לאיזה לקוח לשייך את המסמך") גוברת.
 */
export async function officeReply(staff: { key: string; label: string }, phone: string, msgDocId: string, text: string, now: Date, send: Send, notBefore = ''): Promise<{ action: string; clientIds: string[] } | null> {
  const since = new Date(now.getTime() - REPLY_MS).toISOString()
  const [a] = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'waAsks' and deleted_at is null and data->>'phone' = ${phone}
    and data->>'sentAt' > ${since} order by data->>'sentAt' desc limit 1`
  if (!a || String(a.data.sentAt) < notBefore) return null
  const ask = a.data, items = (ask.items as OfficeItem[]) ?? [], ans = parseAnswers(text, items.length); if (!ans) return null
  /* בלי מספר — רק כל עוד הסבב לא נענה (הודעה רגילה אחר כך לא נרשמת כתשובה) */
  if (!/^\s*\d/.test(text) && Object.keys((ask.answers as Doc) ?? {}).length) return null
  const today = ilDay(now), at = now.toISOString(), who = staff.label, lines: { n: number; name: string; note: string }[] = [], ids: string[] = []
  for (const x of ans) {
    const it = items.find((i) => i.n === x.n); if (!it) continue
    let note = ''
    if (it.kind === 'coll' && it.clientId) {
      const v = collVerdict(x.text, today), c = await docById('clients', it.clientId); if (!c) continue
      const patch: Doc = { updatedAt: at }
      if (v.act === 'confirm') { patch.payConf = 'sure'; patch.collAsk = { date: it.date, answered: true, at }; note = 'מאושר — ' + dmy(it.date) }
      else if (v.act === 'move') { patch.expectedPayDate = v.date; patch.collAsk = { date: v.date, answered: true, at }; note = 'הצפי עודכן ל-' + dmy(v.date) }
      else if (v.act === 'no') { patch.payConf = 'low'; patch.collAsk = { date: it.date, answered: true, at }; note = 'לא לבנות על זה — יצא מהתזרים' }
      else { patch.collAsk = { date: it.date, answered: true, at }; note = 'נרשם' }
      patch.log = [{ at, by: staff.key, who, text: logText(who, today, it, x.text, note), auto: true, ref: 'wa-office:' + a.doc_id + ':' + it.n }, ...((c.log as Doc[]) ?? [])].slice(0, 300)
      await writeDoc('clients/' + it.clientId, 'update', patch); ids.push(it.clientId)
    } else {
      const v = taskVerdict(x.text, today)
      if (it.kind === 'task' && it.taskId && isApprTask(it.pk) && v.act === 'move' && it.clientId) note = await apprBookServer(it.clientId, v.date, parseTime(x.text), staff.key, now)
      else if (it.kind === 'task' && it.taskId) {
        const t = await docById('tasks', it.taskId)
        if (t && v.act === 'done') { await writeDoc('tasks/' + it.taskId, 'update', { status: 'done', doneAt: at, doneBy: staff.key, updatedAt: at }); note = 'המשימה נסגרה' }
        else if (t && v.act === 'move') { await writeDoc('tasks/' + it.taskId, 'update', { due: v.date, updatedAt: at }); note = 'המשימה הועברה ל-' + dmy(v.date) }
      }
      if (it.kind === 'next' && it.clientId) {
        const c = await docById('clients', it.clientId), na = (c?.nextAction as Doc) ?? null
        if (c && na && v.act === 'move') { await writeDoc('clients/' + it.clientId, 'update', { nextAction: { ...na, date: v.date } }); note = 'הצעד הבא הועבר ל-' + dmy(v.date) }
        else if (c && na && v.act === 'done') { await writeDoc('clients/' + it.clientId, 'update', { nextAction: null }); note = 'הצעד הבא בוצע' }
      }
      const entry = { at, by: staff.key, who, text: logText(who, today, it, x.text, note), auto: true, ref: 'wa-office:' + a.doc_id + ':' + it.n }
      if (it.clientId) { const c = await docById('clients', it.clientId); if (c) { await writeDoc('clients/' + it.clientId, 'update', { log: [entry, ...((c.log as Doc[]) ?? [])].slice(0, 300), waUpdate: { at, by: staff.key, who, text: x.text.slice(0, 300) }, updatedAt: at }); ids.push(it.clientId) } }
      else if (it.leadId) { const l = await docById('leads', it.leadId); if (l) { await writeDoc('leads/' + it.leadId, 'update', { log: [...((l.log as Doc[]) ?? []), entry], updatedAt: at }); ids.push(it.leadId) } }
    }
    lines.push({ n: it.n, name: it.name, note })
  }
  if (!lines.length) return null
  await writeDoc('waAsks/' + a.doc_id, 'update', { answers: { ...((ask.answers as Doc) ?? {}), ...Object.fromEntries(ans.map((x) => [String(x.n), { text: x.text, at }])) }, lastReplyAt: at })
  await send(phone, ackText(lines), 'wa-office-ack:' + msgDocId)
  return { action: 'answered', clientIds: ids }
}
