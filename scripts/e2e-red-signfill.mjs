/**
 * הרשימה האדומה — ע23 (27/12, מאחורי המתג "🎨 מראה חדש"): מייל, ת״ז וכתובת מהטופס החתום → כרטיס הלקוח, רק לשדה ריק ורק אחרי לחיצה. נתונים סינתטיים בלבד.
 * כבוי — אין · דלוק — "📝 פרטים מהטופס החתום": ת״ז + כתובת (ריקים בכרטיס) · מייל שכבר מלא — לא מוצע ולא נדרס · "הכנס" = שדה אחד · "הכנס הכל" · יומן
 * לפני לחיצה — הכרטיס לא השתנה · אחרי שהכל נכנס — הכרטיס נעלם · 390 / 1280
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import postgres from 'postgres'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const sql = postgres(process.env.DATABASE_URL || env.DATABASE_URL, { max: 1, onnotice: () => {} })
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), C1 = 'e2esf-' + RUN
const cookie = () => { const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' }); await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 })
const sp = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage()
let look0, ids = []
const open = async () => { await page.evaluate((C1) => { S.signFill = {}; S.f.sfHide = {}; go('client', C1) }, C1); await page.waitForTimeout(1500); await page.evaluate(() => render()); await page.waitForTimeout(300) }
try {
  look0 = await page.evaluate(() => S.settings.newLook || 'off')
  await page.evaluate(async (C1) => { await write('clients/' + C1, { id: C1, name: 'בדיקת מילוי מהטופס', phone: '0500000005', email: 'keep@example.com', idNumber: '', address: '', division: 'finance', status: 'open', stage: 'signed_collecting_docs', product: 'mortgage', resp: 'hadas', createdAt: stamp(), log: [] }, 'set') }, C1)
  await page.waitForFunction((C1) => S.clients.get(C1), C1, { timeout: 15000 })
  const r = await page.evaluate(async (C1) => (await fetch('/api/sign', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ clientDoc: C1, clientName: 'בדיקת מילוי מהטופס', division: 'finance', title: 'טופס בדיקה (E2E)', category: 'general', template: '<p>טופס בדיקה אוטומטית בלבד.</p>', fields: {}, recipientKind: 'client',
    signers: [{ label: 'הלקוח', name: 'בדיקת מילוי מהטופס', email: 'other@example.com', requireOtp: false, verifyId: false }] }) })).json(), C1)
  assert(r.envelopeId, 'נשלח לחתימה'); ids.push(r.links[0].id)
  await sql`update sign_requests set fields = fields || ${sql.json({ '@address': 'רחוב הבדיקה 3, עיר לדוגמה' })} where id = ${r.links[0].id} and status in ('sent', 'opened')` /* בלי ע27 בענף הזה — כמו שהחותם ממלא בדף */
  await sp.goto(r.links[0].url.replace(/^https?:\/\/[^/]+/, BASE)); await sp.waitForSelector('#cv', { timeout: 15000 })
  if (!(await sp.inputValue('#name'))) await sp.fill('#name', 'בדיקת מילוי מהטופס'); await sp.fill('#idn', '000000018'); if (await sp.$('#addr')) await sp.fill('#addr', 'רחוב הבדיקה 3, עיר לדוגמה')
  await sp.locator('#cv').scrollIntoViewIfNeeded(); const pad = await sp.locator('#cv').boundingBox(); await sp.mouse.move(pad.x + 30, pad.y + pad.height / 2); await sp.mouse.down()
  for (let k = 0; k <= 30; k++) await sp.mouse.move(pad.x + 30 + k * 8, pad.y + pad.height / 2 - Math.sin(k / 3) * 20); await sp.mouse.up()
  await sp.check('#agree'); await sp.click('#go'); await sp.waitForFunction(() => /נחתם|תודה/.test(document.body.innerText), null, { timeout: 30000 }).catch(async (e) => { console.log('ERR:', await sp.textContent('#err').catch(() => '?')); throw e })
  assert(true, 'החותם חתם עם ת״ז וכתובת')
  await page.evaluate(() => write('settings/main', { newLook: 'off' }, 'update')); await page.waitForFunction(() => (S.settings.newLook || 'off') === 'off', null, { timeout: 15000 })
  await open(); assert(!(await page.$('#signFill')), 'מתג כבוי — אין')
  await page.evaluate(() => write('settings/main', { newLook: 'dan' }, 'update')); await page.waitForFunction(() => S.settings.newLook === 'dan', null, { timeout: 15000 })
  await open()
  const t1 = await page.evaluate(() => document.querySelector('#signFill')?.textContent || '')
  assert(/ת״ז: 000000018/.test(t1) && /כתובת: רחוב הבדיקה 3/.test(t1), '"📝 פרטים מהטופס החתום": ת״ז + כתובת (ריקים בכרטיס)')
  assert(!/other@example/.test(t1), 'מייל שכבר מלא בכרטיס — לא מוצע')
  assert(await page.evaluate((C1) => { const c = S.clients.get(C1); return !c.idNumber && !c.address && c.email === 'keep@example.com' }, C1), 'לפני לחיצה — הכרטיס לא השתנה')
  await page.click('#signFill [data-sfill$="|idNumber"]'); await page.waitForFunction((C1) => S.clients.get(C1).idNumber === '000000018', C1, { timeout: 15000 })
  assert(await page.evaluate((C1) => !S.clients.get(C1).address, C1), '"הכנס" — רק הת״ז נכנסה')
  await page.waitForTimeout(300); await page.evaluate(() => render()); await page.waitForTimeout(200)
  const t2 = await page.evaluate(() => document.querySelector('#signFill')?.textContent || '')
  assert(!/ת״ז:/.test(t2) && /כתובת:/.test(t2), 'הת״ז כבר לא מוצעת, הכתובת עדיין כן')
  await page.click('#signFill [data-sfill$="|address"]'); await page.waitForFunction((C1) => S.clients.get(C1).address === 'רחוב הבדיקה 3, עיר לדוגמה', C1, { timeout: 15000 })
  await page.waitForTimeout(800)
  const c = await page.evaluate((C1) => { const c = S.clients.get(C1); return { email: c.email, log: (c.log || []).filter((l) => /מהטופס החתום/.test(l.text || '')).length } }, C1)
  assert(c.email === 'keep@example.com' && c.log === 2, 'המייל לא נדרס · נרשם ביומן')
  await page.evaluate(() => render()); await page.waitForTimeout(200)
  assert(!(await page.$('#signFill')), 'כשהכל נכנס — הכרטיס נעלם')
  for (const w of [390, 1280]) { await page.setViewportSize({ width: w, height: 900 }); await open(); assert(await page.evaluate((w) => document.documentElement.scrollWidth <= w + 2, w), w + 'px — בלי גלילה לרוחב') }
  assert(!errs.length, 'בלי שגיאות ' + errs.join(' | '))
} finally {
  await page.evaluate(async ([C1, l]) => { await write('settings/main', { newLook: l }, 'update').catch(() => {}); await write('clients/' + C1, { deletedAt: stamp() }, 'update').catch(() => {}) }, [C1, look0]).catch(() => {})
  if (ids.length) await sql`update sign_requests set deleted_at = now() where id in ${sql(ids)}`.catch(() => {})
  await sql.end(); await b.close()
}
