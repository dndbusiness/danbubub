/**
 * הרשימה האדומה — ע7 (27/12, מאחורי המתג "🎨 מראה חדש"): בכרטיס ליד "מה היה בשיחה?" — 5 תוצאות (אין מענה · פולו אפ · מחכים לתשובה ·
 * חושב על זה · לא רלוונטי), כל השאר תחת "עוד מצבים" · אותם כפתורים בדיוק (אותו מספר, אותם מצבים) · לחיצה = אותו מצב כמו קודם
 * מתג כבוי = כמו קודם · נדל״ן כמו קודם · נתונים סינתטיים · 390 / 768 / 1280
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
const P = 'e2eco-' + RUN
let dan
try {
  dan = await open('dan', 'owner', 'דן'); const pg = dan.page
  await pg.evaluate(async (P) => { await write('leads/' + P, { id: P, name: 'בדיקת תוצאות שיחה ' + P.slice(-4), phone: '0500000' + String(Date.now()).slice(-3), division: 'finance', stage: 'new', source: 'manual', marketer: 'ידני', createdAt: stamp(), log: [] }, 'set') }, P)
  await pg.waitForFunction((P) => S.leads.get(P), P, { timeout: 15000 })
  ok(true, 'ליד סינתטי')
  const keys = () => pg.evaluate(() => [...document.querySelectorAll('[data-leadquick]')].map((b) => b.dataset.leadquick + '=' + b.textContent.trim()))
  const show = async (look) => { await pg.evaluate(([P, l]) => { S.settings.newLook = l; go('lead', P) }, [P, look]); await pg.waitForTimeout(600) }
  await show('off'); const K0 = await keys()
  ok(K0.length >= 10 && await pg.evaluate(() => !document.querySelector('.nlcall')), 'מתג כבוי: כל ' + K0.length + ' הכפתורים בשורה אחת כמו קודם')
  await show('dan'); const K1 = await keys()
  ok(JSON.stringify([...K0].sort()) === JSON.stringify([...K1].sort()), 'מראה חדש: אותם ' + K1.length + ' כפתורים בדיוק — שום מצב לא נמחק')
  const top = await pg.evaluate(() => [...document.querySelectorAll('.nlcall > .seg [data-leadquick]')].map((b) => b.dataset.leadquick))
  ok(JSON.stringify(top) === JSON.stringify(['noanswer', 'followup', 'fin_waiting', 'thinking', 'lost']), '"מה היה בשיחה?" — 5 תוצאות: ' + top.join(', '))
  const more = await pg.evaluate(() => { const d = document.querySelector('.nlcall details'); return { open: d && d.open, n: d ? d.querySelectorAll('[data-leadquick]').length : 0, lbl: d ? d.querySelector('summary').textContent : '' } })
  ok(more.open === false && more.n === K1.length - 5 && /עוד מצבים \(\d+\)/.test(more.lbl), 'השאר (' + more.n + ') תחת "' + more.lbl.trim() + '" — סגור')
  await pg.evaluate(() => document.querySelector('.nlcall [data-leadquick="thinking"]').click()); await pg.waitForFunction((P) => S.leads.get(P).stage === 'thinking', P, { timeout: 15000 }).catch(() => {})
  ok(await pg.evaluate((P) => S.leads.get(P).stage === 'thinking', P), 'לחיצה על "חושב על זה" = אותו מצב כמו קודם')
  await pg.evaluate(() => document.querySelector('#layer') && (document.querySelector('#layer').innerHTML = ''))
  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await pg.setViewportSize({ width: w, height: h }); await show('dan')
    ok(await pg.evaluate((w) => document.documentElement.scrollWidth <= w + 2 && !!document.querySelector('.nlcall'), w), w + 'px — בלי גלילה לרוחב')
    if (SHOTS) { await pg.evaluate(() => document.querySelector('.nlcall')?.scrollIntoView({ block: 'center' })); await pg.screenshot({ path: SHOTS + '/red-callout-' + w + '.png' }) }
  }
  ok(!dan.errs.length, 'בלי שגיאות ' + dan.errs.join(' | '))
} finally {
  if (dan) await dan.page.evaluate(async (P) => { S.settings.newLook = S.settings.newLook; await write('leads/' + P, { deletedAt: stamp() }, 'update').catch(() => {}) }, P).catch(() => {})
  await b.close()
}
