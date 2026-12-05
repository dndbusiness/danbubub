/**
 * מיילים → כרטיס הלקוח (דן 5/12) — השרת. הכללים: lib/rules/mail-clients.ts. הג'וב: mail_clients (כל 15 דקות).
 *   לכל חשבון גוגל מחובר עם Gmail (התיבה של דן, וגם של הר-אל פיננס כשמחוברת): ההודעות של היומיים האחרונים (נכנסות ויוצאות) →
 *   לקוח / ליד לפי הכתובת, או לפי השם המלא בנושא (עדכון מגוף / עו״ד) → בכרטיס: clients.mails + שורה ביומן, פעם אחת להודעה.
 *   Claude (haiku) מסכם כל הודעה: מה כתוב, מה זה אומר על התיק, מה לעשות — הצעה בלבד (הנחיה 17).
 *   קבצים מצורפים (PDF / תמונה) נשמרים בתיקיית הלקוח בדרייב ← "מהמייל" — והסקירה האוטומטית (doc_review) קוראת אותם.
 * לא עונים ולא מוחקים — רק קוראים.
 */
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { gmailTool } from '@/lib/crm/google-tools'
import { ensureChildFolder, uploadFile } from '@/lib/google/drive'
import { getAttachment, listMessages } from '@/lib/google/gmail'
import { googleAccessTokenFor, googleIntegrations, hasScope } from '@/lib/google/store'
import { llmAvailable, markKeyRejected } from '@/lib/intake/llm'
import { costIls, reserve, settle } from '@/lib/ai/budget'
import { addMail, buildIndex, mailAddr, mailLogText, matchMail, partyOf, type MailRec } from '@/lib/rules/mail-clients'

type Doc = Record<string, unknown>
const QUERY = 'newer_than:2d -in:chats -category:promotions -category:social', FILES = /^(application\/pdf|image\/(jpeg|png|webp))$/, MAX_FILE = 15e6
const FREE = /^(gmail|walla|hotmail|yahoo|outlook|icloud|live|me|012|zahav|netvision|bezeqint)\./
const isFolderId = (v: unknown) => typeof v === 'string' && /^[\w-]{20,}$/.test(v)

const Sum = z.object({ summary: z.string().describe('משפט-שניים: מה כתוב במייל'), update: z.string().describe('מה זה אומר על מצב התיק (למשל: הבנק אישר עקרונית / חסר תלוש / השמאי קבע מועד). ריק אם אין'),
  actions: z.array(z.string()).describe('עד 3 דברים לעשות בעקבות המייל, קצר. ריק אם אין') })
async function summarize(r: { subject: string; from: string; body: string; dir: string; client: string }, client?: Anthropic): Promise<z.infer<typeof Sum> | null> {
  if (!client && !llmAvailable()) return null
  const rs = await reserve('mail_summary'); if (!rs.ok) return null
  let cost = 0
  try {
    const res = await (client ?? new Anthropic()).beta.messages.parse({ model: 'claude-haiku-5-5', max_tokens: 500, output_config: { format: zodOutputFormat(Sum) },
      system: 'אתה מנהל תיקים בחברת ייעוץ משכנתאות והלוואות בישראל. מסכם מייל לכרטיס הלקוח, בעברית, רק לפי מה שכתוב. בלי מספרי ת״ז וחשבון.',
      messages: [{ role: 'user', content: 'הלקוח: ' + r.client + '\n' + (r.dir === 'out' ? 'מייל שנשלח מאיתנו' : 'מייל שהתקבל מ' + r.from) + '\nנושא: ' + r.subject + '\n\n' + r.body.slice(0, 6000) }] })
    cost = costIls(res.model, [res.usage]); return res.parsed_output ?? null
  } catch (e) { if ((e as { status?: number }).status === 401) markKeyRejected(); return null } finally { await settle(rs.r, cost).catch(() => {}) }
}

