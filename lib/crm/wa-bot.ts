/**
 * הבוט של הוואטסאפ (דן 30/11) — החיבור לשרת. הכללים הטהורים: lib/rules/wa-bot.ts. ההגדרות: settings/main.waBot (מסך ההגדרות).
 *   1. זיהוי סוג המסמך — Claude (haiku, תקרה יומית: wa_doc) מציע "תלוש שכר" ואת הפריט ברשימת המסמכים. הצעה בלבד (הנחיה 17):
 *      בכרטיס הלקוח ✓ "אשר" מסמן את הפריט כהתקבל.
 *   2. אישור קבלה ללקוח — הודעה אחת לחצי שעה: "קיבלנו, תודה. עדיין חסר: …".
 *   3. ליד חדש מחוץ לשעות הפעילות — הבוט שואל שם / צורך / סכום / נכס, ממלא את כרטיס הליד, ופותח משימה "לחזור" ליום הפתיחה.
 *      איש צוות שעונה בעצמו — הבוט מפסיק.
 *   4. פקודות לצוות מהנייד: סטטוס / חסר / משימה / עזרה.
 * כל שליחה דרך תיבת היוצא (sendWa → outbox, הנחיה 16), עם מפתח כפילות.
 */
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { llmAvailable, markKeyRejected } from '@/lib/intake/llm'
import { costIls, reserve, settle } from '@/lib/ai/budget'
import { matchClients, noMoney, type ClientLite } from '@/lib/rules/wa-docs'
import { crmSettings, staffHasMoney } from '@/lib/crm/auth'
import { ilHm, inQuiet, quietCfg } from '@/lib/rules/wa-quiet'
import {
  DOC_TYPES, HELP_TEXT, ackText, botCfg, botStep, botSummary, docTypeLabel, isWorkHours, matchChecklist, missingOf, needToType, nextOpenDate, parseStaffCmd, statusText,
  type BotCfg, type BotState, type CheckItem,
} from '@/lib/rules/wa-bot'

type Doc = Record<string, unknown>
type Send = (phone: string, text: string, dedup: string) => Promise<unknown>
const ACK_MS = 30 * 60e3, BOT_TTL_MS = 12 * 3600e3

export async function botSettings(): Promise<BotCfg & { company: string }> {
  const [r] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`.catch(() => [])
  return { ...botCfg(r?.data?.waBot as Partial<BotCfg>), company: 'הר-אל פתרונות מימון' }
}
async function docById(coll: string, id: string): Promise<Doc | null> {
  const [r] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = ${coll} and doc_id = ${id} and deleted_at is null`; return r?.data && !r.data.deletedAt ? r.data : null
}

/* ── 1. זיהוי סוג המסמך ── */
const DocKind = z.object({
  type: z.enum(DOC_TYPES.map((d) => d.key) as [string, ...string[]]).describe(DOC_TYPES.map((d) => d.key + ' = ' + d.label).join(' · ')),
  confidence: z.number().min(0).max(1),
  note: z.string().nullable().describe('משפט קצר בעברית: מה רואים (למשל "תלוש אוקטובר 2026, מעסיק X"). בלי מספרי ת״ז / חשבון'),
})
const IMG = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
/** הצעה בלבד. null = אין מפתח / סוג קובץ לא נתמך / תקרה / שגיאה — המסמך נשמר בכל מקרה */
export async function classifyDoc(bytes: Buffer, mime: string, fileName: string, client?: Anthropic): Promise<{ type: string; confidence: number; note: string | null } | null> {
  const m = String(mime || '').split(';')[0]!.toLowerCase(), isPdf = m === 'application/pdf'
  if (!(IMG.includes(m) || isPdf) || bytes.length > 4.5e6 || (!client && !llmAvailable())) return null
  const r = await reserve('wa_doc'); if (!r.ok) return null
  let cost = 0
  try {
    const content: Anthropic.Beta.BetaContentBlockParam[] = [isPdf
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: bytes.toString('base64') } }
      : { type: 'image', source: { type: 'base64', media_type: m as 'image/jpeg', data: bytes.toString('base64') } },
    { type: 'text', text: 'קובץ: ' + fileName + '\nאיזה מסמך זה? (לקוח של יועץ משכנתאות / הלוואות שלח אותו בוואטסאפ)' }]
    const res = await (client ?? new Anthropic()).beta.messages.parse({
      model: 'claude-haiku-5-5', max_tokens: 400,
      output_config: { format: zodOutputFormat(DocKind) },
      system: 'אתה מסווג מסמכים ישראליים שלקוחות שולחים ליועץ משכנתאות והלוואות. החזר את הסוג מהרשימה בלבד; לא בטוח — other עם confidence נמוך.',
      messages: [{ role: 'user', content }],
    })
    cost = costIls(res.model, [res.usage])
    const p = res.parsed_output; return p ? { type: p.type, confidence: Math.round(p.confidence * 100) / 100, note: p.note } : null
  } catch (e) {
    if ((e as { status?: number }).status === 401) markKeyRejected()
    console.error('wa doc classify:', (e as Error).message); return null
  } finally { await settle(r.r, cost).catch(() => {}) }
}

