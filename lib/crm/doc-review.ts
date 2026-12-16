/**
 * סקירת מסמכים אוטומטית (דן 5/12) — השרת. הכללים: lib/rules/doc-review.ts. הג'וב: doc_review (כל 15 דקות).
 *   1. לכל לקוח פעיל עם תיקייה בדרייב: הקבצים בתיקייה (ובתתי-התיקיות שלה) שעוד לא נקראו / שהשתנו — עד maxFiles בריצה.
 *   2. כל קובץ נקרא על ידי Claude (PDF / תמונה כמו שהם) → פריט ב-intakes/<id>.docReview.items — אותו פורמט כמו "סקור את כל המסמכים" בדף.
 *   3. כשכל הקבצים נקראו ויש חדשים מאז הניתוח האחרון — ניתוח תיק אחד על בסיס כל הסיכומים, ומסמך מסכם (Google Doc) בתיקיית הלקוח שמתעדכן.
 *   4. דוח אשראי שנמצא בתיקייה — intakes/<id>.repAuto: כרטיס הלקוח מושך אותו לסריקת דוח האשראי לבד (בלי להעלות שוב).
 * Claude = הצעה בלבד (הנחיה 17). תקרה יומית: reserve('doc_review' / 'intake_analysis').
 */
import { clientFolders, saveFolderOf } from '@/lib/rules/client-folder'
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { googleAccessToken } from '@/lib/google/store'
import { llmAvailable, markKeyRejected } from '@/lib/intake/llm'
import { costIls, reserve, settle } from '@/lib/ai/budget'
import { isCreditReport, itemFrom, mergeItems, needsAnalysis, revOf, summaryHtml, toReview, type DocReview, type DriveFile, type ReviewItem } from '@/lib/rules/doc-review'

type Doc = Record<string, unknown>
const FOLDER = 'application/vnd.google-apps.folder', GDOC = 'application/vnd.google-apps.document'
const SCAN_EVERY_MS = 2 * 3600e3, CLOSED = new Set(['lost', 'cancelled', 'rejected', 'done', 'completed', 'closed', 'won'])
const isFolderId = (v: unknown) => typeof v === 'string' && /^[\w-]{20,}$/.test(v)

