/**
 * דן 26/12: "להוריד לגמרי את פניות שירות מכל המסכים, הדוחות והמיילים" — הרשומות (tickets) נשמרות ורק לא מוצגות.
 * פנייה פתוחה + דחופה (סינתטית) → אין לשונית, אין בכרטיס הלקוח, אין ב"היום שלי", אין בדוח השבועי, אין בתקציר הבוקר, אין בהרשאות ·
 * הרשומה עדיין קיימת · הגדרות ← אוטומציות ← "🎫 פניות שירות" מראה כמה פתוחות ← "הצג" מחזיר הכל ← "הסתר" · 390px
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const ok = (c, m) => { if (!c) { console.error('✗ ' + m); process.exitCode = 1 } else console.log('✓ ' + m) }
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
const cookie = encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url'))
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie, url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const T = 'e2esvc' + Date.now().toString(36)
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 })
  const was = await page.evaluate(() => S.settings.serviceTickets)
  await page.evaluate(async (T) => {
    if (S.settings.serviceTickets) await write('settings/main', { serviceTickets: false }, 'update')
    await write('clients/' + T, { id: T, name: 'לקוח פניות ' + T, phone: '0501234987', division: 'finance', status: 'open', stage: 'signed', ownerId: S.me.id, resp: 'dan', log: [], createdAt: stamp() }, 'set')
    await write('tickets/' + T, { id: T, subject: 'פנייה דחופה ' + T, clientId: T, status: 'open', priority: 'urgent', ownerId: S.me.id, createdAt: addDays(today(), -2) + 'T09:00:00Z' }, 'set')
    await new Promise((r) => setTimeout(r, 1200))
  }, T)
  ok(await page.evaluate((T) => !!S.tickets.get(T), T), 'הפנייה נשמרה (הרשומה קיימת)')
  ok(await page.evaluate(() => document.querySelector('#tabs [data-tab="service"]').hidden), 'אין לשונית "פניות שירות"')
  await page.evaluate((T) => go('client', T), T); await page.waitForTimeout(600)
  const card = await page.textContent('main')
  ok(!/פניות שירות/.test(card) && !/פנייה דחופה/.test(card) && !/\+ פניית שירות/.test(card), 'כרטיס הלקוח — בלי פניות ובלי "+ פניית שירות"')
  await page.evaluate(() => { S.f.dayClassic = true; go('day') }); await page.waitForTimeout(600)
  ok(!/פניות שירות|פנייה דחופה/.test(await page.textContent('main')), '"היום שלי" — בלי פניות')
  await page.evaluate(() => { S.f.dayClassic = false; go('home') }); await page.waitForTimeout(600)
  ok(!/פנייה דחופה|פניות פתוחות/.test(await page.textContent('main')), 'לוח בקרה — בלי פניות')
  ok(await page.evaluate(() => { const ws = weekStart(today()), r = periodReport(ws, addDays(ws, 6)); return !/פניות שירות/.test(reportBody(r, ws, addDays(ws, 6))) }), 'הדוח השבועי — בלי פניות')
  ok(await page.evaluate(() => { const m = morningMail(S.me.id, today()); return !/פניות שירות|פנייה דחופה/.test(m.subject + m.html) }), 'תקציר הבוקר במייל — בלי פניות')
  await page.evaluate(() => go('settings')); await page.waitForTimeout(800)
  const st = await page.textContent('main')
  ok(/🎫 פניות שירות/.test(st) && /פתוחות/.test(st) && /מוסתר/.test(st), 'הגדרות ← "🎫 פניות שירות — מוסתר" + כמה פתוחות')
  await page.click('[data-act="svcToggle"]'); await page.waitForFunction(() => svcOn() && !document.querySelector('#tabs [data-tab="service"]').hidden, null, { timeout: 15000 }).catch(() => {})
  ok(await page.evaluate(() => !document.querySelector('#tabs [data-tab="service"]').hidden && svcOn()), '"הצג" — הלשונית חוזרת')
  await page.evaluate(() => go('service')); await page.waitForFunction(() => /פנייה דחופה/.test(document.querySelector('main').textContent), null, { timeout: 10000 }).catch(() => {})
  ok(/פנייה דחופה/.test(await page.textContent('main')), 'מסך הפניות — הפנייה שם, לא נמחקה')
  await page.evaluate(() => go('settings')); await page.waitForTimeout(600)
  await page.waitForSelector('[data-act="svcToggle"]'); await page.click('[data-act="svcToggle"]'); await page.waitForFunction(() => !svcOn() && document.querySelector('#tabs [data-tab="service"]').hidden, null, { timeout: 15000 }).catch(() => {})
  ok(await page.evaluate(() => document.querySelector('#tabs [data-tab="service"]').hidden && !svcOn()), '"הסתר" — מוסתר שוב')
  await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(300)
  ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, '390px')
  ok(!errs.length, 'בלי שגיאות ' + errs.join(' | '))
  await page.evaluate(async ([T, was]) => { await write('tickets/' + T, { deletedAt: stamp() }, 'update'); await write('clients/' + T, { deletedAt: stamp() }, 'update'); if (was) await write('settings/main', { serviceTickets: true }, 'update') }, [T, was])
} finally { await b.close() }
console.log(process.exitCode ? '\nנכשל' : '\n✓ הכל עבר')