/** אחרי שמסמך נשמר בכרטיס: הצעת סוג + פריט ברשימת המסמכים — בסריקה ובהודעה. מחזיר את ההצעה */
export async function suggestDocType(clientId: string, scanId: string, msgDocId: string, bytes: Buffer, mime: string, name: string, now: Date, client?: Anthropic) {
  const cfg = await botSettings(); if (!cfg.docType) return null
  const k = await classifyDoc(bytes, mime, name, client); if (!k) return null
  const c = await docById('clients', clientId); if (!c) return null
  const items = (Array.isArray(c.checklist) ? c.checklist : []) as CheckItem[], idx = matchChecklist(k.type, items)
  const ai = { type: k.type, label: docTypeLabel(k.type), confidence: k.confidence, note: k.note, item: idx >= 0 ? idx : null, itemLabel: idx >= 0 ? items[idx]!.label : null, at: now.toISOString(), by: 'claude' }
  const scans = (Array.isArray(c.scans) ? c.scans : []) as Doc[]
  await writeDoc('clients/' + clientId, 'update', { scans: scans.map((s) => s.id === scanId ? { ...s, ai } : s), updatedAt: now.toISOString() })
  const [mm] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'waMsgs' and doc_id = ${msgDocId} and deleted_at is null`
  if (mm?.data?.doc) await writeDoc('waMsgs/' + msgDocId, 'update', { doc: { ...(mm.data.doc as Doc), ai } })
  return ai
}

/* ── 2. אישור קבלה ללקוח ── */
/** שעות השקט ללקוחות (lib/rules/wa-quiet.ts) */
async function quietNow(now: Date): Promise<boolean> {
  const [r] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`.catch(() => [])
  return inQuiet(ilHm(now), quietCfg((r?.data?.waQuiet as never) ?? null))
}
export async function ackClient(clientId: string, phone: string, now: Date, send: Send): Promise<string | null> {
  const cfg = await botSettings(); if (!cfg.ack || await quietNow(now)) return null
  const c = await docById('clients', clientId); if (!c) return null
  /* פריטים שהמסמכים מחצי השעה האחרונה כבר "נראים כמו" — לא מבקשים שוב */
  const since = new Date(now.getTime() - ACK_MS).toISOString(), scans = (Array.isArray(c.scans) ? c.scans : []) as Doc[]
  const seen = scans.filter((s) => s.by === 'whatsapp' && String(s.at ?? '') >= since).map((s) => (s.ai as Doc | undefined)?.item).filter((i): i is number => typeof i === 'number')
  const text = ackText(String(c.name ?? ''), 1, missingOf((Array.isArray(c.checklist) ? c.checklist : []) as CheckItem[], seen)).replace('קיבלנו את המסמך', 'קיבלנו את מה ששלחת')
  await send(phone, text, 'wa-ack:' + phone + ':' + Math.floor(now.getTime() / ACK_MS))
  return text
}

