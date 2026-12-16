/**
 * דן 16/12: גופי מימון ← "סכום הבקשות" — אופציה בלי כפילויות: כל לקוח פעם אחת בסכום ההגשה (לקוח שהוגש ל-3 גופים נספר פעם אחת)
 *   נתונים סינתטיים.  BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-lend-uniq.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), ID = (k) => 'e2elu-' + k + '-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })); localStorage.removeItem('harel-lenduniq') })
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  const before = await page.evaluate(() => lenderTotals(lenderStats()))
  await page.evaluate(async (R) => {
    const base = { division: 'finance', product: 'nonbank_mortgage', status: 'open', stage: 'submitted', approval: 'pending', tags: [], log: [], createdAt: stamp(), updatedAt: stamp() }
    await write('clients/' + R.a, { id: R.a, name: 'שלושה גופים ' + R.run, baseAmount: 1000000, submissions: [{ bank: 'גוף א ' + R.run, status: 'submitted' }, { bank: 'גוף ב ' + R.run, status: 'submitted' }, { bank: 'גוף ג ' + R.run, status: 'approved' }], ...base })
    await write('clients/' + R.b, { id: R.b, name: 'גוף אחד ' + R.run, baseAmount: 500000, submissions: [{ bank: 'גוף א ' + R.run, status: 'executed', amount: 480000 }], ...base })
  }, { a: ID('a'), b: ID('b'), run: RUN })
  await page.waitForFunction((x) => S.clients.has(x), ID('b'))
  const after = await page.evaluate(() => lenderTotals(lenderStats()))
  assert(after.reqAll - before.reqAll === 3500000, 'כל ההגשות: 3 × 1,000,000 + 500,000 = 3,500,000')
  assert(after.reqUniq - before.reqUniq === 1500000, 'כל לקוח פעם אחת: 1,000,000 + 500,000 = 1,500,000')
  assert(after.subsAll - before.subsAll === 4 && after.clients - before.clients === 2, '4 הגשות · 2 לקוחות')
  await page.evaluate(() => go('lenders')); await page.waitForSelector('[data-lenduniq="1"]')
  await page.click('[data-lenduniq="1"]'); await page.waitForSelector('[data-lenduniq="1"][aria-pressed="true"]')
  const t = (await page.textContent('main')).replace(/\s+/g, ' ')
  assert(/סכום הבקשות — בלי כפילויות/.test(t) && /לקוחות שהוגשו/.test(t) && /עם כפילויות:/.test(t), 'במסך: "סכום הבקשות — בלי כפילויות" + "לקוחות שהוגשו" + הסכום עם הכפילויות לידו')
  assert(await page.evaluate(() => localStorage.getItem('harel-lenduniq')) === '1', 'הבחירה נשמרת')
  await page.click('[data-lenduniq="0"]'); await page.waitForSelector('[data-lenduniq="0"][aria-pressed="true"]')
  assert(/בלי כפילויות:/.test((await page.textContent('main')).replace(/\s+/g, ' ')), '"כל ההגשות" — ולידו הסכום בלי כפילויות')
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await page.evaluate(async (ids) => { for (const id of ids) await write('clients/' + id, { deletedAt: stamp() }, 'update').catch(() => {}) }, [ID('a'), ID('b')]).catch(() => {})
  await b.close()
}