async function gapi(token: string, url: string, init: RequestInit = {}, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const r = await fetchImpl(url, { ...init, headers: { authorization: 'Bearer ' + token, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(45000) })
  if (!r.ok) throw new Error('Drive ' + r.status + ': ' + (await r.text()).slice(0, 160))
  return r
}
/** הקבצים בתיקייה ובתתי-התיקיות שלה (עד 2 רמות) — בלי תיקיות וקבצים שנמחקו */
export async function listTree(token: string, folderId: string, depth = 2, fetchImpl: typeof fetch = fetch, path = ''): Promise<DriveFile[]> {
  const out: DriveFile[] = []; let page = ''
  do {
    const u = new URL('https://www.googleapis.com/drive/v3/files')
    u.searchParams.set('q', `'${folderId}' in parents and trashed = false`); u.searchParams.set('fields', 'nextPageToken,files(id,name,mimeType,modifiedTime,size)'); u.searchParams.set('pageSize', '200')
    u.searchParams.set('supportsAllDrives', 'true'); u.searchParams.set('includeItemsFromAllDrives', 'true'); u.searchParams.set('orderBy', 'createdTime'); if (page) u.searchParams.set('pageToken', page)
    const j = await (await gapi(token, u.toString(), {}, fetchImpl)).json() as { files?: DriveFile[]; nextPageToken?: string }
    for (const f of j.files ?? []) { if (f.mimeType === FOLDER) { if (depth > 0) out.push(...await listTree(token, f.id, depth - 1, fetchImpl, path + f.name + '/')) } else out.push({ ...f, folder: path }) }
    page = j.nextPageToken ?? ''
  } while (page)
  return out
}
async function fileBytes(token: string, f: DriveFile, fetchImpl: typeof fetch = fetch): Promise<{ bytes: Buffer; mime: string }> {
  const url = f.mimeType === GDOC ? `https://www.googleapis.com/drive/v3/files/${f.id}/export?mimeType=application/pdf` : `https://www.googleapis.com/drive/v3/files/${f.id}?alt=media&supportsAllDrives=true`
  const r = await gapi(token, url, {}, fetchImpl); return { bytes: Buffer.from(await r.arrayBuffer()), mime: f.mimeType === GDOC ? 'application/pdf' : f.mimeType }
}

const Review = z.object({
  type: z.string().describe('סוג המסמך (למשל תלוש שכר, דף עו״ש, נסח טאבו, ת״ז, דוח נתוני אשראי, הסכם)'),
  owner: z.string().describe('על שם מי'), issuer: z.string().describe('מי הנפיק'), period: z.string().describe('תקופה / תאריך'),
  facts: z.array(z.string()).describe('עד 6 עובדות חשובות'), amounts: z.array(z.string()).describe('סכומים חשובים עם הסבר, למשל: נטו 12,400 ₪'),
  issues: z.array(z.string()).describe('מה בעייתי או חסר: לא קריא, חסר עמוד, ישן, שם לא תואם, חתימה חסרה'), summary: z.string().describe('משפט-שניים: מה המסמך אומר על התיק'),
})
const PROMPT = 'זה מסמך מתיק של לקוח שמבקש הלוואה/משכנתא בישראל. תאר מה יש בו — רק מה שכתוב, בלי לנחש. בלי מספרי ת״ז ומספרי חשבון מלאים.'
/** Claude קורא מסמך אחד. null = אין מפתח / תקרה (לא נרשם כשגיאה — ינסה בריצה הבאה) */
export async function reviewFile(bytes: Buffer, mime: string, name: string, client?: Anthropic): Promise<{ ok: true; r: z.infer<typeof Review> } | { ok: false; error: string } | null> {
  const m = String(mime || '').toLowerCase(), isPdf = m === 'application/pdf'
  if (!client && !llmAvailable()) return null
  if (!isPdf && !/^image\/(jpeg|png|webp|gif)$/.test(m)) return { ok: false, error: 'סוג קובץ לא נתמך' }
  const rs = await reserve('doc_review'); if (!rs.ok) return null
  let cost = 0
  try {
    const content: Anthropic.Beta.BetaContentBlockParam[] = [isPdf
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: bytes.toString('base64') } }
      : { type: 'image', source: { type: 'base64', media_type: m as 'image/jpeg', data: bytes.toString('base64') } }, { type: 'text', text: 'שם הקובץ: ' + name + '\n' + PROMPT }]
    const res = await (client ?? new Anthropic()).beta.messages.parse({ model: 'claude-sonnet-5-5', max_tokens: 1500, output_config: { format: zodOutputFormat(Review) },
      system: 'אתה מנהל תיקים בחברת ייעוץ משכנתאות והלוואות בישראל. עונה בעברית.', messages: [{ role: 'user', content }] })
    cost = costIls(res.model, [res.usage])
    return res.parsed_output ? { ok: true, r: res.parsed_output } : { ok: false, error: 'Claude לא החזיר תשובה תקינה' }
  } catch (e) {
    const st = (e as { status?: number }).status; if (st === 401) markKeyRejected()
    return { ok: false, error: st === 400 ? 'הקובץ לא נקרא (פגום / מוגן בסיסמה / גדול מדי)' : 'לא נקרא (' + String((e as Error).message).slice(0, 80) + ')' }
  } finally { await settle(rs.r, cost).catch(() => {}) }
}

/** ניתוח התיק על בסיס כל הסיכומים — אותה בקשה כמו בדף */
async function analyze(c: Doc, items: ReviewItem[], client?: Anthropic): Promise<string | null> {
  if (!client && !llmAvailable()) return null
  const rs = await reserve('intake_analysis'); if (!rs.ok) return null
  let cost = 0
  try {
    const need = (Array.isArray(c.checklist) ? c.checklist as Doc[] : []).map((x) => String(x.label ?? '')).filter(Boolean)
    const prompt = 'אתה מנהל תיקים בחברת ייעוץ משכנתאות והלוואות בישראל. לפניך סיכום המסמכים שיש בתיק של ' + String(c.name ?? '') + (c.baseAmount ? ' (בקשה ' + Number(c.baseAmount).toLocaleString('en-US') + ' ₪)' : '') + '.\n' +
      'כתוב ניתוח תיק קצר בעברית, על בסיס המסמכים בלבד: 1. מה התמונה (הכנסות, נכס, התחייבויות — לפי מה שמופיע). 2. חוזקות. 3. אורות אדומים וסתירות בין מסמכים (שמות, סכומים, תאריכים). 4. מה חסר להגשה. 5. המלצה: האם התיק מוכן להגשה ומה לעשות עכשיו.\n\n' +
      'מסמכים:\n' + items.map((it, i) => (i + 1) + '. ' + it.title + (it.error ? ' — ' + it.error : ' — ' + [it.type, it.owner, it.period].filter(Boolean).join(' · ') + '\n   ' + [...(it.facts ?? []), ...(it.amounts ?? [])].join(' | ') + ((it.issues ?? []).length ? '\n   בעיות: ' + (it.issues ?? []).join(' | ') : ''))).join('\n') +
      (need.length ? '\n\nרשימת המסמכים הנדרשים בתיק: ' + need.join(', ') : '')
    const res = await (client ?? new Anthropic()).messages.create({ model: 'claude-sonnet-5-5', max_tokens: 2000, messages: [{ role: 'user', content: prompt }] })
    cost = costIls(res.model, [res.usage])
    return res.content.map((b) => b.type === 'text' ? b.text : '').join('').trim() || null
  } catch (e) { if ((e as { status?: number }).status === 401) markKeyRejected(); return null } finally { await settle(rs.r, cost).catch(() => {}) }
}

