/**
 * דן 15/12 (צילום מהנייד: "טוען…" בלי סוף): שגיאה בציור מסך → "המסך הזה לא נטען" + רענן, ונרשם ביומן השרת (/api/crm/client-log)
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-render-guard.mjs
 */
import { chromium, devices } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
try {
  const ctx = await b.newContext({ ...devices['iPhone 13'], timezoneId: 'Asia/Jerusalem' })
  await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
  const page = await ctx.newPage(), logs = []
  page.on('request', (r) => { if (r.url().includes('/api/crm/client-log')) logs.push(r.postData()) })
  await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.waitForFunction(() => !/^\s*טוען…\s*$/.test(document.querySelector('main').textContent), null, { timeout: 15000 })
  assert(true, 'טעינה רגילה — המסך מוצג')
  await page.evaluate(() => { window.vDay = () => { throw new Error('בדיקה: תקלה בציור') }; go('day') })
  await page.waitForSelector('main .notice.bad:has-text("המסך הזה לא נטען")', { timeout: 10000 })
  assert(/בדיקה: תקלה בציור/.test(await page.textContent('main')), 'תקלה בציור → "המסך הזה לא נטען" + הסיבה, לא "טוען…"')
  assert(await page.isVisible('main button:has-text("רענן")') && await page.isVisible('main [data-tab="leads"]'), 'כפתור רענן + מעבר למסך אחר')
  await page.waitForTimeout(800)
  assert(logs.length >= 1, 'נשלח ליומן השרת (/api/crm/client-log)')
  await page.click('main [data-tab="leads"]'); await page.waitForFunction(() => S.view.tab === 'leads')
  assert(!(await page.textContent('main')).includes('המסך הזה לא נטען'), 'מסך אחר נטען כרגיל')
  console.log('\n✓ הכל עבר')
} finally { await b.close() }
