/**
 * API לקליטת לידים (דן 1/12). הגדרות ← "חיבור לידים (API)" ← צור מפתח (ספק סינתטי) → המפתח מוצג פעם אחת + הוראות לספק →
 * GET בדיקת חיבור · dry_run לא שומר · POST = ליד עם המקור / החברה / הקמפיין של החיבור (גם אם נשלח מקור אחר) · אותו טלפון שוב = כפול ·
 * פייסבוק field_data · כמה לידים יחד · "בדיקה" בכרטיס · ביטול מפתח → 401. נתונים סינתטיים; נמחק בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), T = String(Date.now()).slice(-6), NAME = 'ספק בדיקה ' + RUN, P1 = '0527' + T, P2 = '0528' + T, P3 = '0529' + T, P4 = '0526' + T
const api = (key, body, q = '', method = 'POST') => fetch(BASE + '/api/crm/inbound/leads' + q, { method, headers: { 'content-type': 'application/json', ...(key ? { 'x-api-key': key } : {}) }, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }).then(async (r) => ({ st: r.status, j: await r.json() }))

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let key = null, connId = null
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })

  step('הגדרות ← חיבור לידים ← צור מפתח')
  await page.evaluate(() => go('settings')); await page.waitForSelector('#leadApiCard [data-act="laCreate"]')
  assert((await page.locator('#leadApiCard').textContent()).includes('/api/crm/inbound/leads'), 'הכתובת בכרטיס')
  await page.fill('#laName', NAME); await page.selectOption('#laDiv', 'finance'); await page.fill('#laCamp', 'רכב דצמבר'); await page.selectOption('#laType', 'רכב')
  await page.click('[data-act="laCreate"]'); await page.waitForSelector('#laKey')
  key = await page.locator('#laKey').textContent(); connId = await page.evaluate(() => S.leadApiNew.conn.id)
  assert(/^hl_[\w-]{30,}$/.test(key), 'מפתח חדש מוצג פעם אחת')
  await page.click('[data-lacopy="doc"]'); const doc = await page.evaluate(() => navigator.clipboard.readText())
  assert(doc.includes(key) && doc.includes('x-api-key') && doc.includes('/api/crm/inbound/leads') && /phone — טלפון נייד/.test(doc), 'הוראות לספק הועתקו (כתובת, מפתח, שדות, דוגמה)')
  const list = await (await page.request.get(BASE + '/api/crm/lead-api')).json()
  assert(list.conns.some((c) => c.id === connId && c.prefix === key.slice(0, 7)) && !JSON.stringify(list).includes(key) && !JSON.stringify(list).includes('"hash"'), 'ברשימה — בלי המפתח ובלי הגיבוב')
  await page.click('[data-act="laDone"]')

  step('הספק: בדיקת חיבור · dry_run · ליד אמיתי')
  const g = await api(key, null, '', 'GET'); assert(g.st === 200 && g.j.connection === NAME, 'GET — החיבור מזוהה: ' + g.j.connection)
  assert((await api('hl_wrong', { name: 'x', phone: P1 })).st === 401, 'מפתח שגוי — 401')
  const dry = await api(key, { name: 'בדיקה', phone: P1 }, '?dry_run=1'); assert(dry.st === 200 && dry.j.dryRun && dry.j.lead.source === NAME, 'dry_run — מחזיר איך יישמר')
  assert(!(await page.evaluate((p) => live(S.leads).some((l) => l.phone === p), P1)), 'dry_run — לא נשמר')
  const r1 = await api(key, { name: 'יעל בדיקהAPI', phone: '+972 ' + P1.slice(1), source: 'מקור מזויף', 'יש רכב?': 'כן' })
  assert(r1.st === 201 && r1.j.ok && r1.j.id, 'ליד חדש — 201')
  await page.waitForFunction((id) => S.leads.has(id), r1.j.id, { timeout: 15000 })
  const L = await page.evaluate((id) => { const l = S.leads.get(id); return { name: l.name, phone: l.phone, platform: l.platform, division: l.division, campaign: l.campaign, ctype: l.ctype, assets: l.assets, ans: l.answers, conn: l.apiConn } }, r1.j.id)
  assert(L.name === 'יעל בדיקהAPI' && L.phone === P1 && L.platform === NAME && L.division === 'finance' && L.campaign === 'רכב דצמבר' && L.ctype === 'נכסים' && JSON.stringify(L.assets) === '["property","car"]' && L.ans['יש רכב?'] === 'כן' && L.conn === connId, 'בכרטיס: מקור החיבור (לא המזויף), חברה, קמפיין, סוג, תשובה ' + JSON.stringify(L))
  const again = await api(key, { name: 'יעל', phone: P1 }); assert(again.st === 200 && again.j.duplicate && again.j.id === r1.j.id, 'אותו טלפון שוב — כפול, אותו ליד')
  assert((await api(key, { name: 'בלי טלפון תקין', phone: '123' })).st === 400, 'טלפון לא תקין — 400')

  step('פייסבוק (field_data) · כמה לידים יחד')
  const fb = await api(key, { field_data: [{ name: 'full_name', values: ['רון פייסבוק'] }, { name: 'phone_number', values: ['972' + P2.slice(1)] }] })
  assert(fb.st === 201, 'טופס פייסבוק נקלט')
  const many = await api(key, { leads: [{ name: 'א ' + RUN, phone: P3 }, { name: 'ב ' + RUN, phone: P4 }] })
  assert(many.j.ok && many.j.results.length === 2 && many.j.results.every((x) => x.ok && x.id), 'שני לידים בבקשה אחת')

  step('בכרטיס: מונה, "בדיקה", ביטול')
  await page.evaluate(() => { S.leadApi = undefined; render() }); await page.waitForFunction((id) => S.leadApi && S.leadApi.conns && S.leadApi.conns.some((c) => c.id === id && c.count === 4), connId, { timeout: 10000 }); assert(true, '4 לידים נספרו לחיבור')
  await page.click('[data-latest="' + connId + '"]'); await page.waitForFunction(() => /כך ייכנס ליד/.test(document.querySelector('#leadApiCard').textContent))
  assert((await page.locator('#leadApiCard').textContent()).includes('מקור: ' + NAME), '"בדיקה" — איך ייכנס, בלי לשמור')
  page.once('dialog', (d) => d.accept()); await page.click('[data-larevoke="' + connId + '"]')
  await page.waitForFunction((id) => S.leadApi && S.leadApi.conns && !S.leadApi.conns.some((c) => c.id === id), connId, { timeout: 10000 })
  assert((await api(key, { name: 'אחרי ביטול', phone: P1 })).st === 401, 'אחרי ביטול — 401')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nAPI לקליטת לידים — הכל עבר ✓')
} finally {
  await page.evaluate(async (phones) => { for (const l of live(S.leads).filter((l) => phones.includes(l.phone))) await write('leads/' + l.id, { deletedAt: stamp() }, 'update').catch(() => {}) }, [P1, P2, P3, P4]).catch((e) => console.error('ניקוי:', e.message))
  if (connId) await page.request.post(BASE + '/api/crm/lead-api', { data: { action: 'revoke', id: connId } }).catch(() => {})
  await b.close()
}
