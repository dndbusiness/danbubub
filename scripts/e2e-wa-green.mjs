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
const got = [], GSET = {}, MOCKRUN = Date.now().toString(36)
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  got.push({ m: req.method, u: req.url, body: b ? JSON.parse(b) : null }); res.setHeader('content-type', 'application/json')
  if (req.url === `/waInstance${INST}/getStateInstance/e2e`) return res.end(JSON.stringify({ stateInstance: 'authorized' }))
  if (req.url === `/waInstance${INST}/getWaSettings/e2e`) return res.end(JSON.stringify({ phone: '972502258371', stateInstance: 'authorized' }))
  if (req.url === `/waInstance${INST}/sendMessage/e2e`) return res.end(JSON.stringify({ idMessage: 'GMOCK' + MOCKRUN + '-' + got.length }))
  if (req.url === `/waInstance${INST}/getSettings/e2e`) return res.end(JSON.stringify({ webhookUrl: GSET.webhookUrl || '', incomingWebhook: GSET.incomingWebhook || 'no' }))
  if (req.url === `/waInstance${INST}/setSettings/e2e`) { Object.assign(GSET, JSON.parse(b)); return res.end(JSON.stringify({ saveSettings: true })) }
  res.statusCode = 404; res.end('{}') }) })
await new Promise((ok) => mock.listen(4597, '127.0.0.1', ok))