/* ── 3. ליד חדש מחוץ לשעות הפעילות ── */
export async function leadBot(leadId: string, phone: string, msgDocId: string, text: string | null, createdLead: boolean, now: Date, send: Send): Promise<{ action: string; reply?: string } | null> {
  const cfg = await botSettings(); if (!cfg.leadBot) return null
  /* דן 14/12: אחרי 20:30 הבוט לא כותב ללקוח (גם לא ממשיך שיחה) — הצוות חוזר בבוקר */
  if (await quietNow(now)) return { action: 'quiet' }
  const cur = (await docById('waBot', phone)) as (BotState & { leadId?: string; stopped?: boolean }) | null
  /* ליד שנפתח עכשיו = שיחה חדשה, גם אם נשארה שיחה ישנה מאותו מספר (ליד שנמחק ונפתח מחדש) */
  const live = !createdLead && cur && !cur.done && !cur.stopped && Date.parse(cur.startedAt) > now.getTime() - BOT_TTL_MS && cur.leadId === leadId
  if (!live) {
    /* רק ליד שנפתח עכשיו מההודעה הזו, ורק מחוץ לשעות */
    if (!createdLead || isWorkHours(now.toISOString(), cfg.hours)) return null
    const s = botStep(null, null, now.toISOString(), undefined, cfg.company)
    await writeDoc('waBot/' + phone, 'set', { id: phone, phone, leadId, ...s.state, updatedAt: now.toISOString() })
    await send(phone, s.reply, 'wa-bot:' + phone + ':0'); return { action: 'started', reply: s.reply }
  }
  /* איש צוות כבר ענה בעצמו (מהמערכת או מהטלפון) — הבוט מפסיק */
  const [human] = await sql<{ n: number }[]>`select count(*)::int n from crm_docs where coll = 'waMsgs' and deleted_at is null and data->>'phone' = ${phone} and data->>'dir' = 'out'
    and coalesce(data->>'by', '') <> 'whatsapp-bot' and coalesce(data->>'at', '') > ${cur!.startedAt}`
  if (human?.n) { await writeDoc('waBot/' + phone, 'update', { stopped: true, stoppedWhy: 'human', updatedAt: now.toISOString() }); return { action: 'human' } }
  const s = botStep(cur, text, now.toISOString(), undefined, cfg.company)
  await writeDoc('waBot/' + phone, 'set', { ...cur, ...s.state, id: phone, phone, leadId, updatedAt: now.toISOString() })
  if (s.reply) await send(phone, s.reply, 'wa-bot:' + msgDocId) /* תשובה אחת לכל הודעה נכנסת (webhook כפול — לא נשלח פעמיים) */
  if (s.done) await finishLead(leadId, phone, s.state.answers, cfg, now)
  return { action: s.done ? 'done' : 'asked', reply: s.reply }
}
async function finishLead(leadId: string, phone: string, a: Record<string, string>, cfg: BotCfg, now: Date) {
  const l = await docById('leads', leadId); if (!l) return
  const sum = botSummary(a), log = Array.isArray(l.log) ? l.log : [], at = now.toISOString()
  const patch: Doc = { botAnswers: a, log: [...log, { at, by: 'whatsapp', who: 'בוט וואטסאפ', text: '🤖 פרטים מהבוט (מחוץ לשעות): ' + sum, auto: true }], updatedAt: at }
  /* הליד נפתח מההודעה — השם שלו הוא שם הפרופיל בוואטסאפ; השם המלא מהבוט עדיף (הפרופיל נשמר בצד) */
  if (a.name && (!l.name || l.source === 'whatsapp')) { patch.name = a.name; if (l.name && l.name !== a.name) patch.waName = l.name }
  if (a.amount && /^\d+$/.test(a.amount) && !l.value) patch.value = Number(a.amount)
  const t = needToType(a.need); if (t && !l.ctype) patch.ctype = t
  if (a.property && !l.note) patch.note = 'נכס בבעלות: ' + a.property
  await writeDoc('leads/' + leadId, 'update', patch)
  const tid = 'wab-' + leadId.replace(/[^\w.\-]/g, '_').slice(0, 120)
  if (!(await docById('tasks', tid))) await writeDoc('tasks/' + tid, 'set', { id: tid, ruleKey: 'wa-bot:' + leadId, auto: true, leadId, title: 'לחזור לליד מהוואטסאפ (ענה לבוט): ' + String(patch.name || l.name || phone),
    notes: sum, resp: (l.resp as string) || null, due: nextOpenDate(at, cfg.hours), time: '09:30', priority: 'high', status: 'open', createdAt: at, createdBy: 'whatsapp', division: (l.division as string) || 'finance' })
}

