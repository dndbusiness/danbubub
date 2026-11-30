/**
 * וואטסאפ דרך Green-API (דן 30/11). Green-API מדומה על 127.0.0.1:4597.
 * השרת עם: GREEN_API_ID_INSTANCE=7107665937 GREEN_API_TOKEN=e2e GREEN_API_HOST=http://127.0.0.1:4597 GREEN_API_WEBHOOK_SECRET=e2e-green-key
 *          ובלי Cloud API (WA_CLOUD_TOKEN= ריק), כדי שהשליחה תעבור דרך Green-API.
 * webhook: בלי מפתח / מפתח שגוי → 401 · הודעה מליד קיים → בכרטיס הליד · מלקוח → בכרטיס הלקוח · מספר לא מוכר → ליד חדש ·
 * אותו webhook שוב = 0 · תמונה עם קישור · תשובה מהכרטיס → sendMessage לכתובת המופע → "נקרא" → ✓✓ · הודעה מהטלפון עצמו → בהיסטוריה ·
 * מצב החיבור בתיבה (✓ מחובר · המספר). נמחק בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import http from 'node:http'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000', KEY = process.env.GREEN_KEY ?? 'e2e-green-key', INST = 7107665937
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }

/* Green-API מדומה */
const got = []
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  got.push({ m: req.method, u: req.url, body: b ? JSON.parse(b) : null }); res.setHeader('content-type', 'application/json')
  if (req.url === `/waInstance${INST}/getStateInstance/e2e`) return res.end(JSON.stringify({ stateInstance: 'authorized' }))
  if (req.url === `/waInstance${INST}/getWaSettings/e2e`) return res.end(JSON.stringify({ phone: '972502258371', stateInstance: 'authorized' }))
  if (req.url === `/waInstance${INST}/sendMessage/e2e`) return res.end(JSON.stringify({ idMessage: 'GMOCK' + got.length }))
  res.statusCode = 404; res.end('{}') }) })
await new Promise((ok) => mock.listen(4597, '127.0.0.1', ok))