const T = () => Math.floor(Date.now() / 1000), RUN = Date.now().toString(36) /* הודעות — רק השרת כותב/מוחק; מזהים חדשים לכל ריצה */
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
  /* שעות השקט ללקוחות (דן 14/12) כבויות בבדיקה הזו — היא בודקת הודעות אוטומטיות בכל שעה; שעות השקט עצמן: e2e-wa-quiet.mjs */
  await page.evaluate(() => write('settings/main', { waQuiet: { from: '00:00', to: '00:00' }, waApproval: false /* דן 17/12: באישור — נבדק ב-e2e-wa-approve */ }, 'update'))
  await page.evaluate(async ([L1, C1, PL, PC]) => { const base = { createdAt: stamp(), updatedAt: stamp(), division: 'finance' }
    await write('leads/' + L1, { id: L1, name: 'ליד גרין Test', phone: PL, stage: 'new', source: 'facebook', log: [], ...base })
    await write('clients/' + C1, { id: C1, name: 'לקוח גרין Test', phone: PC, status: 'open', stage: 'submitted', fee: 1000, tags: [], log: [], ...base }) }, [L1, C1, PL, PC])
  await page.waitForFunction(([a, c]) => S.leads.has(a) && S.clients.has(c), [L1, C1])

  step('הודעות נכנסות → לפי הטלפון')
  const r1 = await (await hook(inMsg('G-IN1-' + RUN, '972541112233', 'ליד מהפייסבוק', txt('שלום, רציתי לשאול על מחזור משכנתא')))).json()
  assert(r1.ok && r1.dir === 'in' && r1.leadId === L1 && !r1.createdLead, 'ליד קיים — ההודעה בכרטיס שלו')
  assert((await (await hook(inMsg('G-IN1-' + RUN, '972541112233', 'x', txt('שלום, רציתי לשאול על מחזור משכנתא')))).json()).dup === true, 'אותו webhook שוב — לא נשמר פעמיים')
  const r2 = await (await hook(inMsg('G-IN2-' + RUN, '972543334455', 'לקוח', { typeMessage: 'imageMessage', fileMessageData: { downloadUrl: 'https://do-media.greenapi.com/x/tlush.jpg', caption: 'התלוש של נובמבר', fileName: 'tlush.jpg', mimeType: 'image/jpeg' } }))).json()
  assert(r2.clientId === C1, 'לקוח קיים — בכרטיס הלקוח')
  const r3 = await (await hook(inMsg('G-IN3-' + RUN, '972547778899', 'דנה חדשה', txt('ראיתי את המודעה')))).json()
  assert(r3.createdLead && r3.leadId, 'מספר לא מוכר — ליד חדש'); newLead = r3.leadId
  assert((await (await hook({ ...inMsg('G-GRP-' + RUN, '120363', 'קבוצה', txt('x')), senderData: { chatId: '120363@g.us' } })).json()).skipped === 'group', 'קבוצה — לא נשמרת')

  step('בכרטיס הליד: היסטוריית השיחה + תשובה דרך Green-API')
  await page.waitForFunction(([ph, run]) => S.waMsgs.has('in-G-IN1-' + run) && S.waChats.has(ph), [PL, RUN], { timeout: 15000 })
  await page.evaluate((id) => go('lead', id), L1); await page.waitForSelector('#waCard .wab.in')
  assert(/מחזור משכנתא/.test(await page.locator('#waCard').textContent()), 'ההודעה בהיסטוריה בכרטיס הליד')
  await page.waitForSelector('#waTxt'); await page.fill('#waTxt', 'שלום! נשמח לעזור — מתי נוח לדבר? ' + RUN); await page.click('[data-wasend]')
  await page.waitForFunction((run) => live(S.waMsgs).some((m) => m.dir === 'out' && m.status === 'sent' && m.text.includes(run)), RUN, { timeout: 15000 })
  const sent = got.find((g) => g.u === `/waInstance${INST}/sendMessage/e2e` && g.body.chatId === '972541112233@c.us') /* ליד חדש מחוץ לשעות מקבל גם ברכה מהבוט (e2e-wa-bot) */
  assert(sent && sent.body.chatId === '972541112233@c.us' && /מתי נוח לדבר/.test(sent.body.message), 'נשלח לכתובת המופע: ' + (sent && sent.u))
  const out = await page.evaluate((run) => live(S.waMsgs).find((m) => m.dir === 'out' && m.text.includes(run) && /מתי נוח/.test(m.text)), RUN)
  assert(/^GMOCK/.test(out.wamid), 'idMessage נשמר: ' + out.wamid)
  await hook({ typeWebhook: 'outgoingMessageStatus', instanceData: { idInstance: INST }, timestamp: T(), idMessage: out.wamid, status: 'read', chatId: '972541112233@c.us' })
  await page.waitForFunction((id) => (S.waMsgs.get(id) || {}).status === 'read', out.id, { timeout: 15000 }); assert(true, 'סטטוס "נקרא" → ✓✓')
  await hook(inMsg('G-OUT1-' + RUN, '972541112233', 'ליד מהפייסבוק', txt('שלחתי לך גם במייל ' + RUN), 'outgoingMessageReceived'))
  await page.waitForFunction((run) => S.waMsgs.has('out-g-G-OUT1-' + run), RUN, { timeout: 15000 }); assert(true, 'הודעה שנשלחה מהטלפון — גם בהיסטוריה')

  step('בכרטיס הלקוח: התמונה עם קישור · בתיבה: מצב החיבור')
  await page.evaluate((id) => go('client', id), C1); await page.waitForSelector('#waCard .wab.in')
  assert(await page.locator('#waCard a[href="https://do-media.greenapi.com/x/tlush.jpg"]').count() >= 1 && /התלוש של נובמבר/.test(await page.locator('#waCard').textContent()), 'תמונה + כיתוב בכרטיס הלקוח')
  await page.evaluate(() => { S.f.leadView = 'wa'; go('leads') }); await page.waitForSelector('#waGreenSt')
  const st = await page.locator('#waGreenSt').textContent()
  assert(/Green-API מחובר/.test(st) && /972502258371/.test(st) && /קבלת הודעות/.test(st) && /7107\.api|127\.0\.0\.1/.test(st), 'מצב: ' + st.replace(/\s+/g, ' ').trim())
  assert(/חובר עכשיו אוטומטית|מחובר\)/.test(st) && GSET.webhookUrl === BASE + '/api/whatsapp/green?key=' + KEY && GSET.incomingWebhook === 'yes' && GSET.outgoingMessageWebhook === 'yes', 'ה-webhook הוגדר במופע אוטומטית: ' + GSET.webhookUrl)

  step('כל כפתור וואטסאפ במערכת → שולח מהמספר של העסק')
  await page.evaluate((id) => go('lead', id), L1); await page.waitForSelector('a[href^="https://wa.me/972541112233"]')
  const n0 = got.filter((g) => /sendMessage/.test(g.u)).length
  await page.locator('a[href^="https://wa.me/972541112233"]').first().evaluate((a) => a.click()); /* פס "מצב שכפול" המקומי מכסה את תחתית המסך */ await page.waitForSelector('#d_watxt')
  assert(/ליד גרין Test/.test(await page.locator('#layer').textContent()), 'חלון השליחה: אל ליד גרין Test')
  await page.fill('#d_watxt', 'היי, ראיתי שפנית — אחזור אליך היום ' + RUN); await page.click('#dsave'); await page.waitForFunction(() => !document.querySelector('#d_watxt'), null, { timeout: 15000 })
  const s1 = got.filter((g) => /sendMessage/.test(g.u))
  assert(s1.length === n0 + 1 && s1[s1.length - 1].body.chatId === '972541112233@c.us' && /אחזור אליך היום/.test(s1[s1.length - 1].body.message), 'נשלח מהמופע (לא נפתח וואטסאפ אישי)')
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<a id="e2eWaPre" target="_blank" href="https://wa.me/972543334455?text=' + encodeURIComponent('שלום, חסר לנו תלוש אוקטובר') + '">x</a>'))
  await page.locator('#e2eWaPre').evaluate((a) => a.click()); await page.waitForSelector('#d_watxt')
  assert((await page.inputValue('#d_watxt')) === 'שלום, חסר לנו תלוש אוקטובר' && /לקוח גרין Test/.test(await page.locator('#layer').textContent()), 'נוסח מוכן מהכפתור (בקשת מסמכים וכו׳) — מוצג לעריכה, אל הלקוח')
  await page.fill('#d_watxt', 'שלום, חסר לנו תלוש אוקטובר ' + RUN); await page.click('#dsave'); await page.waitForFunction((run) => live(S.waMsgs).some((m) => m.dir === 'out' && m.clientId === 'e2eg-client' && m.text.includes(run)), RUN, { timeout: 15000 })
  assert(true, 'נשמר בהיסטוריה בכרטיס הלקוח')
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