/** המסמך המסכם — Google Doc בתיקיית הלקוח (HTML שמומר); אותו קובץ מתעדכן */
async function saveSummary(token: string, folderId: string, name: string, r: DocReview, day: string, fetchImpl: typeof fetch = fetch): Promise<{ id: string; url: string }> {
  const html = summaryHtml(name, r, day), boundary = 'harel_' + Date.now().toString(36), id = r.summaryDoc?.id
  const meta = JSON.stringify(id ? { name: 'סקירת מסמכים — ' + name } : { name: 'סקירת מסמכים — ' + name, parents: [folderId], mimeType: GDOC })
  const body = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n`), Buffer.from(html, 'utf8'), Buffer.from(`\r\n--${boundary}--`)])
  const url = id ? `https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=multipart&fields=id,webViewLink&supportsAllDrives=true` : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink&supportsAllDrives=true'
  const j = await (await gapi(token, url, { method: id ? 'PATCH' : 'POST', headers: { 'content-type': 'multipart/related; boundary=' + boundary }, body: body as unknown as BodyInit }, fetchImpl)).json() as { id: string; webViewLink?: string }
  return { id: j.id, url: j.webViewLink ?? 'https://docs.google.com/document/d/' + j.id }
}


export interface RunResult { clients: number; scanned: number; read: number; errors: number; analyzed: number; credit: number; skipped?: string; budget?: boolean }
/** ריצה אחת: עד maxFiles קבצים חדשים, ניתוח ומסמך מסכם למי שגמר. clientId = רק הלקוח הזה (מהכרטיס: "סקור עכשיו") */
export async function docReviewRun(now: Date, opts: { maxFiles?: number; maxScan?: number; clientId?: string; client?: Anthropic; fetchImpl?: typeof fetch; force?: boolean } = {}): Promise<RunResult> {
  const out: RunResult = { clients: 0, scanned: 0, read: 0, errors: 0, analyzed: 0, credit: 0 }
  if (!opts.client && !llmAvailable()) return { ...out, skipped: 'אין מפתח Claude בשרת (ANTHROPIC_API_KEY)' }
  let token: string; try { token = await googleAccessToken() } catch { return { ...out, skipped: 'גוגל לא מחובר' } }
  const fx = opts.fetchImpl ?? fetch, at = now.toISOString(), day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(now)
  const rows = await sql<{ doc_id: string; data: Doc; ik: Doc | null }[]>`select c.doc_id, c.data, i.data as ik from crm_docs c left join crm_docs i on i.coll = 'intakes' and i.doc_id = c.doc_id and i.deleted_at is null
    where c.coll = 'clients' and c.deleted_at is null and coalesce(c.data->>'deletedAt', '') = '' ${opts.clientId ? sql`and c.doc_id = ${opts.clientId}` : sql``} order by c.updated_at desc`
  let budget = opts.maxFiles ?? 4, scans = opts.maxScan ?? 12
  for (const { doc_id: id, data: c, ik } of rows) {
    if (!opts.clientId && (CLOSED.has(String(c.status ?? '')) || c.division === 'realestate')) continue
    /* קוראים מכל התיקיות (האישית + המערכת); המסמך המסכם — לתיקייה האישית (דן 10/12) */
    const folders = clientFolders(c), folder = saveFolderOf(c); if (!folder) continue
    const prev = ((ik?.docReview as DocReview) ?? null), scanAt = String((ik?.docReviewScan as Doc | undefined)?.at ?? '')
    const due = opts.force || !scanAt || now.getTime() - Date.parse(scanAt) > SCAN_EVERY_MS || String(c.updatedAt ?? '') > scanAt
    if (!due) continue
    if (scans-- <= 0) break
    out.clients++
    let files: DriveFile[]; try { const seenF = new Set<string>(); files = (await Promise.all(folders.map((f) => listTree(token, f, 2, fx)))).flat().filter((f) => !seenF.has(f.id) && !!seenF.add(f.id)) } catch (e) { await writeDoc('intakes/' + id, 'update', { id, clientId: id, docReviewScan: { at, error: (e as Error).message.slice(0, 160) } }); continue }
    out.scanned += files.length
    const todo = toReview(files, prev), fresh: ReviewItem[] = []
    for (const f of todo) {
      if (budget <= 0) break
      budget--
      let item: ReviewItem
      try {
        const { bytes, mime } = await fileBytes(token, f, fx), r = await reviewFile(bytes, mime, f.name, opts.client)
        if (r === null) { out.budget = true; budget = 0; break }
        if (r.ok) { item = itemFrom(f, r.r as unknown as Doc, at); out.read++ }
        else { const old = (prev?.items ?? []).find((x) => x.id === f.id); item = { id: f.id, title: f.name, rev: revOf(f), cat: itemFrom(f, null, at).cat, error: r.error, auto: true, at, tries: (old?.rev === revOf(f) ? (old?.tries ?? 1) : 0) + 1 }; out.errors++ }
      } catch (e) { item = { id: f.id, title: f.name, rev: revOf(f), cat: 'other', error: 'לא ירד מהדרייב (' + (e as Error).message.slice(0, 60) + ')', auto: true, at, tries: 3 }; out.errors++ }
      fresh.push(item)
    }
    const present = files.filter((f) => !/^(סקירת מסמכים)/.test(f.name)).map((f) => f.id)
    const merged: DocReview = { ...(prev ?? { items: [] }), items: mergeItems(prev?.items ?? [], fresh, present), auto: true, at: fresh.length ? at : (prev?.at ?? at), by: prev?.by ?? 'auto' }
    const pending = toReview(files, merged).length, patch: Doc = { id, clientId: id, docReview: merged, docReviewScan: { at, files: files.length, pending } }
    /* דוח אשראי בתיקייה שעוד לא נסרק — הכרטיס מושך אותו לסריקה */
    const rep = merged.items.find((x) => !x.error && isCreditReport(x)), reps = (Array.isArray(ik?.reports) ? ik!.reports as Doc[] : [])
    const repAuto = ik?.repAuto as Doc | undefined
    if (rep && !reps.some((x) => x.fileId === rep.id) && repAuto?.fileId !== rep.id) { patch.repAuto = { fileId: rep.id, title: rep.title, mimeType: files.find((f) => f.id === rep.id)?.mimeType ?? 'application/pdf', at }; out.credit++ }
    if (needsAnalysis(merged, pending)) {
      const a = await analyze(c, merged.items, opts.client)
      if (a) {
        merged.analysis = a; merged.analysisAt = at; out.analyzed++
        try { const s = await saveSummary(token, folder, String(c.name ?? id), merged, day, fx); merged.summaryDoc = { id: s.id, url: s.url, at } } catch { /* המסמך המסכם — לא קריטי; הסקירה נשמרה */ }
        const log = (Array.isArray(c.log) ? c.log as Doc[] : [])
        await writeDoc('clients/' + id, 'update', { log: [{ at, by: 'auto', who: 'סקירת מסמכים', text: '📑 סקירת המסמכים עודכנה: ' + merged.items.length + ' מסמכים בתיק' + (fresh.length ? ' (' + fresh.length + ' חדשים)' : '') + ' + ניתוח תיק' + (merged.summaryDoc ? ' · המסמך המסכם בתיקייה' : '') + ' (Claude — הצעה לבדיקה)', auto: true, ref: 'docrev:' + at }, ...log].slice(0, 300) })
      }
    }
    await writeDoc('intakes/' + id, 'update', patch)
    if (budget <= 0 && !opts.clientId) break
  }
  return out
}
