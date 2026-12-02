/**
 * ליד מספק → סיווג + "הכר את הלקוח" + מה אפשר להציע (דן 2/12). נתונים סינתטיים; נמחק בסוף. CHROMIUM=<נתיב>
 *   חיבור חדש (בלי סוג) → dry_run מחזיר את השדות שזוהו, בלי לשמור → POST בטופס רגיל (בלי JSON) של ליד משכנתא →
 *   הליד מסווג "נכסים" + "הכר את הלקוח" מלא (סכום, שווי, מטרה, הכנסה, BDI) + מלל לכל השאר → כרטיס הליד: "מה אפשר להציע" (גופים) →
 *   הטופס: "מולא מהליד של…" → ליד רכב בלי גוף (רק כתובת) → "רכב" + גופים לרכב → פורמט הספק עם המפתח בתוך ה-POST → ליד שני לאותו טלפון לא דורס את הטופס
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), T = String(Date.now()).slice(-6), NAME = 'ספק סיווג ' + RUN, P1 = '0524' + T, P2 = '0525' + T
const form = (key, fields, q = '') => fetch(BASE + '/api/crm/inbound/leads?key=' + encodeURIComponent(key) + q, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() }).then(async (r) => ({ st: r.status, j: await r.json() }))

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let key = null, connId = null
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  step('חיבור חדש — בלי סוג ובלי קמפיין')
  await page.evaluate(() => go('settings')); await page.waitForSelector('#leadApiCard [data-act="laCreate"]')
  await page.fill('#laName', NAME); await page.selectOption('#laDiv', 'finance'); await page.click('[data-act="laCreate"]'); await page.waitForSelector('#laKey')
  key = await page.locator('#laKey').textContent(); connId = await page.evaluate(() => S.leadApiNew.conn.id); await page.click('[data-act="laDone"]')

  const M = { name: 'רונית סיווג', phone: P1, campaign: 'משכנתא לכל מטרה', 'סכום מבוקש': '400 אלף', 'שווי הנכס': '2.4M', 'מטרת ההלוואה': 'איחוד הלוואות', 'גיל': '45', 'הכנסה חודשית': '18,000', 'תעסוקה': 'שכירה', 'BDI': 'תקין', 'סך חובות': '150K', 'שעה נוחה': 'אחרי 17:00' }
  step('dry_run — מה יזוהה, בלי לשמור')
  const d = await form(key, M, '&dry_run=1')
  assert(d.st === 200 && d.j.dryRun && d.j.lead.ctype === 'נכסים' && d.j.intake.kind === 'property' && d.j.intake.filled['request.amount'] === 400000 && d.j.intake.filled['property.value'] === 2400000 && d.j.intake.filled['credit.bdi'] === 'good', 'dry_run: נכסים + השדות שזוהו')

  step('POST בטופס רגיל (בלי JSON)')
  const r1 = await form(key, M)
  assert(r1.st === 201 && r1.j.id, 'ליד נכנס: 201')
  const L1 = r1.j.id
  await page.waitForFunction((id) => S.leads.get(id) && S.intakes.get(id), L1, { timeout: 30000 })
  const st = await page.evaluate((id) => { const l = S.leads.get(id), x = S.intakes.get(id); return { ctype: l.ctype, log: l.log[0].text, x } }, L1)
  assert(st.ctype === 'נכסים' && /סווג: נכס( |$)/.test(st.log) && /8 שדות/.test(st.log), 'הליד מסווג "נכסים" + ביומן כמה שדות מולאו')
  assert(st.x.request.amount === 400000 && st.x.request.purpose === 'consolidation' && st.x.property.value === 2400000 && st.x.borrowers[0].income === 18000 && st.x.borrowers[0].emp === 'salaried' && st.x.borrowers[0].name === 'רונית סיווג' && st.x.credit.bdi === 'good' && st.x.balLoans === 150000, '"הכר את הלקוח" מלא: סכום, מטרה, שווי, הכנסה, תעסוקה, BDI, חובות')
  assert(/• שעה נוחה: אחרי 17:00/.test(st.x.freeText) && st.x.fromSupplier.source === NAME, 'מה שלא זוהה — במלל של השיחה, עם המקור')

  step('כרטיס הליד → "מה אפשר להציע"')
  await page.evaluate((id) => go('lead', id), L1); await page.waitForSelector('text=מה אפשר להציע')
  const card = await page.locator('section.card', { hasText: 'מה אפשר להציע' }).textContent()
  const top = await page.evaluate((id) => leadOffer(S.leads.get(id)).items, L1)
  assert(top.length >= 1 && top.every((n) => card.includes(n)) && card.includes('מולא אוטומטית מהליד של ' + NAME) && card.includes('נכס / משכנתא'), 'גופים מתאימים: ' + top.join(' · '))

  step('"הכר את הלקוח" — מה מולא מהספק')
  await page.click('section.card:has-text("מה אפשר להציע") [data-intake]'); await page.waitForSelector('#ikFree')
  const note = await page.locator('.notice', { hasText: 'מולא מהליד של' }).textContent()
  assert(note.includes('סכום מבוקש: 400,000') && note.includes('דירוג BDI: תקין') && note.includes('לאמת בשיחה'), 'הודעה: השדות שמולאו + לאמת בשיחה')
  assert((await page.inputValue('#ikFree')).includes('שעה נוחה'), 'המלל מוכן ל"Claude — מלא את השדות"')

  step('ליד רכב — בלי גוף, הכל בכתובת')
  const q = new URLSearchParams({ name: 'אבי רכב', phone: P2, campaign: 'הלוואה כנגד רכב', 'דגם': 'טויוטה קורולה', 'שנת ייצור': '2019', 'סכום': '60,000' }).toString()
  const r2 = await fetch(BASE + '/api/crm/inbound/leads?key=' + encodeURIComponent(key) + '&' + q, { method: 'POST' }).then(async (r) => ({ st: r.status, j: await r.json() }))
  assert(r2.st === 201, 'ליד רכב נכנס: 201')
  await page.waitForFunction((id) => S.leads.get(id) && S.intakes.get(id), r2.j.id, { timeout: 30000 })
  const car = await page.evaluate((id) => ({ ctype: S.leads.get(id).ctype, x: S.intakes.get(id), o: leadOffer(S.leads.get(id)) }), r2.j.id)
  assert(car.ctype === 'רכב' && car.x.kind === 'car' && car.x.car.maker === 'טויוטה קורולה' && car.x.car.year === 2019 && car.x.car.amount === 60000, 'רכב: יצרן, שנה, סכום')
  assert(car.o.kind === 'car' && car.o.items.includes('מימון ישיר') && !!car.o.verdict, 'מה להציע לרכב: ' + car.o.verdict + ' · ' + car.o.items.join(' · '))

  step('פורמט הספק (דן 2/12) — המפתח בתוך ה-POST, בלי כותרת ובלי ?key=')
  const P3 = '0523' + T
  const r4 = await fetch(BASE + '/api/crm/inbound/leads', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ key, 'שם מלא': 'לקוחה פורמט', phone: P3, 'איזור בארץ': 'עיר בדיקה', 'בחר גיל': '42', 'הכנסה חודשית': '15000', 'סכום מבוקש': '40000', 'מטרת ההלוואה': 'אירוע',
    'יש לך נכסים?': 'דירה', 'מוגבל בבנק?': 'לא מוגבל', 'תיקים בהוצל"פ': 'אין תיקים', 'האם קבלת סירוב מהבנק': 'כן', 'הכנסה של בן/בת הזוג': '9000', 'סכום ההלוואות נספות': '25000', 'האם יש רכב': 'קיים',
    'הערות נכסים': 'דירה בשווי מוערך של כ1,900,000 עם משכנתא', 'מעוניין בהחזר מס?': 'כן', 'מעוניין בתיקון BDI?': 'כן' }).toString() }).then(async (r) => ({ st: r.status, j: await r.json() }))
  assert(r4.st === 201, 'מפתח בגוף ה-POST: 201')
  assert((await fetch(BASE + '/api/crm/inbound/leads', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'key=hl_wrong&name=x&phone=0520000000' })).status === 401, 'מפתח שגוי בגוף: 401')
  await page.waitForFunction((id) => S.leads.get(id) && S.intakes.get(id), r4.j.id, { timeout: 30000 })
  const f4 = await page.evaluate((id) => ({ l: S.leads.get(id), x: S.intakes.get(id) }), r4.j.id)
  assert(f4.l.ctype === 'נכסים' && JSON.stringify(f4.l.assets) === '["property","car"]' && f4.l.assetsLabel === 'נכס + רכב' && /סווג: נכס \+ רכב/.test(f4.l.log[0].text), 'דירה + "האם יש רכב: קיים" → סיווג "נכס + רכב" (הטופס: נכס)')
  assert(f4.l.name === 'לקוחה פורמט' && f4.l.city === 'עיר בדיקה' && f4.l.ctype === 'נכסים' && !JSON.stringify(f4.l).includes(key) && !JSON.stringify(f4.x).includes(key), 'שם, עיר, נכסים — והמפתח לא נשמר')
  assert(f4.x.borrowers[0].age === 42 && f4.x.borrowers[1].income === 9000 && f4.x.property.type === 'apartment' && f4.x.property.value === 1900000 && f4.x.track === 'nonbank' && f4.x.balLoans === 25000 && f4.x.credit.restricted === false, 'גיל, בן/בת זוג, דירה + שווי מההערות, סירוב בנק → חוץ-בנקאי, חובות')
  await page.evaluate((id) => go('lead', id), r4.j.id); await page.waitForSelector('text=הלקוח ביקש גם')
  assert((await page.locator('section.card', { hasText: 'מה אפשר להציע' }).textContent()).includes('החזר מס · תיקון BDI'), 'בכרטיס: "הלקוח ביקש גם: החזר מס · תיקון BDI"')
  assert((await page.locator('table.kv').textContent()).includes('נכס + רכב'), 'בכרטיס הליד: סוג "נכס + רכב"')
  await page.evaluate(() => { S.f.leadView = 'list'; S.f.leadSt = 'all'; S.f.leadWhen = ''; S.f.leadType = 'רכב'; go('leads') }); await page.waitForSelector('[data-lead="' + r4.j.id + '"]', { timeout: 10000 })
  assert((await page.locator('[data-lead="' + r4.j.id + '"]').textContent()).includes('נכס + רכב'), 'בסינון "רכב" — גם הליד עם נכס + רכב, עם התווית')
  await page.evaluate(() => { S.f.leadType = '+'; render() }); await page.waitForSelector('[data-lead="' + r4.j.id + '"]', { timeout: 10000 })
  assert(!(await page.locator('[data-lead="' + L1 + '"]').count()), 'סינון "כמה סוגים" — רק לידים עם יותר מסוג אחד')
  await page.evaluate(() => { S.f.leadType = ''; render() })

  step('אותו ליד שוב תוך 10 דקות — כפול, הטופס לא נדרס')
  const r3 = await form(key, { ...M, 'סכום מבוקש': '999,000' })
  assert(r3.j.duplicate && (await page.evaluate((id) => S.intakes.get(id).request.amount, L1)) === 400000, 'כפול: "הכר את הלקוח" נשאר')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nליד מספק → סיווג + הכר את הלקוח — הכל עבר ✓')
} finally {
  await page.evaluate(async (phones) => { for (const l of live(S.leads).filter((l) => phones.includes(l.phone))) { await write('leads/' + l.id, { deletedAt: stamp() }, 'update').catch(() => {}); if (S.intakes.get(l.id)) await write('intakes/' + l.id, { deletedAt: stamp() }, 'update').catch(() => {}) } }, [P1, P2, '0523' + T]).catch((e) => console.error('ניקוי:', e.message))
  if (connId) await page.request.post(BASE + '/api/crm/lead-api', { data: { action: 'revoke', id: connId } }).catch(() => {})
  await b.close()
}
