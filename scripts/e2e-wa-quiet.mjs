/**
 * שעות שקט ללקוחות (דן 14/12: "הודעות לא יבוצעו ללקוחות אחרי 20:30, למעט הודעות יזומות ולא אוטומטיות"). Green מדומה על 127.0.0.1:4597, השרת כמו ב-e2e-wa-green.
 *   1. בשעות השקט: ליד חדש כותב מחוץ לשעות → הבוט לא עונה (שום הודעה אוטומטית)
 *   2. בשעות השקט: הודעה שדן שולח בעצמו מהמערכת → יוצאת
 *   3. אחרי שעות השקט (בבדיקה: כבויות) → הבוט עונה כרגיל
 *   + ההגדרה ב-settings.waQuiet (ברירת מחדל 20:30–08:00) · מסע לקוח: אין "אוטומטי" (e2e-wa-hub). נתונים סינתטיים.
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import http from 'node:http'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000', KEY = process.env.GREEN_KEY ?? 'e2e-green-key', INST = 7107665937
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }

const got = [], claude = [], RUN = Date.now().toString(36), JPG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex')
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  if (req.url.startsWith('/media/')) { res.setHeader('content-type', 'image/jpeg'); return res.end(JPG) }
  res.setHeader('content-type', 'application/json')
  if (req.url.startsWith('/v1/messages')) { /* Claude מדומה: כל תמונה = תלוש שכר */
    const body = JSON.parse(b); claude.push(body)
    return res.end(JSON.stringify({ id: 'msg_e2e', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', stop_sequence: null,
      content: [{ type: 'text', text: JSON.stringify({ type: 'payslip', confidence: 0.92, note: 'תלוש שכר אוקטובר 2026' }) }], usage: { input_tokens: 900, output_tokens: 40 } })) }
  got.push({ m: req.method, u: req.url, body: b ? JSON.parse(b) : null })
  if (req.url === `/waInstance${INST}/sendMessage/e2e`) return res.end(JSON.stringify({ idMessage: 'GBOT' + RUN + '-' + got.length }))
  if (/getStateInstance/.test(req.url)) return res.end(JSON.stringify({ stateInstance: 'authorized' }))
  if (/getWaSettings/.test(req.url)) return res.end(JSON.stringify({ phone: '972502258371' }))
  if (/getSettings/.test(req.url)) return res.end(JSON.stringify({ webhookUrl: '' }))
  if (/setSettings/.test(req.url)) return res.end(JSON.stringify({ saveSettings: true }))
  res.statusCode = 404; res.end('{}') }) })
await new Promise((ok) => mock.listen(4597, '127.0.0.1', ok))

const T = () => Math.floor(Date.now() / 1000)
const hook = (body) => fetch(BASE + '/api/whatsapp/green?key=' + encodeURIComponent(KEY), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())
let seq = 0
const msg = (wa, name, messageData, type = 'incomingMessageReceived') => ({ typeWebhook: type, instanceData: { idInstance: INST, wid: '972502258371@c.us' }, timestamp: T(), idMessage: 'WB' + (++seq) + '-' + RUN,
  senderData: { chatId: wa + '@c.us', chatName: name, sender: wa + '@c.us', senderName: name }, messageData })
const img = (file, caption = '') => ({ typeMessage: 'imageMessage', fileMessageData: { downloadUrl: 'http://127.0.0.1:4597/media/' + file, caption, fileName: file, mimeType: 'image/jpeg' } })
const txt = (t) => ({ typeMessage: 'textMessage', textMessageData: { textMessage: t } })
const sentTo = (wa) => got.filter((g) => /sendMessage/.test(g.u) && g.body.chatId === wa + '@c.us').map((g) => g.body.message)
const wa = (p) => '972' + p.slice(1), tail = String(Date.now()).slice(-5)
const PC = '05433' + tail, STAFF = '05098' + tail, L1 = '05211' + tail, L2 = '05212' + tail, L3 = '05213' + tail, L4 = '05214' + tail, CID = 'e2ebot-' + RUN
const CLOSED = { days: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null } }

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let saved = null
const setBot = (cfg) => page.evaluate(async (cfg) => { await write('settings/main', { waBot: cfg }, 'update') }, cfg)
const ilHm = (ms) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(Date.now() + ms))
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  saved = await page.evaluate(() => ({ waBot: S.settings.waBot || null, waQuiet: S.settings.waQuiet || null, waApproval: S.settings.waApproval ?? null }))
  await setBot({ docType: true, ack: true, leadBot: true, cmds: true, hours: CLOSED })
  /* שעות השקט סביב השעה הנוכחית — כאילו עכשיו 21:00 */
  const Q = { from: ilHm(-5 * 60e3), to: ilHm(60 * 60e3) }
  await page.evaluate(async (Q) => { await write('settings/main', { waQuiet: Q, waApproval: false /* האישור — e2e-wa-approve */ }, 'update') }, Q)

  step('בשעות השקט (' + Q.from + '–' + Q.to + '): ליד חדש כותב מחוץ לשעות הפעילות → הבוט לא עונה')
  await hook(msg(wa(L1), 'ליד לילה', txt('היי, רציתי לשאול על הלוואה'))); await new Promise((x) => setTimeout(x, 2500))
  assert(sentTo(wa(L1)).length === 0, 'שום הודעה אוטומטית ללקוח בשעות השקט')
  const lead = await page.waitForFunction((p) => [...S.leads.values()].find((l) => String(l.phone || '').replace(/\D/g, '').endsWith(p.slice(1))), L1, { timeout: 15000 }).then((h) => h.jsonValue())
  assert(lead && lead.id, 'הליד נקלט בכרטיס (רק בלי תשובה אוטומטית)')

  step('בשעות השקט: הודעה שדן שולח בעצמו מהמערכת → יוצאת')
  const r = await page.evaluate(async ([ph, lid]) => (await fetch('/api/crm/whatsapp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: ph, leadId: lid, text: 'ערב טוב, ראיתי את הפנייה — נחזור מחר בבוקר' }) })).json(), [L1, lead.id])
  assert(r.ok && sentTo(wa(L1)).some((m) => /נחזור מחר בבוקר/.test(m)), 'הודעה יזומה של אדם — נשלחה')

  step('אחרי שעות השקט (בבדיקה — כבויות): ליד חדש → הבוט עונה כרגיל')
  await page.evaluate(async () => { await write('settings/main', { waQuiet: { from: '00:00', to: '00:00' } }, 'update') })
  await hook(msg(wa(L2), 'ליד יום', txt('שלום'))); await new Promise((x) => setTimeout(x, 2500))
  assert(sentTo(wa(L2)).length >= 1, 'הבוט ענה: ' + (sentTo(wa(L2))[0] || '').slice(0, 50))
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nשעות שקט ללקוחות — הכל עבר ✓')
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  await page.evaluate(async (saved) => { if (saved) await write('settings/main', { waBot: saved.waBot, waQuiet: saved.waQuiet, waApproval: saved.waApproval }, 'update').catch(() => {})
    for (const l of [...S.leads.values()].filter((x) => /^05(211|212)/.test(String(x.phone || '').replace(/\D/g, '').replace(/^972/, '0')) && x.source === 'whatsapp')) await write('leads/' + l.id, { deletedAt: stamp() }, 'update').catch(() => {}) }, saved).catch(() => {})
  await b.close(); mock.close()
}