/* ── 4. פקודות לצוות ── */
async function clientsLite(): Promise<(ClientLite & { data: Doc })[]> {
  const rows = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'clients' and deleted_at is null and coalesce(data->>'deletedAt', '') = ''`
  return rows.map((r) => ({ id: r.doc_id, name: String(r.data.name ?? ''), phone: String(r.data.phone ?? ''), spousePhone: String(r.data.spousePhone ?? r.data.phone2 ?? ''), status: String(r.data.status ?? ''), data: r.data }))
}
const dmy = (d: string | null) => d ? d.split('-').reverse().join('/') : ''
/** פקודה מאיש צוות. null = זו לא פקודה (ממשיכים לטיפול הרגיל בהודעה) */
export async function staffCommand(staff: { key: string; label: string }, phone: string, msgDocId: string, text: string, now: Date, send: Send): Promise<{ action: string; clientId?: string; reply: string } | null> {
  const cfg = await botSettings(); if (!cfg.cmds) return null
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(now), cmd = parseStaffCmd(text, today); if (!cmd) return null
  const reply = async (r: string, action: string, clientId?: string) => { await send(phone, r, 'wa-cmd:' + msgDocId); return { action, reply: r, ...(clientId ? { clientId } : {}) } }
  if (cmd.cmd === 'help') return reply(HELP_TEXT, 'help')
  const all = await clientsLite(), hits = matchClients(all, cmd.query) as (ClientLite & { data: Doc })[]
  if (!hits.length) return reply('לא מצאתי לקוח "' + cmd.query + '".', 'not_found')
  if (hits.length > 1) return reply('מצאתי ' + hits.length + ' לקוחות ל"' + cmd.query + '":\n' + hits.slice(0, 9).map((c, i) => (i + 1) + '. ' + c.name).join('\n') + '\nשלח שוב עם שם מלא או טלפון.', 'ambiguous')
  const c = hits[0]!, d = c.data
  if (cmd.cmd === 'status') {
    const tasks = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'tasks' and deleted_at is null and data->>'clientId' = ${c.id} and coalesce(data->>'status', '') <> 'done' and coalesce(data->>'deletedAt', '') = '' order by data->>'due' limit 5`
    const stx = statusText({ name: c.name, stage: d.stage as string, status: d.status as string, nextAction: d.nextAction as never, checklist: d.checklist as CheckItem[] }, tasks.map((t) => ({ title: String(t.data.title ?? ''), due: (t.data.due as string) || null })))
    return reply(staffHasMoney(await crmSettings() as never, staff.key) ? stx : noMoney(stx), 'status', c.id) /* בלי סכומים למי שאין לו גישה לכספים (דן 13/12) */
  }
  if (cmd.cmd === 'missing') {
    const items = (Array.isArray(d.checklist) ? d.checklist : []) as CheckItem[], miss = missingOf(items)
    return reply(!items.length ? 'ל' + c.name + ' עוד אין רשימת מסמכים.' : miss.length ? 'חסר אצל ' + c.name + ' (' + miss.length + '/' + items.length + '):\n' + miss.map((m) => '• ' + m).join('\n') : '✓ כל ' + items.length + ' המסמכים של ' + c.name + ' התקבלו.', 'missing', c.id)
  }
  if (cmd.cmd !== 'task') return null
  const tid = 'wat-' + msgDocId.replace(/[^\w.\-]/g, '_').slice(0, 120), due = cmd.due || today
  if (!(await docById('tasks', tid))) await writeDoc('tasks/' + tid, 'set', { id: tid, title: cmd.text.slice(0, 200) + ' — ' + c.name, clientId: c.id, resp: staff.key, due, priority: 'normal', status: 'open',
    createdAt: now.toISOString(), createdBy: 'whatsapp', by: staff.key, notes: 'נפתחה מהוואטסאפ (' + staff.label + ')', division: (d.division as string) || 'finance' })
  return reply('✓ נפתחה משימה ל' + staff.label + ' (' + dmy(due) + '): ' + cmd.text.slice(0, 200) + ' — ' + c.name, 'task', c.id)
}
