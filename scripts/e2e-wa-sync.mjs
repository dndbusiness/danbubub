/**
 * 🔄 סנכרון וואטסאפ (דן 2/12: "שיסתנכרן כמו שצריך"). Green-API מדומה על 127.0.0.1:4597 — השרת כמו ב-e2e-wa-green.
 *   הודעה שה-webhook פספס → wa_sync מושך מהיומן של Green → נוצר ליד + ההודעה בתיבה
 *   הודעה שכבר הגיעה ב-webhook → לא נכפלת · הודעה שנשלחה מהטלפון → בהיסטוריה · ריצה שנייה = 0 · ה-webhook נבדק במופע
 */
import http from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import postgres from 'postgres'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000', KEY = 'e2e-green-key', INST = 7107665937
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const sql = postgres(process.env.DATABASE_URL || env.DATABASE_URL, { max: 1, onnotice: () => {} })
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), T = String(Date.now()).slice(-6), P1 = '0547' + T, P2 = '0548' + T
const wa = (p) => '972' + p.slice(1) + '@c.us', ts = Math.floor(Date.now() / 1000)
const MISSED = 'MISS' + RUN, SEEN = 'SEEN' + RUN, FROMPHONE = 'OUT' + RUN
const incoming = [
  { type: 'incoming', idMessage: MISSED, timestamp: ts - 600, typeMessage: 'textMessage', chatId: wa(P1), senderId: wa(P1), senderName: 'מירב סנכרון', textMessage: 'היי, רציתי לשאול על משכנתא' },
  { type: 'incoming', idMessage: SEEN, timestamp: ts - 300, typeMessage: 'textMessage', chatId: wa(P2), senderId: wa(P2), senderName: 'יואב סנכרון', textMessage: 'שלום, כבר נקלטתי' },
]
const outgoing = [{ type: 'outgoing', idMessage: FROMPHONE, timestamp: ts - 200, typeMessage: 'textMessage', chatId: wa(P1), textMessage: 'היי מירב, נחזור אלייך היום' }]
const got = []
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { got.push({ u: req.url, m: req.method, body: b ? JSON.parse(b) : null }); res.setHeader('content-type', 'application/json')
  if (/lastIncomingMessages/.test(req.url)) return res.end(JSON.stringify(incoming))
  if (/lastOutgoingMessages/.test(req.url)) return res.end(JSON.stringify(outgoing))
  if (/sendMessage/.test(req.url)) return res.end(JSON.stringify({ idMessage: 'GS' + RUN + '-' + got.length }))
  if (/getStateInstance/.test(req.url)) return res.end(JSON.stringify({ stateInstance: 'authorized' }))
  if (/getSettings|getWaSettings/.test(req.url)) return res.end('{}')
  res.end('{}') }) })
await new Promise((ok) => mock.listen(4597, '127.0.0.1', ok))
const job = () => fetch(BASE + '/api/jobs/wa_sync', { method: 'POST', headers: { 'x-jobs-secret': env.JOBS_SECRET || '' } }).then((r) => r.json())
const msgs = (id) => sql`select doc_id, data from crm_docs where coll = 'waMsgs' and deleted_at is null and (data->>'wamid' = ${id} or doc_id like ${'%' + id + '%'})`

const [mode0] = await sql`select value from settings where key = 'crm_mode'`
let ok = false
try {
  await sql`insert into settings (key, value, description) values ('crm_mode', ${sql.json('live')}, 'e2e') on conflict (key) do update set value = excluded.value`
  step('הודעה אחת מגיעה רגיל ב-webhook (יואב); השנייה (מירב) — ה-webhook פספס')
  const h = await fetch(BASE + '/api/whatsapp/green?key=' + KEY, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ typeWebhook: 'incomingMessageReceived', instanceData: { idInstance: INST, wid: '972502258371@c.us' },
    timestamp: ts - 300, idMessage: SEEN, senderData: { chatId: wa(P2), chatName: 'יואב סנכרון', sender: wa(P2), senderName: 'יואב סנכרון' }, messageData: { typeMessage: 'textMessage', textMessageData: { textMessage: 'שלום, כבר נקלטתי' } } }) }).then((r) => r.json())
  assert(h.ok && h.dir === 'in' && !h.dup, 'ה-webhook קלט את ההודעה של יואב')
  assert((await msgs(MISSED)).length === 0, 'ההודעה של מירב עדיין לא במערכת')

  step('wa_sync')
  const r1 = await job()
  assert(r1.ok !== false && !r1.error, 'הג׳וב רץ: ' + JSON.stringify(r1.detail ?? r1).slice(0, 200))
  const d1 = r1.detail ?? r1.result?.detail ?? {}
  assert(d1.added === 2 && d1.dup === 1, `נוספו 2 (מירב נכנסת + יוצאת מהטלפון), 1 כבר היה (יואב) — ${JSON.stringify(d1)}`)
  const m1 = await msgs(MISSED)
  assert(m1.length === 1 && m1[0].data.dir === 'in' && /משכנתא/.test(m1[0].data.text) && m1[0].data.leadId, 'ההודעה של מירב נקלטה פעם אחת, עם ליד')
  const [lead] = await sql`select data from crm_docs where coll = 'leads' and doc_id = ${m1[0].data.leadId}`
  assert(lead && lead.data.name === 'מירב סנכרון', 'נוצר ליד חדש: ' + lead?.data?.name)
  assert((await msgs(SEEN)).length === 1, 'ההודעה של יואב לא נכפלה')
  const o = await msgs(FROMPHONE)
  assert(o.length === 1 && o[0].data.dir === 'out' && o[0].data.leadId === m1[0].data.leadId, 'ההודעה שנשלחה מהטלפון בהיסטוריה של מירב')
  const [chat] = await sql`select data from crm_docs where coll = 'waChats' and doc_id = ${P1}`
  assert(chat && chat.data.lastDir === 'out', 'השיחה בתיבה מעודכנת')

  step('ריצה שנייה')
  const r2 = await job(), d2 = r2.detail ?? r2.result?.detail ?? {}
  assert(d2.added === 0 && d2.dup === 3, 'ריצה שנייה = 0 חדשות, 3 כבר קיימות')
  assert((await msgs(MISSED)).length === 1, 'עדיין פעם אחת')
  ok = true
} finally {
  await sql`update settings set value = ${sql.json(mode0 ? mode0.value : 'mirror')} where key = 'crm_mode'`.catch((e) => console.error('crm_mode:', e.message))
  await sql.end(); mock.close()
}
console.log(ok ? '\n✓ e2e-wa-sync עבר' : '\n✗ נכשל'); process.exit(ok ? 0 : 1)
