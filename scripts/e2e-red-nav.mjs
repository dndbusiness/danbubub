/**
 * הרשימה האדומה (27/12) — ע5 + הקוביות הישנות, מאחורי המתג "🎨 מראה חדש": בנייד פרייבט תחת "עוד" ולא בסרגל התחתון ·
 * הקוביות בראש לקוחות (לוח מעקב) ומשימות — שורה אחת דחוסה, אותם מספרים ואותה לחיצה לפירוט · "▦ ריבועים" מחזיר · כבוי = כמו קודם.
 * לא כותב שום רשומה. 390 / 768 / 1280
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const ok = (c, m) => { if (!c) { console.error('✗ ' + m); process.exitCode = 1 } else console.log('✓ ' + m) }
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const RUN = Date.now().toString(36)
const SHOTS = process.env.SHOTS || ''
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const open = async (k, r, l) => { const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' }); await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(k, r, l), url: BASE }])
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.addInitScript(([k, l]) => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: k, label: l })) }, [k, l])
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 }); return { page, errs } }
const { page, errs } = await open('dan', 'owner', 'דן')
const look0 = await page.evaluate(() => S.settings.newLook || 'off')
const setLook = (l) => page.evaluate((l) => { S.settings.newLook = l; S.f.sqBig = false; render() }, l) /* רק בזיכרון של הדף — לא נשמר */
const snap = () => page.evaluate(() => JSON.stringify([S.clients.size, S.tasks.size, S.leads.size, S.settings.newLook]))
try {
  const s0 = await page.evaluate(() => JSON.stringify([S.clients.size, S.tasks.size, S.leads.size]))
  await page.setViewportSize({ width: 390, height: 844 })
  const bar = () => page.evaluate(() => { const b = document.querySelector('nav.tabs [data-tab="private"]'); return { priv: !!b && getComputedStyle(b).display !== 'none' && !b.hidden, cls: document.body.classList.contains('bn-priv') } })
  await setLook('off'); await page.evaluate(() => go('day')); await page.waitForTimeout(400)
  const off = await bar()
  ok(off.cls && off.priv, 'מתג כבוי: פרייבט בסרגל התחתון כמו קודם')
  await setLook('dan'); await page.waitForTimeout(400)
  const on = await bar()
  ok(!on.cls && !on.priv, 'ע5 — מראה חדש: פרייבט לא בסרגל התחתון')
  await page.click('#tabMore'); await page.waitForTimeout(300)
  ok(await page.evaluate(() => { const b = document.querySelector('nav.tabs [data-tab="private"]'); return !!b && getComputedStyle(b).display !== 'none' }), 'ע5 — פרייבט תחת "עוד"')
  if (SHOTS) await page.screenshot({ path: SHOTS + '/red-more-390.png' })
  await page.evaluate(() => document.body.classList.remove('more-open'))
  for (const [tab, sel, attr] of [['clients', '[data-clboard]', 'clboard'], ['tasks', '.ttiles [data-taskbucket]', 'taskbucket']]) {
    await page.setViewportSize({ width: 1280, height: 900 })
    await setLook('off'); await page.evaluate((t) => { S.f.clientView = 'board'; go(t) }, tab); await page.waitForTimeout(500)
    const A = await page.evaluate((sel) => ({ sq: !!document.querySelector('.nlsq'), keys: [...document.querySelectorAll(sel)].slice(0, 6).map((b) => b.outerHTML.match(/data-[a-z]+="([^"]*)"/)[1] + ':' + b.querySelector('.v').textContent) }), sel)
    ok(!A.sq && A.keys.length >= 4, tab + ': מתג כבוי — הקוביות כמו קודם')
    await setLook('dan'); await page.waitForTimeout(500)
    const B = await page.evaluate((sel) => { const g = document.querySelector('.nlsq'); return { sq: !!g, h: g ? g.getBoundingClientRect().height : 0, keys: [...document.querySelectorAll(sel)].slice(0, 6).map((b) => b.outerHTML.match(/data-[a-z]+="([^"]*)"/)[1] + ':' + b.querySelector('.v').textContent) } }, sel)
    ok(B.sq && B.h < 120, tab + ': מראה חדש — שורה אחת דחוסה (' + Math.round(B.h) + 'px)')
    ok(JSON.stringify(A.keys) === JSON.stringify(B.keys), tab + ': אותם מספרים ואותה לחיצה לפירוט')
    if (SHOTS) await page.screenshot({ path: SHOTS + '/red-' + tab + '-1280.png' })
    await page.click('[data-act="sqBig"]'); await page.waitForTimeout(300)
    ok(await page.evaluate(() => !document.querySelector('.nlsq') && /בשורה אחת/.test(document.querySelector('[data-act="sqBig"]').textContent)), tab + ': "▦ ריבועים" מחזיר את הקוביות')
    await page.click('[data-act="sqBig"]'); await page.waitForTimeout(300)
    const html0 = await page.evaluate(() => document.querySelector('main').innerHTML)
    const first = await page.$(sel); await first.click(); await page.waitForTimeout(600)
    ok(await page.evaluate(([t, h0]) => document.querySelector('main').innerHTML !== h0 && (t === 'clients' || S.f.taskView === 'bucket'), [tab, html0]), tab + ': לחיצה על קובייה בשורה = הפירוט')
    for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
      await page.setViewportSize({ width: w, height: h }); await page.evaluate((t) => { S.f.clientView = 'board'; S.f.taskView = 'lanes'; go(t) }, tab); await page.waitForTimeout(400)
      ok(await page.evaluate((w) => document.documentElement.scrollWidth <= w + 2 && !!document.querySelector('.nlsq'), w), tab + ' ' + w + 'px — בלי גלילה לרוחב')
      if (SHOTS) await page.screenshot({ path: SHOTS + '/red-' + tab + '-' + w + '.png' })
    }
  }
  ok(await page.evaluate(() => JSON.stringify([S.clients.size, S.tasks.size, S.leads.size])) === s0, 'הצפייה לא הוסיפה ולא מחקה אף רשומה')
  ok(!errs.length, 'בלי שגיאות ' + errs.join(' | '))
} finally {
  await page.evaluate((l) => { S.settings.newLook = l }, look0).catch(() => {})
  await b.close()
}
