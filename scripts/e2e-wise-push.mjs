/**
 * בדיקת קצה-לקצה — דן 15/12: "אני רוצה לממשק את המערכת שלי עם הוואיז" — ליד / לקוח → מתעניין חדש ב-WISE.
 *   WISE מדומה על 127.0.0.1:4595. השרת עם WISE_API_TOKEN=e2e-wise WISE_API_URL=http://127.0.0.1:4595/add
 *   הגדרות ← "WISE — מצב החיבור" · ליד ← "↗ ל-WISE" → POST בטופס עם TOKEN → "✓ ב-WISE" + ביומן · לחיצה שנייה = לא נשלח פעמיים
 *   · מפתח שגוי = "לא נשלח" עם הסיבה · ליד שחתם (אוטומטי מופעל) → הלקוח נשלח ל-WISE · בלי נייד = הסבר · 390px
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-wise-push.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import http from 'node:http'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), T = String(Date.now()).slice(-6), ID = (k) => 'e2ewise-' + k + '-' + RUN
const got = []; let reject = false
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  got.push({ url: req.url, token: req.headers.token, ct: req.headers['content-type'], body: Object.fromEntries(new URLSearchParams(b)) })
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(reject || req.headers.token !== 'e2e-wise' ? { error: true, message: 'Invalid token' } : { error: false, message: 'success.' })) }) })
await new Promise((ok) => mock.listen(4595, '127.0.0.1', ok))
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const sentFor = (ph) => got.filter((g) => g.body.phonenayad === ph)
let wiseAuto0 = null, wiseQuick0 = null
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  wiseAuto0 = await page.evaluate(() => S.settings.wiseAuto ?? null); wiseQuick0 = await page.evaluate(() => S.settings.wiseQuickSend ?? null)

  step('הגדרות ← WISE — מצב החיבור')
  await page.evaluate(() => go('settings')); await page.waitForSelector('#wiseCard table', { timeout: 20000 })
  const card = await page.textContent('#wiseCard')
  assert(/מפתח ה-API של WISE בשרת/.test(card) && !/e2e-wise/.test(card), 'מצב החיבור: המפתח מוגדר בשרת (בלי להציג אותו)')

  step('ליד ← "↗ ל-WISE"')
  const PH = '0527' + T, PH2 = '0528' + T, PH3 = '0529' + T
  await page.evaluate(async (R) => {
    await write('leads/' + R.a, { id: R.a, name: 'דנה Cohen ' + R.run, phone: R.ph, email: 'dana' + R.run + '@example.com', idNumber: '12345678', division: 'finance', ctype: 'פרטית', stage: 'followup', createdAt: stamp(), log: [] })
    await write('leads/' + R.b, { id: R.b, name: 'בלי נייד ' + R.run, phone: '', division: 'finance', stage: 'new', createdAt: stamp(), log: [] })
    await write('leads/' + R.c, { id: R.c, name: 'חותם ' + R.run, phone: R.ph3, division: 'finance', ctype: 'רכב', stage: 'followup', createdAt: stamp(), log: [] })
  }, { a: ID('a'), b: ID('b'), c: ID('c'), ph: PH, ph3: PH3, run: RUN })
  await page.waitForFunction((id) => S.leads.has(id), ID('c'))
  await page.evaluate((id) => go('lead', id), ID('a'))
  await page.waitForSelector('main [data-wisepush="lead:' + ID('a') + '"]', { timeout: 15000 })
  await page.click('main [data-wisepush="lead:' + ID('a') + '"]')
  await page.waitForFunction((id) => (S.leads.get(id).wise || {}).status === 'sent', ID('a'), { timeout: 20000 })
  const g = sentFor(PH)
  assert(g.length === 1, 'נשלחה בקשה אחת ל-WISE')
  assert(g[0].token === 'e2e-wise' && /x-www-form-urlencoded/.test(g[0].ct), 'POST בטופס, המפתח בכותרת TOKEN')
  assert(g[0].body.name === 'דנה Cohen ' + RUN && g[0].body.email1 === 'dana' + RUN + '@example.com' && g[0].body.nameid === '012345678', 'השדות: name / phonenayad / email1 / nameid')
  await page.waitForSelector('main .pill.actual:has-text("ב-WISE")', { timeout: 10000 })
  assert(await page.evaluate((id) => (S.leads.get(id).log || []).some((e) => /נשלח ל-WISE/.test(e.text)), ID('a')), 'בכרטיס: "✓ ב-WISE" + שורה ביומן')

  step('לחיצה שנייה — לא נשלח פעמיים (באישור "שוב" — מתעניין נוסף)')
  const r2 = await page.evaluate(async (id) => fetch('/api/crm/wise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'lead', id }) }).then((r) => r.json()), ID('a'))
  assert(r2.status === 'dup' && sentFor(PH).length === 1, 'שליחה חוזרת בלי "שוב" — לא יצאה')

  step('בלי נייד — הסבר')
  const r3 = await page.evaluate(async (id) => fetch('/api/crm/wise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'lead', id }) }).then((r) => r.json()), ID('b'))
  assert(!r3.ok && /נייד/.test(r3.error), 'בלי נייד: ' + r3.error)

  step('מפתח שגוי — "לא נשלח" עם הסיבה, בלי ניסיון חוזר')
  reject = true
  await page.evaluate(async (R) => { await write('leads/' + R.id, { id: R.id, name: 'נדחה ' + R.run, phone: R.ph, division: 'finance', stage: 'new', createdAt: stamp(), log: [] }) }, { id: ID('d'), ph: PH2, run: RUN })
  await page.waitForFunction((id) => S.leads.has(id), ID('d'))
  const r4 = await page.evaluate(async (id) => fetch('/api/crm/wise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'lead', id }) }).then((r) => r.json()), ID('d'))
  assert(!r4.ok && r4.status === 'failed' && /מפתח|token/i.test(r4.error), 'נדחה: ' + r4.error)
  await page.waitForFunction((id) => (S.leads.get(id).wise || {}).status === 'failed', ID('d'))
  reject = false

  step('אוטומטי כברירת מחדל (דן 15/12: "רק ליד שחתם"): ליד שחתם → כרטיס לקוח → WISE')
  await page.evaluate(async () => { await write('settings/main', { wiseAuto: null }, 'update') })
  await page.evaluate(() => go('settings')); await page.waitForSelector('[data-wiseauto]')
  assert(await page.isChecked('[data-wiseauto]'), 'בהגדרות: "ליד שחתם — נשלח ל-WISE אוטומטית" מסומן בלי שנגעו בו')
  await page.evaluate((id) => go('lead', id), ID('c'))
  await page.waitForSelector('main [data-convert="' + ID('c') + '"]'); await page.click('main [data-convert="' + ID('c') + '"]')
  await page.waitForFunction((id) => { const c = live(S.clients).find((k) => k.leadId === id); return c && (c.wise || {}).status === 'sent' && c.wiseUpdated }, ID('c'), { timeout: 20000 })
  assert(sentFor(PH3).length === 1, 'הלקוח נשלח ל-WISE פעם אחת, ובכרטיס "עודכן בוואיז"')

  step('הלוואה מהירה (דן 28/12, ש1: "לעצור את ה-WISE להלוואות מהירות"): ליד פרטית שחתם → לא נשלח אוטומטית · ידני כן · המתג מחזיר')
  const PH5 = '0526' + T, PH6 = '0525' + T
  await page.evaluate(async (R) => {
    await write('settings/main', { wiseQuickSend: null }, 'update')
    await write('leads/' + R.e, { id: R.e, name: 'מהירה ' + R.run, phone: R.ph5, division: 'finance', ctype: 'פרטית', stage: 'followup', createdAt: stamp(), log: [] })
    await write('leads/' + R.f, { id: R.f, name: 'מהירה במתג ' + R.run, phone: R.ph6, division: 'finance', ctype: 'פרטית', stage: 'followup', createdAt: stamp(), log: [] })
  }, { e: ID('e'), f: ID('f'), ph5: PH5, ph6: PH6, run: RUN })
  await page.waitForFunction((id) => S.leads.has(id), ID('f'))
  await page.evaluate(() => go('settings')); await page.waitForSelector('[data-wisequick]')
  assert(!(await page.isChecked('[data-wisequick]')), 'בהגדרות: "גם הלוואה מהירה — נשלחת ל-WISE אוטומטית" כבוי כברירת מחדל')
  await page.evaluate((id) => go('lead', id), ID('e'))
  await page.waitForSelector('main [data-convert="' + ID('e') + '"]'); await page.click('main [data-convert="' + ID('e') + '"]')
  await page.waitForFunction((id) => live(S.clients).some((k) => k.leadId === id), ID('e'), { timeout: 20000 }); await page.waitForTimeout(2500)
  const ce = await page.evaluate((id) => { const c = live(S.clients).find((k) => k.leadId === id); return { id: c.id, pt: procType(c), wise: c.wise || null } }, ID('e'))
  assert(ce.pt === 'private' && !ce.wise && sentFor(PH5).length === 0, 'לקוח פרטית שנפתח מליד שחתם — לא נשלח ל-WISE ושום דבר לא נרשם בכרטיס')
  const sk = await page.evaluate((id) => fetch('/api/crm/wise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'client', id, auto: true }) }).then((r) => r.json()), ce.id)
  assert(sk.status === 'skipped' && sentFor(PH5).length === 0, 'גם בשרת: שליחה אוטומטית של הלוואה מהירה נעצרת (skipped), בלי שורה בתיבת היוצא')
  await page.evaluate((id) => go('client', id), ce.id)
  await page.waitForSelector('main [data-wisepush="client:' + ce.id + '"]', { state: 'attached', timeout: 15000 }); await page.evaluate((id) => document.querySelector('main [data-wisepush="client:' + id + '"]').click(), ce.id)
  await page.waitForFunction((id) => (S.clients.get(id).wise || {}).status === 'sent', ce.id, { timeout: 20000 })
  assert(sentFor(PH5).length === 1, '"↗ ל-WISE" ידני בכרטיס — עדיין שולח')
  await page.evaluate(() => go('settings')); await page.waitForSelector('[data-wisequick]'); await page.click('[data-wisequick]')
  await page.waitForFunction(() => S.settings.wiseQuickSend === true)
  await page.evaluate((id) => go('lead', id), ID('f'))
  await page.waitForSelector('main [data-convert="' + ID('f') + '"]'); await page.click('main [data-convert="' + ID('f') + '"]')
  await page.waitForFunction((id) => { const c = live(S.clients).find((k) => k.leadId === id); return c && (c.wise || {}).status === 'sent' }, ID('f'), { timeout: 20000 })
  assert(sentFor(PH6).length === 1, 'המתג דלוק — הלוואה מהירה נשלחת אוטומטית, פעם אחת')

  step('הגדרות: נשלחו בשבוע + 390px')
  await page.evaluate(() => { S.wiseSt = undefined; go('settings') }); await page.waitForSelector('#wiseCard table')
  assert(/נשלחו ל-WISE בשבוע האחרון:\s*\d+/.test(await page.textContent('#wiseCard')), 'מצב החיבור: מספר השליחות בשבוע')
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert(ov <= 2, 'בלי גלילה לרוחב (' + ov + 'px)')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await page.evaluate(async (R) => { await write('settings/main', { wiseAuto: R.auto, wiseQuickSend: R.quick }, 'update').catch(() => {})
    for (const k of ['a', 'b', 'c', 'd', 'e', 'f']) await write('leads/' + R.p + k + '-' + R.run, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const c of live(S.clients).filter((x) => String(x.leadId || '').startsWith(R.p))) await write('clients/' + c.id, { deletedAt: stamp() }, 'update').catch(() => {}) }, { auto: wiseAuto0, quick: wiseQuick0, p: 'e2ewise-', run: RUN }).catch(() => {})
  await b.close(); mock.close()
}
