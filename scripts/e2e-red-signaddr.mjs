/**
 * הרשימה האדומה — ע27 (27/12): הלקוח ממלא ת״ז וכתובת בדף החתימה. נתונים סינתטיים בלבד.
 * קישור חדש → "כתובת מגורים" ממולאת מהתיק (החותם רואה ומתקן) · ריקה = "נא למלא כתובת מגורים" (גם בשרת) · חתימה → הכתובת נשמרת עם החתימה ובעמוד התיעוד
 * קישור שנשלח לפני השינוי (בלי @askAddr) — כמו קודם, בלי שדה כתובת · 390px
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
const RUN = Date.now().toString(36), C1 = 'e2esa-' + RUN
const cookie = () => { const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(), url: BASE }])
const page = await ctx.newPage(); await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || ''))
const sp = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), errs = []; sp.on('pageerror', (e) => errs.push(e.message))
const ADDR = 'רחוב הבדיקה 7, עיר לדוגמה'
const send = (name, n) => page.evaluate(async ([cid, name, ADDR, n]) => (await fetch('/api/sign', { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ clientDoc: cid + '-' + n, clientName: name, division: 'finance', title: 'מסמך בדיקה (E2E)', category: 'general', template: '<p>מסמך בדיקה אוטומטית בלבד.</p>', fields: {}, recipientKind: 'client',
    signers: [{ label: 'הלקוח', name, phone: '0500000004', requireOtp: false, verifyId: false, prefill: { name, idNumber: '000000018', address: ADDR } }] }) })).json(), [C1, name, ADDR, n])
const draw = async () => { await sp.locator('#cv').scrollIntoViewIfNeeded(); const pad = await sp.locator('#cv').boundingBox(); await sp.mouse.move(pad.x + 30, pad.y + pad.height / 2); await sp.mouse.down()
  for (let k = 0; k <= 30; k++) await sp.mouse.move(pad.x + 30 + k * 8, pad.y + pad.height / 2 - Math.sin(k / 3) * 20); await sp.mouse.up() }
const ids = []
try {
  const r1 = await send('בדיקת כתובת', 1); if (!r1.envelopeId) console.log(JSON.stringify(r1).slice(0, 300)); assert(r1.envelopeId && r1.links?.length === 1, 'נשלח לחתימה (קישור חדש)'); ids.push(r1.links[0].id)
  await sp.goto(r1.links[0].url.replace(/^https?:\/\/[^/]+/, BASE)); await sp.waitForSelector('#cv', { timeout: 15000 })
  assert(await sp.$('#addr') && await sp.inputValue('#addr') === ADDR && await sp.inputValue('#idn') === '000000018', 'בדף החתימה: ת״ז + "כתובת מגורים" ממולאות מהתיק')
  await sp.fill('#addr', ''); await draw(); await sp.check('#agree'); await sp.click('#go'); await sp.waitForTimeout(400)
  assert(/נא למלא כתובת מגורים/.test(await sp.textContent('#err')), 'כתובת ריקה — "נא למלא כתובת מגורים", לא נחתם')
  const api = await sp.evaluate(async (u) => (await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'בדיקת כתובת', idNumber: '000000018', signature: 'data:image/png;base64,' + 'A'.repeat(2000), agree: true, address: '' }) })).json(), '/api/s/' + encodeURIComponent(r1.links[0].url.split('/s/')[1]))
  assert(api.ok === false && (api.errors || []).includes('נא למלא כתובת מגורים'), 'גם בשרת: בלי כתובת — נדחה')
  await sp.fill('#addr', 'רחוב מתוקן 9, עיר לדוגמה'); await sp.click('#go'); await sp.waitForFunction(() => /נחתם|תודה/.test(document.body.innerText), null, { timeout: 30000 })
  const [row] = await sql`select status, fields->>'@address' as a from sign_requests where id = ${r1.links[0].id}`
  assert(row.status === 'signed' && row.a === 'רחוב מתוקן 9, עיר לדוגמה', 'נחתם — הכתובת שהחותם תיקן נשמרה עם החתימה')
  const audit = await page.evaluate(async (u) => (await fetch(u)).text(), '/s/print/' + r1.envelopeId + '?audit=1&k=' + createHmac('sha256', env.SIGN_SECRET || env.APP_PASSWORD || env.DATABASE_URL || 'harel-dev').update('sign-print:' + r1.envelopeId).digest('hex').slice(0, 32))
  assert(audit.includes('כתובת מגורים') && audit.includes('רחוב מתוקן 9'), 'בעמוד התיעוד: "כתובת מגורים (מולאה בדף החתימה)"')
  const r2 = await send('בדיקת קישור ישן', 2); ids.push(r2.links[0].id)
  await sql`update sign_requests set fields = fields - '@askAddr' where id = ${r2.links[0].id}`
  await sp.goto(r2.links[0].url.replace(/^https?:\/\/[^/]+/, BASE)); await sp.waitForSelector('#cv', { timeout: 15000 })
  assert(!(await sp.$('#addr')), 'קישור שנשלח לפני השינוי — בלי שדה כתובת, כמו קודם')
  await draw(); await sp.check('#agree'); await sp.click('#go'); await sp.waitForFunction(() => /נחתם|תודה/.test(document.body.innerText), null, { timeout: 30000 })
  const [row2] = await sql`select status from sign_requests where id = ${r2.links[0].id}`
  assert(row2.status === 'signed', 'וחותמים בו כמו קודם')
  assert(await sp.evaluate(() => document.documentElement.scrollWidth <= 392), '390px — בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות ' + errs.join(' | '))
} finally {
  if (ids.length) await sql`update sign_requests set deleted_at = now() where id in ${sql(ids)}`.catch(() => {})
  await sql.end(); await b.close()
}
