/**
 * 🎯 תותח שיחות + מצב החיבור לוויאסנטר (דן 2/12). Click2Call מדומה על 127.0.0.1:4596.
 * השרת עם: VOICENTER_CODE=e2e VOICENTER_C2C_URL=http://127.0.0.1:4596/c2c (ו-VOICENTER_WEBHOOK_SECRET מ-.env.local)
 * שני לידים חדשים → 🎯 → מחייג לחדש ביותר → CDR "לא ענה" → "אין מענה" אוטומטית → אחרי 5 שנ׳ הבא → CDR "ענה" → "שוחחנו" →
 * הגדרות ← "מרכזייה — מצב החיבור": קוד ✓ · CDR אחרון ✓ · שלוחה. נתונים סינתטיים; נמחק בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import http from 'node:http'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const c2c = []
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { c2c.push(JSON.parse(b || '{}')); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ ERRORCODE: 0, ERRORMESSAGE: 'OK', CALLID: 'C' + c2c.length })) }) })
await new Promise((ok) => mock.listen(4596, '127.0.0.1', ok))
const RUN = Date.now().toString(36), T = String(Date.now()).slice(-6), L1 = 'e2ecan1-' + RUN, L2 = 'e2ecan2-' + RUN, P1 = '0531' + T, P2 = '0532' + T
const cdr = (lid, ph, answered) => fetch(BASE + '/api/voicenter/cdr?key=' + encodeURIComponent(env.VOICENTER_WEBHOOK_SECRET || ''), { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ ivruniqueid: 'IVR-' + lid, type: 'Outgoing', direction: 'out', callerextension: '101', target: ph, status: answered ? 'ANSWER' : 'NOANSWER', isAnswer: answered ? 1 : 0, time: Math.floor(Date.now() / 1000) + 7200, duration: answered ? 95 : 20, actualCallDuration: answered ? 90 : 0, var_leadId: lid }) }).then((r) => r.json())

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let saved = null
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  saved = await page.evaluate(() => ({ ownerExt: S.settings.ownerExt || '' }))
  await page.evaluate(async ([L1, L2, P1, P2]) => {
    await write('settings/main', { ownerExt: '101' }, 'update')
    const old = new Date(Date.now() - 60e3).toISOString()
    await write('leads/' + L1, { id: L1, name: 'תותח ראשון', phone: P1, division: 'finance', resp: 'dan', stage: 'new', createdAt: old, log: [] })
    await write('leads/' + L2, { id: L2, name: 'תותח חדש', phone: P2, division: 'finance', resp: 'dan', stage: 'new', createdAt: stamp(), log: [] })
    S.division = 'finance' }, [L1, L2, P1, P2])
  await page.waitForFunction(([a, b]) => S.leads.has(a) && S.leads.has(b), [L1, L2])
  /* רק שני הלידים של הבדיקה בתור */
  await page.evaluate(() => { location.hash = ''; S.vcOn = true; S.vcWhy = null })
  await fetch(BASE + '/api/voicenter/call') /* חימום */

  step('לידים ← 🎯 תותח שיחות → מחייג לחדש ביותר')
  await page.evaluate(() => go('leads')); await page.waitForSelector('[data-act="cannon"]')
  await page.evaluate(() => { S.vcOn = true }); await page.click('[data-act="cannon"]'); await page.waitForSelector('#cannon [data-cannon="start"]')
  await page.evaluate(([a, b]) => { S.cannon.skip = live(S.leads).filter((l) => l.id !== a && l.id !== b).map((l) => l.id); cannonPaint() }, [L1, L2])
  assert(/2 בתור/.test(await page.locator('#cannon').textContent()), 'שני לידים בתור')
  await page.click('#cannon [data-cannon="start"]'); await page.waitForFunction(() => /מחייג — השלוחה שלך מצלצלת/.test(document.querySelector('#cannon').textContent))
  assert(c2c.length === 1 && c2c[0].code === 'e2e' && c2c[0].phone === '101' && c2c[0].target === P2 && (await page.locator('#cannon h1').textContent()) === 'תותח חדש', 'Click2Call: השלוחה 101 → הליד החדש ביותר')

  step('CDR: לא ענה → "אין מענה" אוטומטית → הבא אחרי 5 שניות')
  assert((await cdr(L2, P2, false)).Err === 0, 'CDR נקלט')
  await page.waitForFunction((l) => S.leads.get(l).stage === 'noanswer' && S.leads.get(l).tries === 1, L2, { timeout: 15000 }); assert(true, 'הליד סומן "אין מענה 1"')
  for (let i = 0; i < 40 && c2c.length < 2; i++) await new Promise((r) => setTimeout(r, 250))
  assert(c2c.length === 2 && c2c[1].target === P1, 'חייג אוטומטית לליד הבא (' + (c2c[1] && c2c[1].target) + ')')
  await page.waitForFunction(() => document.querySelector('#cannon h1') && document.querySelector('#cannon h1').textContent === 'תותח ראשון')

  step('CDR: ענה → "מה היה?" → שוחחנו')
  assert((await cdr(L1, P1, true)).Err === 0, 'CDR נקלט')
  await page.waitForFunction(() => /השיחה הסתיימה \(90 שנ׳\)/.test(document.querySelector('#cannon').textContent), null, { timeout: 15000 }); assert(true, 'ענה — מחכה לתוצאה (לא ממשיך לבד)')
  await page.click('#cannon [data-cannon="talked"]'); await page.waitForFunction((l) => S.leads.get(l).stage === 'contacted', L1, { timeout: 10000 })
  assert(await page.evaluate((l) => (S.leads.get(l).log || []).some((x) => /תותח שיחות: שוחחנו/.test(x.text)), L1), 'הליד סומן "נוצר קשר" + ביומן')
  await page.waitForFunction(() => /אין לידים לחיוג/.test(document.querySelector('#cannon').textContent), null, { timeout: 15000 }); assert(c2c.length === 2, 'התור נגמר — לא חייג לאחרים')
  await page.click('#cannon [data-cannon="close"]'); assert(!(await page.locator('#cannon').count()), 'נסגר')

  step('הגדרות ← מרכזייה — מצב החיבור')
  await page.evaluate(() => go('settings')); await page.waitForSelector('#vcStatusCard table')
  const st = await page.locator('#vcStatusCard').textContent()
  assert(/חיוג מהמערכת/.test(st) && /השיחות מגיעות מהמרכזייה/.test(st) && /אחרונה/.test(st) && /101 ← דן/.test(st), 'קוד ✓ · CDR אחרון ✓ · שלוחה 101 ← דן')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nתותח שיחות + מצב המרכזייה — הכל עבר ✓')
} finally {
  await page.evaluate(async ([L1, L2, saved]) => { for (const l of [L1, L2]) await write('leads/' + l, { deletedAt: stamp() }, 'update').catch(() => {}); if (saved) await write('settings/main', saved, 'update').catch(() => {}) }, [L1, L2, saved]).catch((e) => console.error('ניקוי:', e.message))
  await b.close(); mock.close()
}
