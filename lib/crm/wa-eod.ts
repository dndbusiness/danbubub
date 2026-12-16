/**
 * 🌙 סיכום סוף יום בוואטסאפ לדן ולניסים (דן 9/12). הנוסח והכללים: lib/rules/wa-eod.ts. הג'וב: lib/jobs/wa-eod.ts (כל 5 דקות).
 *   waEod/<יום>-<מפתח>  לכל נמען: חמשת החלקים, כמה נשלחו, מתי, והמשימות הממוספרות של חלק 5.
 * חלק 1 ב-20:00 (הגדרות ← waEod.time) · כל חלק נוסף — כשעונים "המשך", או לבד אחרי 10 דקות בלי תגובה · לא מוגבל בזמן.
 * תשובה לחלק 5 = הסדר למחר: המשימות מקבלות את מחר + מקום בסדר (dayOrder), הערות = שלבי ביצוע, "+ …" = משימה חדשה.
 * המספרים מהמסד; צפי ההוצאות / ההכנסות ויתרת סוף החודש — מהדף (private/eodFin, נשמר כשנכנסים למערכת; אותה פונקציה כמו "מפת החודש").
 * כל שליחה דרך תיבת היוצא (הנחיה 16), מפתח כפילות לכל חלק.
 */
import { randomUUID } from 'node:crypto'
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { sendWa } from '@/lib/crm/whatsapp'
import { staffAll, type StaffSettings } from '@/lib/rules/wa-docs'
import { noMoney } from '@/lib/rules/wa-docs'
import { staffHasMoney, techOnly } from '@/lib/crm/auth'
import { askWhenText, newTaskText, eodCfg, eodParts, hmMinus, isContinue, opsParts, parsePriority, parseWhen, priorityAck, remindText, shiftHours, whenAck, type EodCfg, type EodData, type EodTask } from '@/lib/rules/wa-eod'