async function rows(coll: string): Promise<{ id: string; data: Doc }[]> {
  return (await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = ${coll} and deleted_at is null and coalesce(data->>'deletedAt', '') = ''`).map((r) => ({ id: r.doc_id, data: r.data }))
}
/** דומיינים של גופי מימון (מכתובות בכרטיסי הגופים ובאנשי הקשר) — בלי תיבות פרטיות כמו gmail */
function lenderDomains(lenders: Doc[], contacts: Doc[]): string[] {
  const out = new Set<string>()
  for (const x of [...lenders, ...contacts.filter((c) => c.lender || c.org || c.kind === 'lender')]) for (const v of Object.values(x)) for (const m of String(typeof v === 'string' ? v : '').matchAll(/[\w.+-]+@([\w-]+(?:\.[\w-]+)+)/g)) { const d = m[1]!.toLowerCase(); if (!FREE.test(d)) out.add(d) }
  return [...out]
}

export interface MailRunResult { accounts: number; scanned: number; matched: number; added: number; summarized: number; files: number; skipped?: string }
export async function mailClientsRun(now: Date, opts: { client?: Anthropic; fetchImpl?: typeof fetch; maxSummaries?: number; tokens?: { account: string; token: string }[] } = {}): Promise<MailRunResult> {
  const out: MailRunResult = { accounts: 0, scanned: 0, matched: 0, added: 0, summarized: 0, files: 0 }, fx = opts.fetchImpl ?? fetch
  let accts = opts.tokens ?? []
  if (!opts.tokens) for (const g of await googleIntegrations()) if (hasScope(g, 'https://www.googleapis.com/auth/gmail.readonly')) { try { accts.push({ account: String(g.connected_email ?? g.account_label), token: await googleAccessTokenFor(g) }) } catch { /* חשבון שנפל — "גוגל מנותק" מתריע בנפרד */ } }
  if (!accts.length) return { ...out, skipped: 'Gmail לא מחובר' }
  const [clients, leads, lenders, contacts] = await Promise.all([rows('clients'), rows('leads'), rows('lenders'), rows('contacts')])
  const ix = buildIndex(clients.map((c) => ({ ...c.data, id: c.id })) as never, leads.map((l) => ({ ...l.data, id: l.id })) as never), doms = lenderDomains(lenders.map((x) => x.data), contacts.map((x) => x.data))
  const docs = new Map<string, Doc>([...clients.map((c) => ['clients/' + c.id, c.data] as const), ...leads.map((l) => ['leads/' + l.id, l.data] as const)])
  const own = accts.map((a) => a.account), seen = new Set<string>()
  for (const d of docs.values()) for (const m of (Array.isArray(d.mails) ? d.mails as MailRec[] : [])) seen.add(m.id)
  let sums = opts.maxSummaries ?? 15
  for (const a of accts) {
    out.accounts++
    const ids = await listMessages(a.token, QUERY, fx, 100).catch(() => [] as string[])
    for (const id of ids) {
      if (seen.has(id)) continue
      out.scanned++
      let m: { id: string; threadId: string; subject: string; sender: string; toRecipients: string[]; ccRecipients: string[]; date: string; snippet: string; viewUrl: string; plaintextBody: string; attachments: { filename: string; mimeType: string; size: number; attachmentId: string | null }[] }
      try { m = await gmailTool('get_message', { messageId: id }, a.token, a.account, fx) as typeof m } catch { continue }
      const hit = matchMail({ from: m.sender, to: m.toRecipients, cc: m.ccRecipients, subject: m.subject, body: m.plaintextBody }, own, ix); if (!hit) continue
      seen.add(id); out.matched++
      const path = (hit.kind === 'client' ? 'clients/' : 'leads/') + hit.id, d = docs.get(path); if (!d) continue
      const rec: MailRec = { id, threadId: m.threadId, at: m.date || now.toISOString(), dir: hit.dir, from: mailAddr(m.sender), to: m.toRecipients.map(mailAddr).join(', '), subject: m.subject.slice(0, 200), snippet: m.snippet.slice(0, 300),
        via: hit.via, party: hit.dir === 'out' ? 'us' : partyOf(m.sender, hit.via === 'email', doms), account: a.account, url: m.viewUrl }
      /* קבצים מצורפים → תיקיית הלקוח ← "מהמייל" (רק לקוח עם תיקייה) */
      const folder = hit.kind === 'client' ? (isFolderId(d.driveFolder) ? String(d.driveFolder) : ((Array.isArray(d.driveLinks) ? d.driveLinks as Doc[] : []).map((l) => l?.id).find(isFolderId) as string | undefined)) : undefined
      const atts = m.attachments.filter((x) => x.attachmentId && FILES.test(x.mimeType) && x.size <= MAX_FILE && x.filename)
      if (folder && atts.length && hit.dir === 'in') {
        try { const sub = await ensureChildFolder(a.token, folder, 'מהמייל', fx); rec.files = []
          for (const x of atts) { const buf = await getAttachment(a.token, id, x.attachmentId!, fx); await uploadFile(a.token, sub, x.filename, x.mimeType, buf, fx); rec.files.push(x.filename); out.files++ } } catch { /* הקובץ נשאר במייל — הקישור בכרטיס */ }
      }
      if (sums > 0) { const s = await summarize({ subject: m.subject, from: rec.from, body: m.plaintextBody || m.snippet, dir: hit.dir, client: hit.name }, opts.client); if (s) { sums--; out.summarized++; rec.summary = s.summary.slice(0, 400); rec.update = s.update.slice(0, 300); rec.actions = s.actions.slice(0, 3).map((x) => x.slice(0, 120)) } }
      const at = now.toISOString(), entry = { at: rec.at, by: 'mail', who: 'מייל', text: mailLogText(rec), auto: true, ref: 'mail:' + id }
      const log = Array.isArray(d.log) ? d.log as Doc[] : [], mails = addMail(d.mails as MailRec[], rec)
      const patch: Doc = { mails, updatedAt: at, ...(rec.dir === 'in' ? { lastMailInAt: rec.at } : {}), log: hit.kind === 'client' ? [entry, ...log].slice(0, 300) : [...log, entry] }
      if (!log.some((x) => x.ref === 'mail:' + id)) { await writeDoc(path, 'update', patch); docs.set(path, { ...d, ...patch }); out.added++ }
    }
  }
  return out
}