const T = () => Math.floor(Date.now() / 1000)
const hook = (body, key = KEY) => fetch(BASE + '/api/whatsapp/green' + (key == null ? '' : '?key=' + encodeURIComponent(key)), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const inMsg = (id, wa, name, messageData, type = 'incomingMessageReceived') => ({ typeWebhook: type, instanceData: { idInstance: INST, wid: '972502258371@c.us', typeInstance: 'whatsapp' }, timestamp: T(), idMessage: id,
  senderData: { chatId: wa + '@c.us', chatName: name, sender: wa + '@c.us', senderName: name }, messageData })
const txt = (t) => ({ typeMessage: 'textMessage', textMessageData: { textMessage: t } })

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const L1 = 'e2eg-lead', C1 = 'e2eg-client', PL = '0541112233', PC = '0543334455', PN = '0547778899'
let newLead = null
try {
  step('webhook מאובטח במפתח בכתובת')
  assert((await hook(inMsg('G-X', '972541112233', 'x', txt('x')), null)).status === 401, 'בלי מפתח — 401')
  assert((await hook(inMsg('G-X', '972541112233', 'x', txt('x')), 'wrong')).status === 401, 'מפתח שגוי — 401')
  assert((await fetch(BASE + '/api/whatsapp/green?key=' + KEY)).status === 200, 'GET עם המפתח — מוכן')

  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async ([L1, C1, PL, PC]) => { const base = { createdAt: stamp(), updatedAt: stamp(), division: 'finance' }
    await write('leads/' + L1, { id: L1, name: 'ליד גרין Test', phone: PL, stage: 'new', source: 'facebook', log: [], ...base })
    await write('clients/' + C1, { id: C1, name: 'לקוח גרין Test', phone: PC, status: 'open', stage: 'submitted', fee: 1000, tags: [], log: [], ...base }) }, [L1, C1, PL, PC])
  await page.waitForFunction(([a, c]) => S.leads.has(a) && S.clients.has(c), [L1, C1])

  step('הודעות נכנסות → לפי הטלפון')
  const r1 = await (await hook(inMsg('G-IN1', '972541112233', 'ליד מהפייסבוק', txt('שלום, רציתי לשאול על מחזור משכנתא')))).json()
  assert(r1.ok && r1.dir === 'in' && r1.leadId === L1 && !r1.createdLead, 'ליד קיים — ההודעה בכרטיס שלו')
  assert((await (await hook(inMsg('G-IN1', '972541112233', 'x', txt('שלום, רציתי לשאול על מחזור משכנתא')))).json()).dup === true, 'אותו webhook שוב — לא נשמר פעמיים')
  const r2 = await (await hook(inMsg('G-IN2', '972543334455', 'לקוח', { typeMessage: 'imageMessage', fileMessageData: { downloadUrl: 'https://do-media.greenapi.com/x/tlush.jpg', caption: 'התלוש של נובמבר', fileName: 'tlush.jpg', mimeType: 'image/jpeg' } }))).json()
  assert(r2.clientId === C1, 'לקוח קיים — בכרטיס הלקוח')
  const r3 = await (await hook(inMsg('G-IN3', '972547778899', 'דנה חדשה', txt('ראיתי את המודעה')))).json()
  assert(r3.createdLead && r3.leadId, 'מספר לא מוכר — ליד חדש'); newLead = r3.leadId
  assert((await (await hook({ ...inMsg('G-GRP', '120363', 'קבוצה', txt('x')), senderData: { chatId: '120363@g.us' } })).json()).skipped === 'group', 'קבוצה — לא נשמרת')

  step('בכרטיס הליד: היסטוריית השיחה + תשובה דרך Green-API')
  await page.waitForFunction((ph) => S.waMsgs.has('in-G-IN1') && S.waChats.has(ph), PL, { timeout: 15000 })
  await page.evaluate((id) => go('lead', id), L1); await page.waitForSelector('#waCard .wab.in')
  assert(/מחזור משכנתא/.test(await page.locator('#waCard').textContent()), 'ההודעה בהיסטוריה בכרטיס הליד')
  await page.waitForSelector('#waTxt'); await page.fill('#waTxt', 'שלום! נשמח לעזור — מתי נוח לדבר?'); await page.click('[data-wasend]')
  await page.waitForFunction(() => live(S.waMsgs).some((m) => m.dir === 'out' && m.status === 'sent' && /מתי נוח/.test(m.text)), null, { timeout: 15000 })
  const sent = got.find((g) => g.u === `/waInstance${INST}/sendMessage/e2e`)
  assert(sent && sent.body.chatId === '972541112233@c.us' && /מתי נוח לדבר/.test(sent.body.message), 'נשלח לכתובת המופע: ' + (sent && sent.u))
  const out = await page.evaluate(() => live(S.waMsgs).find((m) => m.dir === 'out' && /מתי נוח/.test(m.text)))
  assert(/^GMOCK/.test(out.wamid), 'idMessage נשמר: ' + out.wamid)
  await hook({ typeWebhook: 'outgoingMessageStatus', instanceData: { idInstance: INST }, timestamp: T(), idMessage: out.wamid, status: 'read', chatId: '972541112233@c.us' })
  await page.waitForFunction((id) => (S.waMsgs.get(id) || {}).status === 'read', out.id, { timeout: 15000 }); assert(true, 'סטטוס "נקרא" → ✓✓')
  await hook(inMsg('G-OUT1', '972541112233', 'ליד מהפייסבוק', txt('שלחתי לך גם במייל'), 'outgoingMessageReceived'))
  await page.waitForFunction(() => S.waMsgs.has('out-g-G-OUT1'), null, { timeout: 15000 }); assert(true, 'הודעה שנשלחה מהטלפון — גם בהיסטוריה')

  step('בכרטיס הלקוח: התמונה עם קישור · בתיבה: מצב החיבור')
  await page.evaluate((id) => go('client', id), C1); await page.waitForSelector('#waCard .wab.in')
  assert(await page.locator('#waCard a[href="https://do-media.greenapi.com/x/tlush.jpg"]').count() === 1 && /התלוש של נובמבר/.test(await page.locator('#waCard').textContent()), 'תמונה + כיתוב בכרטיס הלקוח')
  await page.evaluate(() => { S.f.leadView = 'wa'; go('leads') }); await page.waitForSelector('#waGreenSt')
  const st = await page.locator('#waGreenSt').textContent()
  assert(/Green-API מחובר/.test(st) && /972502258371/.test(st) && /קבלת הודעות/.test(st) && /7107\.api|127\.0\.0\.1/.test(st), 'מצב: ' + st.replace(/\s+/g, ' ').trim())
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nוואטסאפ Green-API — הכל עבר ✓')
} finally {
  await page.evaluate(async ([ids]) => {
    for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const m of live(S.waMsgs).filter((m) => /^(in-G-|out-g-G-)/.test(m.id) || ['0541112233', '0543334455', '0547778899'].includes(m.phone))) await write('waMsgs/' + m.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const ph of ['0541112233', '0543334455', '0547778899']) await write('waChats/' + ph, { deletedAt: stamp() }, 'update').catch(() => {})
  }, [['leads/' + L1, 'clients/' + C1, ...(newLead ? ['leads/' + newLead] : [])]]).catch((e) => console.error('ניקוי:', e.message))
  await b.close(); mock.close()
}