type Doc = Record<string, unknown>
type Send = (phone: string, text: string, dedup: string) => Promise<unknown>
const MAX_TASKS = 30, REPLY_MS = 36 * 3600e3
const RESP: Record<string, string> = { dan: 'דן', hadas: 'הדס', nissim: 'ניסים' }
const AFTER_STAGES = ['approved_in_principle', 'appraisal', 'lawyer_signing', 'execution', 'post_execution', 'completed']
const ilDay = (iso: string | Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(typeof iso === 'string' ? new Date(iso) : iso)
const ilHm = (iso: string | Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(typeof iso === 'string' ? new Date(iso) : iso)
const dayOfIso = (v: unknown) => { const s = String(v ?? ''); if (!s) return ''; return /T\d/.test(s) ? (Number.isFinite(Date.parse(s)) ? ilDay(s) : '') : s.slice(0, 10) }
const addDays = (d: string, k: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10) }
const N = (v: unknown) => Number(v) || 0
const notRE = (x: Doc) => (x.division || 'finance') !== 'realestate'

async function settings(): Promise<Doc> {
  const [r] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`.catch(() => [])
  return r?.data ?? {}
}
export async function eodSettings(): Promise<EodCfg> { return eodCfg((await settings()).waEod as Partial<EodCfg>) }
async function rows(coll: string): Promise<{ id: string; data: Doc }[]> {
  const r = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = ${coll} and deleted_at is null and coalesce(data->>'deletedAt', '') = ''`
  return r.map((x) => ({ id: x.doc_id, data: x.data }))
}
async function docById(coll: string, id: string): Promise<Doc | null> {
  const [r] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = ${coll} and doc_id = ${id} and deleted_at is null`; return r?.data && !r.data.deletedAt ? r.data : null
}
function labels(s: Doc): Record<string, string> {
  const out: Record<string, string> = { ...RESP }
  for (const u of ((s.users as Doc[]) ?? []).filter((u) => u && !u.deletedAt)) { const k = String(u.resp || String(u.username ?? '').trim().toLowerCase()); if (k) out[k] = String(u.label || out[k] || k) }
  return out
}
const taskOpen = (t: Doc) => !['done', 'cancelled'].includes(String(t.status ?? ''))
const afterApproval = (c: Doc) => ['approved', 'finished'].includes(String(c.approval ?? '')) || c.status === 'won' || AFTER_STAGES.includes(String(c.stage ?? '')) ||
  ((c.submissions as Doc[]) ?? []).some((s) => s && ['approved', 'executed'].includes(String(s.status ?? '')))

/** כל הנתונים לסיכום של נמען אחד */
export async function buildEod(me: { key: string; label: string }, now: Date): Promise<EodData> {
  const s = await settings(), L = labels(s), today = ilDay(now), month = today.slice(0, 7)
  const [tasks, clients, leads, att, fin, inc] = await Promise.all([rows('tasks'), rows('clients'), rows('leads'),
    sql<{ data: Doc }[]>`select data from crm_docs where coll = 'attendance' and deleted_at is null and data->>'date' = ${today}`,
    docById('private', 'eodFin'),
    sql<{ s: string | null }[]>`select sum(coalesce((data->>'net')::numeric, 0))::text as s from crm_docs where coll = 'transactions' and deleted_at is null and coalesce(data->>'deletedAt', '') = ''
      and data->>'nature' = 'income' and left(coalesce(data->>'date', ''), 7) = ${month} and coalesce(data->>'division', 'finance') <> 'realestate'`])
  const cl = new Map(clients.map((c) => [c.id, c.data])), ld = new Map(leads.map((l) => [l.id, l.data]))
  const nameOf = (t: Doc) => String((t.clientId && cl.get(String(t.clientId))?.name) || (t.leadId && ld.get(String(t.leadId))?.name) || '')
  const tTitle = (t: Doc) => { const ti = String(t.title ?? '').trim().slice(0, 80), nm = nameOf(t); return nm && !ti.includes(nm) ? ti + ' — ' + nm : ti }

  /* 1 — משימות פתוחות לפי אחראי (שלי קודם) */
  const open = tasks.filter((t) => taskOpen(t.data)), byKey = new Map<string, Doc[]>()
  for (const t of open) { const k = String(t.data.resp || 'dan'); (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(t.data) }
  const people = [...byKey.entries()].map(([key, T]) => {
    const od = T.filter((t) => t.due && String(t.due) < today), td = T.filter((t) => String(t.due ?? '') === today)
    return { key, label: L[key] || key, open: T.length, overdue: od.length, today: td.length, top: [...od, ...td].map((t) => tTitle(t) + (t.due && String(t.due) < today ? ' ⚠️' : '')) }
  }).sort((a, b) => (a.key === me.key ? -1 : b.key === me.key ? 1 : b.open - a.open))

  /* 2 — מה בוצע היום */
  const doneT = tasks.filter((t) => t.data.status === 'done' && dayOfIso(t.data.doneAt) === today), dc = new Map<string, number>()
  for (const t of doneT) { const k = String(t.data.doneBy || t.data.resp || 'dan'); dc.set(k, (dc.get(k) ?? 0) + 1) }
  const advanced: string[] = [], submitted: string[] = [], approved: string[] = []
  for (const { data: c } of clients) {
    const nm = String(c.name ?? ''), steps = ((c.log as Doc[]) ?? []).filter((e) => e && dayOfIso(e.at) === today && /^(שלב:|עבר לשלב)/.test(String(e.text ?? '')))
    if (steps.length) advanced.push(nm + ' — ' + String(steps[0]!.text).replace(/^שלב:\s*|^עבר לשלב:?\s*/, ''))
    for (const x of ((c.submissions as Doc[]) ?? [])) { if (!x || !x.bank) continue
      if (dayOfIso(x.submittedAt) === today) submitted.push(nm + ' ← ' + String(x.bank))
      if (dayOfIso(x.approvedAt) === today) approved.push(nm + ' — ' + String(x.bank)) }
  }

  /* 3 — מכירות ושיווק */
  const LF = leads.map((l) => l.data).filter((l) => notRE(l) && !l.dupOf)
  const chan = (l: Doc) => String(l.channel || l.marketer || l.platform || 'אחר')
  const leadsToday = LF.filter((l) => dayOfIso(l.createdAt) === today), byCh = new Map<string, number>()
  for (const l of leadsToday) byCh.set(chan(l), (byCh.get(chan(l)) ?? 0) + 1)
  const callsOf = (l: Doc) => ((l.calls as Doc[]) ?? []).filter((x) => x && x.dir !== 'in')
  let cOut = 0, cEff = 0
  for (const l of LF) for (const x of callsOf(l)) if (dayOfIso(x.at) === today) { cOut++; if (x.kind === 'effective') cEff++ }
  const camp = new Map<string, { k: string; leads: number; calls: number; effective: number; signed: number }>()
  for (const l of LF.filter((x) => dayOfIso(x.createdAt).slice(0, 7) === month)) {
    const k = String(l.campaign || chan(l)), r = camp.get(k) ?? camp.set(k, { k, leads: 0, calls: 0, effective: 0, signed: 0 }).get(k)!, C = l.clientId ? cl.get(String(l.clientId)) : null
    r.leads++; for (const x of callsOf(l)) { r.calls++; if (x.kind === 'effective') r.effective++ }
    if (l.stage === 'won' || (C && C.signDate && !['lost', 'cancelled', 'rejected'].includes(String(C.status ?? '')))) r.signed++
  }
  const CF = clients.map((c) => c.data).filter((c) => notRE(c) && !['lost', 'cancelled', 'rejected'].includes(String(c.status ?? '')))
  const openC = CF.filter((c) => c.status === 'open' && !c.noPotential), appr = openC.filter(afterApproval)
  const fee = (A: Doc[]) => Math.round(A.reduce((a, c) => a + N(c.fee), 0))

  /* משמרת — עד 9 שעות */
  const shift = att.map((r) => r.data).filter((a) => (a.in as Doc)?.at).map((a) => {
    const inAt = String((a.in as Doc).at), outAt = (a.out as Doc)?.at ? String((a.out as Doc).at) : null, h = shiftHours(inAt, outAt || now.toISOString())
    return { label: String(a.label || L[String(a.key)] || a.key), in: ilHm(inAt), out: outAt ? ilHm(outAt) : null, ...h }
  }).sort((a, b) => a.in.localeCompare(b.in))

  /* 4 — כספים */
  const signedM = CF.filter((c) => String(c.signDate ?? '').slice(0, 7) === month), ob = s.openingBalance as Doc | null
  const snap = fin && String(fin.day ?? '') === today ? fin : null

  /* 5 — המשימות הפתוחות שלי, ממוספרות: באיחור → היום → הבאות → בלי תאריך */
  const mine = open.filter((t) => String(t.data.resp || 'dan') === me.key).sort((a, b) => String(a.data.due || '9999').localeCompare(String(b.data.due || '9999')))
  const T5: EodTask[] = mine.slice(0, MAX_TASKS).map((t, i) => ({ n: i + 1, id: t.id, title: tTitle(t.data) + (t.data.due && String(t.data.due) < today ? ' ⚠️' : ''), due: (t.data.due as string) || null }))

  /* לגרסה התפעולית: מה עשיתי היום / מה לא נעשה מהיום / תיקים שקידמתי */
  const myDone = doneT.filter((t) => String(t.data.doneBy || t.data.resp || 'dan') === me.key).map((t) => tTitle(t.data))
  const myMissed = mine.filter((t) => t.data.due && String(t.data.due) <= today).map((t) => tTitle(t.data) + (String(t.data.due) < today ? ' ⚠️' : ''))
  const myAdvanced = clients.flatMap(({ data: c }) => ((c.log as Doc[]) ?? []).filter((e) => e && e.by === me.key && dayOfIso(e.at) === today && /^(שלב:|עבר לשלב)/.test(String(e.text ?? '')))
    .slice(0, 1).map((e) => String(c.name ?? '') + ' — ' + String(e.text).replace(/^שלב:\s*|^עבר לשלב:?\s*/, '')))
  return {
    myDone, myMissed, myAdvanced,
    day: today, me, people,
    done: { total: doneT.length, byPerson: [...dc.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ label: L[k] || k, n })) },
    advanced, submitted, approved,
    leads: { today: leadsToday.length, byChannel: [...byCh.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ k, n })), newUntreated: LF.filter((l) => (l.stage || 'new') === 'new' && !callsOf(l).length).length },
    calls: { out: cOut, effective: cEff },
    campaigns: [...camp.values()].sort((a, b) => b.leads - a.leads),
    signedToday: CF.filter((c) => c.signDate === today).map((c) => ({ name: String(c.name ?? ''), fee: N(c.fee) })),
    pipeline: { n: openC.length, fee: fee(openC) }, approvedPipe: { n: appr.length, fee: fee(appr) },
    shift,
    fin: { bank: ob && ob.amount != null ? { amount: N(ob.amount), date: String(ob.date ?? today) } : null, signedMonth: { n: signedM.length, fee: fee(signedM) }, incomeMonth: Math.round(snap && snap.incMonth != null ? N(snap.incMonth) : N(inc[0]?.s)),
      exp: snap ? N(snap.exp) : null, incSure: snap ? N(snap.incSure) : null, incLikely: snap ? N(snap.incLikely) : null, endBal: snap && snap.endBal != null ? N(snap.endBal) : null, snapAt: snap && snap.at ? ilHm(String(snap.at)) : null },
    tasks: T5, moreTasks: Math.max(0, mine.length - T5.length),
  }
}

async function sendPart(id: string, d: Doc, i: number, now: Date): Promise<boolean> {
  const parts = (d.parts as string[]) ?? [], text = parts[i]; if (!text) return false
  const r = await sendWa({ phone: String(d.phone), text, by: 'wa-eod', dedup: 'eod:' + id + ':' + String(d.phone) + ':' + String(d.createdAt ?? '') + ':' + i }, now)
  if (!r.ok && !r.dup && r.status !== 'queued') return false
  await writeDoc('waEod/' + id, 'update', { sent: i + 1, lastAt: now.toISOString(), ['part' + (i + 1) + 'At']: now.toISOString(), ...(i + 1 === parts.length ? { prioAt: now.toISOString() } : {}) })
  return true
}

/** תפעול: בונים את שני החלקים עכשיו (הנתונים של הרגע) ושולחים את הראשון */
async function opsStart(id: string, d: Doc, now: Date): Promise<boolean> {
  const cfg = await eodSettings(), data = await buildEod({ key: String(d.key), label: String(d.who) }, now), money = staffHasMoney(await settings() as never, String(d.key))
  const nd: Doc = { ...d, state: 'sending', parts: opsParts(data, cfg.gapMin).map((x) => money ? x : noMoney(x)), tasks: data.tasks, startedAt: now.toISOString() }
  await writeDoc('waEod/' + id, 'update', { state: 'sending', parts: nd.parts, tasks: nd.tasks, startedAt: nd.startedAt })
  return sendPart(id, nd, 0, now)
}

/** הג'וב: בשעה שנקבעה — חלק 1 לכל נמען; ואחרי זה החלק הבא לכל מי שלא ענה 10 דקות. force = מהמסך ("שלח לי עכשיו") */
export async function eodTick(now: Date, opts: { force?: boolean; only?: string } = {}): Promise<{ started: string[]; advanced: string[]; skipped: Record<string, string> }> {
  const s = await settings(), cfg = eodCfg(s.waEod as Partial<EodCfg>), today = ilDay(now), hm = ilHm(now), started: string[] = [], advanced: string[] = [], skipped: Record<string, string> = {}
  if (!cfg.on && !opts.force) return { started, advanced, skipped: { all: 'כבוי' } }
  const staff = staffAll(s as StaffSettings)
  /* תפעול (הדס): ב-opsTime שואלים מתי לסכם; תזכורת 10 דקות לפני השעה שנבחרה; בשעה — שני החלקים. opsLatest — הכי מאוחר */
  for (const key of [...new Set([...cfg.opsTo, ...staff.filter((x) => techOnly(s as never, x.key) && cfg.to.includes(x.key)).map((x) => x.key)])]) {
    if (opts.only && key !== opts.only) continue
    const st = staff.find((x) => x.key === key); if (!st) { skipped[key] = 'אין טלפון (הגדרות)'; continue }
    if (!opts.force && hm < cfg.opsTime) continue
    const id = today + '-' + key + (opts.force ? '-m' + now.getTime() : ''), d = await docById('waEod', id)
    if (!d) {
      /* אחרי השעה האחרונה (20:00) כבר לא שואלים — לא מעירים את איש הצוות בלילה; מחר ב-opsTime */
      if (!opts.force && hm >= cfg.opsLatest) { skipped[key] = 'אחרי ' + cfg.opsLatest + ' — מחר'; continue }
      const nd: Doc = { id, key, who: st.label, phone: st.phone, day: today, kind: 'ops', state: 'asked', askedAt: now.toISOString(), sent: 0, createdAt: now.toISOString(), createdBy: 'wa-eod' }
      await writeDoc('waEod/' + id, 'set', nd)
      const r = await sendWa({ phone: st.phone, text: askWhenText(st.label, cfg.opsLatest), by: 'wa-eod', dedup: 'eod-ask:' + id + ':' + st.phone }, now)
      if (r.ok || r.dup || r.status === 'queued') started.push(key + ':asked'); else skipped[key] = 'לא נשלח'
      continue
    }
    if (d.state === 'asked' && (now.getTime() - Date.parse(String(d.askedAt)) >= cfg.gapMin * 60e3 || hm >= cfg.opsLatest)) { if (await opsStart(id, d, now)) started.push(key) }
    else if (d.state === 'scheduled') {
      const at = String(d.at)
      if (hm >= at || hm >= cfg.opsLatest) { if (await opsStart(id, d, now)) started.push(key) }
      else if (!d.reminded && hm >= hmMinus(at, 10)) { await sendWa({ phone: String(d.phone), text: remindText(at), by: 'wa-eod', dedup: 'eod-remind:' + id + ':' + at }, now); await writeDoc('waEod/' + id, 'update', { reminded: now.toISOString() }) }
    }
  }
  const techPhones = new Set(staff.filter((x) => techOnly(s as never, x.key)).map((x) => x.phone))
  if (opts.force || hm >= cfg.time) for (const key of cfg.to) {
    if (opts.only && key !== opts.only) continue
    const st = staff.find((x) => x.key === key); if (!st) { skipped[key] = 'אין טלפון (הגדרות)'; continue }
    /* דן 14/12: "עדיין שולח להדס דוח סוף יום מלא" — מי שטכני בלבד (או שהנייד שלו שמור גם אצל מישהו אחר) לא מקבל את הסיכום המלא; הוא מקבל את הגרסה התפעולית בזרימה שלו */
    if (techOnly(s as never, key)) { skipped[key] = 'טכני בלבד — מקבל את סגירת היום התפעולית'; continue }
    if (techPhones.has(st.phone)) { skipped[key] = 'הנייד שמור גם אצל איש צוות טכני — לא נשלח'; continue }
    const id = today + '-' + key + (opts.force ? '-m' + now.getTime() : '')
    if (await docById('waEod', id)) continue
    /* מי שאין לו גישה לכספים (דן 13/12) — גם אם נוסף לרשימה הזו, מקבל רק את הגרסה התפעולית, בלי סכומים */
    const data = await buildEod({ key, label: st.label }, now), parts = staffHasMoney(s as never, key) ? eodParts(data, cfg.gapMin) : opsParts(data, cfg.gapMin).map(noMoney)
    const d: Doc = { id, key, who: st.label, phone: st.phone, day: today, parts, tasks: data.tasks, sent: 0, createdAt: now.toISOString(), createdBy: 'wa-eod' }
    await writeDoc('waEod/' + id, 'set', d)
    if (await sendPart(id, d, 0, now)) started.push(key); else skipped[key] = 'לא נשלח'
  }
  /* החלק הבא — אחרי gapMin דקות בלי תגובה, לכל סיכום פתוח מהיומיים האחרונים */
  const pend = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'waEod' and deleted_at is null and data->>'day' >= ${addDays(today, -1)}
    and jsonb_typeof(data->'parts') = 'array' and (data->>'sent')::int > 0 and (data->>'sent')::int < jsonb_array_length(data->'parts')`
  for (const r of pend) {
    if (opts.only && r.data.key !== opts.only) continue
    const last = Date.parse(String(r.data.lastAt ?? '')); if (Number.isFinite(last) && now.getTime() - last < cfg.gapMin * 60e3) continue
    if (await sendPart(r.doc_id, r.data, Number(r.data.sent), now)) advanced.push(r.doc_id)
  }
  return { started, advanced, skipped }
}

/**
 * תשובה של דן / ניסים: "המשך" → החלק הבא מיד · מספרים אחרי חלק 5 → הסדר למחר. null = לא שייך לסיכום — ממשיך לטיפול הרגיל.
 * שאלה מאוחרת יותר של מנהל המשרד (waAsks) גוברת על התעדוף.
 */
export async function eodReply(staff: { key: string; label: string }, phone: string, msgDocId: string, text: string, now: Date, send: Send): Promise<{ action: string } | null> {
  const since = new Date(now.getTime() - REPLY_MS).toISOString()
  const [r] = await sql<{ doc_id: string; data: Doc }[]>`select doc_id, data from crm_docs where coll = 'waEod' and deleted_at is null and data->>'phone' = ${phone}
    and data->>'createdAt' > ${since} order by data->>'createdAt' desc limit 1`
  if (!r) return null
  const d = r.data, sent = Number(d.sent) || 0, total = Array.isArray(d.parts) ? (d.parts as string[]).length : 0
  /* תפעול: "מתי נסכם?" — עכשיו / שעה (עד opsLatest) */
  if (d.kind === 'ops' && (d.state === 'asked' || d.state === 'scheduled')) {
    const cfg = await eodSettings(), w = parseWhen(text, ilHm(now), cfg.opsLatest)
    if (!w) { if (d.state === 'asked') { await send(phone, 'לא הבנתי 🙂 ענה *עכשיו* או שעה, למשל *18:30* (עד ' + cfg.opsLatest + ')', 'eod-when?:' + msgDocId); return { action: 'when?' } } return null }
    if ('now' in w) { await opsStart(r.doc_id, d, now); return { action: 'start' } }
    await writeDoc('waEod/' + r.doc_id, 'update', { state: 'scheduled', at: w.at, reminded: null, answeredAt: now.toISOString() })
    await send(phone, whenAck(w), 'eod-when:' + msgDocId); return { action: 'scheduled' }
  }
  if (isContinue(text)) {
    if (!total || sent >= total) return null
    await sendPart(r.doc_id, d, sent, now); return { action: 'next' }
  }
  if (sent < total) { await writeDoc('waEod/' + r.doc_id, 'update', { lastAt: now.toISOString() }); return null } /* ענה משהו אחר — הטיימר של 10 הדקות מתחיל מחדש */
  if (!total) return null
  const [ask] = await sql<{ s: string }[]>`select max(data->>'sentAt') as s from crm_docs where coll = 'waAsks' and deleted_at is null and data->>'phone' = ${phone}`
  if (ask?.s && ask.s > String(d.prioAt ?? '')) return null
  const s = await settings(), L = labels(s), tasks = (d.tasks as EodTask[]) ?? []
  const people = Object.entries(L).map(([key, label]) => ({ key, label }))
  const p = parsePriority(text, tasks.length, people); if (!p) return null
  const at = now.toISOString(), tomorrow = addDays(ilDay(now), 1)
  for (const [i, n] of p.order.entries()) {
    const t = tasks.find((x) => x.n === n), cur = t && await docById('tasks', t.id); if (!t || !cur) continue
    const note = p.notes.find((x) => x.n === n)
    await writeDoc('tasks/' + t.id, 'update', { due: tomorrow, dayOrder: i + 1, orderDay: tomorrow, prioritizedBy: staff.key, prioritizedAt: at, updatedAt: at,
      ...(note ? { notes: (String(cur.notes ?? '').trim() ? String(cur.notes).trim() + '\n' : '') + '📝 ' + note.text } : {}) })
  }
  for (const n of p.done) {
    const t = tasks.find((x) => x.n === n); if (!t || !(await docById('tasks', t.id))) continue
    await writeDoc('tasks/' + t.id, 'update', { status: 'done', doneAt: at, doneBy: staff.key, doneNote: 'סגירת יום בוואטסאפ', updatedAt: at })
  }
  for (const a of p.adds) {
    const id = 'eodt-' + randomUUID().slice(0, 12)
    await writeDoc('tasks/' + id, 'set', { id, title: a.text.slice(0, 200), resp: a.who || staff.key, due: tomorrow, status: 'open', priority: 'normal', createdAt: at, createdBy: staff.key, src: 'wa-eod', division: 'finance' })
    /* משימה לאיש צוות אחר — הודעה אליו (דן מקבל ממילא עותק של הדיווח התפעולי) */
    if (a.who && a.who !== staff.key && !(d.kind === 'ops' && a.who === 'dan')) {
      const to = staffAll(s as StaffSettings).find((x) => x.key === a.who); if (to && to.phone !== phone) await send(to.phone, (staffHasMoney(s as never, to.key) ? (x: string) => x : noMoney)(newTaskText(staff.label, a.text.slice(0, 300))), 'eod-task:' + id)
    }
  }
  await writeDoc('waEod/' + r.doc_id, 'update', { reply: { text: text.slice(0, 1000), at, order: p.order, done: p.done, notes: p.notes.length, adds: p.adds.length } })
  const ack = priorityAck(tasks, p, L, staff.key)
  await send(phone, ack, 'eod-ack:' + msgDocId)
  /* הדיווח של איש התפעול — גם לדן */
  if (d.kind === 'ops' && staff.key !== 'dan') { const dan = staffAll(s as StaffSettings).find((x) => x.key === 'dan'); if (dan && dan.phone !== phone) await send(dan.phone, '📋 *סגירת יום — ' + staff.label + '*\n\n' + ack, 'eod-copy:' + msgDocId) }
  return { action: 'priority' }
}
