/**
 * וואטסאפ — שיחה חדשה לפי מספר (דן 8/12: "לשלוח ללקוח לפי הדבקה / רישום מספר נייד וואטסאפ ישיר ולפתוח שיחה").
 * Green-API מדומה על 127.0.0.1:4597; השרת כמו ב-e2e-wa-green. מספר מודבק עם +972 ומקפים → נפתחת שיחה עם השם מהכרטיס →
 * הודעה ראשונה יוצאת למספר הנכון ונרשמת בכרטיס · מספר לא מוכר → "שיחה חדשה" → נשלח · מספר לא תקין → הסבר · מספר עם שיחה → אותה שיחה · 390px.
 * נתונים סינתטיים; הכל חוזר בסוף.
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import http from 'node:http'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const got = [], RUN = Date.now().toString(36)
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  got.push({ u: req.url, body: b ? JSON.parse(b) : null }); res.setHeader('content-type', 'application/json')
  if (/sendMessage/.test(req.url)) return res.end(JSON.stringify({ idMessage: 'GNEW' + RUN + '-' + got.length }))
  if (/getStateInstance/.test(req.url)) return res.end(JSON.stringify({ stateInstance: 'authorized' }))
  if (/getWaSettings/.test(req.url)) return res.end(JSON.stringify({ phone: '972502258371' }))
  if (/getSettings/.test(req.url)) return res.end(JSON.stringify({ webhookUrl: '' }))
  if (/setSettings/.test(req.url)) return res.end(JSON.stringify({ saveSettings: true }))
  res.statusCode = 404; res.end('{}') }) })
await new Promise((ok) => mock.listen(4597, '127.0.0.1', ok))
const tail = String(Date.now()).slice(-5), PC = '05096' + tail, PU = '05095' + tail, CC = 'e2ewanew-' + RUN
const pretty = (p) => '+972 ' + p.slice(1, 3) + '-' + p.slice(3, 6) + '-' + p.slice(6)
const sentTo = (p) => got.filter((g) => /sendMessage/.test(g.u) && g.body && g.body.chatId === '972' + p.slice(1) + '@c.us')

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const openNum = async (v) => { await page.fill('#waNewPh', v); await page.click('[data-act="waNew"]') }
const sendTxt = async (t) => { await page.waitForSelector('#waTxt', { timeout: 15000 }); await page.fill('#waTxt', t); await page.click('[data-wasend]') }
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  /* שעות השקט ללקוחות (דן 14/12) כבויות בבדיקה הזו — היא בודקת הודעות אוטומטיות בכל שעה; שעות השקט עצמן: e2e-wa-quiet.mjs */
  await page.evaluate(() => write('settings/main', { waQuiet: { from: '00:00', to: '00:00' }, waApproval: false /* דן 17/12: באישור — נבדק ב-e2e-wa-approve */ }, 'update'))
  await page.evaluate(async ([CC, PC]) => { await write('clients/' + CC, { id: CC, name: 'נועה שיחהחדשה', phone: PC, division: 'finance', status: 'open', stage: 'signed_collecting_docs', log: [], createdAt: stamp(), updatedAt: stamp() }) }, [CC, PC])
  await page.waitForFunction((CC) => S.clients.has(CC), CC)
  await page.evaluate(() => { S.f.waTab = 'chats'; go('wa') })
  await page.waitForSelector('#waNewPh', { timeout: 20000 }); await page.waitForFunction(() => S.waSt && S.waSt.enabled, null, { timeout: 20000 })

  step('מספר לא תקין → הסבר, לא נפתח כלום')
  await openNum('123')
  await page.waitForFunction(() => /המספר לא תקין/.test(document.body.textContent), null, { timeout: 5000 })
  assert(await page.evaluate(() => !S.f.waNew), 'מספר לא תקין: "המספר לא תקין — נייד ישראלי…"')

  step('הדבקה של מספר לקוח (+972 ומקפים) → נפתחת שיחה עם השם מהכרטיס')
  await openNum(pretty(PC))
  await page.waitForFunction(() => /שיחה חדשה/.test((document.querySelector('.wamain') || {}).textContent || ''), null, { timeout: 10000 })
  let t = await page.textContent('.wamain')
  assert(t.includes('נועה שיחהחדשה') && t.includes(PC) && /ההודעה תירשם בכרטיס/.test(t), 'השיחה: נועה שיחהחדשה · ' + PC + ' · "ההודעה תירשם בכרטיס"')
  assert(await page.evaluate(() => document.activeElement && document.activeElement.id === 'waTxt'), 'הסמן כבר בתיבת ההודעה')
  assert(await page.inputValue('#waNewPh') === '', 'השדה התרוקן — מוכן למספר הבא')
  await sendTxt('היי נועה, כאן הר-אל 👋')
  await page.waitForFunction((PC) => S.waChats.has(PC), PC, { timeout: 20000 })
  assert(sentTo(PC).length === 1 && sentTo(PC)[0].body.message === 'היי נועה, כאן הר-אל 👋', 'יצא ל-Green-API פעם אחת, למספר הנכון (972…@c.us)')
  assert(await page.evaluate(([PC, CC]) => S.waChats.get(PC).clientId === CC, [PC, CC]), 'השיחה נוצרה ומשויכת לכרטיס הלקוח')
  await page.waitForFunction(() => !/שיחה חדשה/.test((document.querySelector('.wamain') || {}).textContent || ''), null, { timeout: 10000 })
  t = await page.textContent('.wamain'); assert(t.includes('היי נועה, כאן הר-אל') && /לכרטיס הלקוח/.test(t), 'עכשיו שיחה רגילה: ההודעה בשרשור + "לכרטיס הלקוח"')

  step('אותו מספר שוב → אותה שיחה, לא חדשה')
  await openNum('0' + PC.slice(1, 3) + ' ' + PC.slice(3))
  await page.waitForTimeout(300)
  assert(await page.evaluate((PC) => S.f.waCur === PC && !S.f.waNew, PC) && !/שיחה חדשה/.test(await page.textContent('.wamain')), 'מספר שיש לו שיחה — נפתחת השיחה הקיימת')

  step('מספר שלא במערכת → "שיחה חדשה" → נשלח')
  await page.fill('#waNewPh', '00972' + PU.slice(1)); await page.press('#waNewPh', 'Enter')
  await page.waitForFunction(() => /מספר שלא מוכר במערכת/.test((document.querySelector('.wamain') || {}).textContent || ''), null, { timeout: 10000 })
  assert(true, 'Enter בשדה פותח · "מספר שלא מוכר במערכת — אפשר לשייך ללקוח אחרי השליחה"')
  await sendTxt('שלום, חזרה לפנייה שלך')
  await page.waitForFunction((PU) => S.waChats.has(PU), PU, { timeout: 20000 })
  assert(sentTo(PU).length === 1, 'נשלח גם למספר שלא מוכר, ונפתחה שיחה (אפשר לשייך)')

  step('נייד 390px')
  await page.setViewportSize({ width: 390, height: 860 }); await page.evaluate(() => render()); await page.waitForTimeout(300)
  assert(await page.isVisible('#waNewPh') && await page.isVisible('[data-act="waNew"]'), 'השדה והכפתור גלויים ב-390px')
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(ov <= 1, 'ב-390px אין גלילה לרוחב (' + ov + ')')
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nוואטסאפ — שיחה חדשה לפי מספר: הכל עבר ✓')
} finally {
  await page.evaluate(async ([CC, PC, PU]) => {
    for (const p of [PC, PU]) await fetch('/api/crm/whatsapp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'deleteChat', phone: p }) }).catch(() => {})
    await write('clients/' + CC, { deletedAt: stamp() }, 'update').catch(() => {}) }, [CC, PC, PU]).catch((e) => console.error('ניקוי:', e.message))
  await b.close(); mock.close()
}
