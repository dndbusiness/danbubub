/**
 * הרשימה האדומה (27/12): "עסקה חדשה" גם לניסים (שותף) ולהדס — בתיק שהסתיים / בוטל. נתונים סינתטיים בלבד.
 * ניסים רואה "+ עסקה חדשה ללקוח" → מאשר → העסקה הקודמת בהיסטוריה (אותו snapshot כמו אצל דן), עסקה מס׳ 2 פתוחה · הדס — כמו קודם
 * תיק פתוח — אין כפתור · מוקד (רמי) — אין כפתור · הנתונים של העסקה הקודמת לא נמחקים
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
const P = 'e2end-' + RUN
let dan, nis
try {
  dan = await open('dan', 'owner', 'דן')
  await dan.page.evaluate(async (P) => {
    await write('clients/' + P, { id: P, name: 'בדיקת עסקה חדשה ' + P.slice(-4), division: 'finance', status: 'won', stage: 'completed', approval: 'finished', fee: 5000, product: 'private', resp: 'nissim', createdAt: stamp(), log: [] }, 'set')
    await write('clients/' + P + '-o', { id: P + '-o', name: 'בדיקת עסקה פתוחה ' + P.slice(-4), division: 'finance', status: 'open', stage: 'prospect', product: 'private', resp: 'nissim', createdAt: stamp(), log: [] }, 'set')
  }, P)
  ok(true, 'נתונים סינתטיים: תיק שהסתיים (שכ״ט 5,000) ותיק פתוח')
  nis = await open('nissim', 'partner', 'ניסים')
  await nis.page.waitForFunction((P) => S.clients.get(P) && S.clients.get(P + '-o'), P, { timeout: 30000 })
  const card = async (pg, id) => { await pg.evaluate((id) => go('client', id), id); await pg.waitForTimeout(700); return pg.evaluate(() => !!document.querySelector('[data-act="newDeal"]')) }
  ok(await card(nis.page, P), 'ניסים: "+ עסקה חדשה ללקוח" בתיק שהסתיים')
  ok(!(await card(nis.page, P + '-o')), 'ניסים: בתיק פתוח — אין כפתור (כמו אצל דן)')
  await card(nis.page, P); await nis.page.evaluate(() => document.querySelector('[data-act="newDeal"]').click()); await nis.page.waitForTimeout(400)
  await nis.page.click('#dsave'); await nis.page.waitForFunction((P) => (S.clients.get(P).caseNo || 1) === 2, P, { timeout: 15000 })
  await nis.page.waitForFunction((P) => (S.clients.get(P).log || []).some((e) => /עסקה 1 נסגרה/.test(e.text || '')), P, { timeout: 15000 }).catch(() => {})
  const c = await nis.page.evaluate((P) => S.clients.get(P), P)
  ok(c.status === 'open' && c.stage === 'prospect' && (c.history || []).length === 1 && c.history[0].fee === 5000 && c.history[0].status === 'won', 'נפתחה עסקה 2 · העסקה הקודמת בהיסטוריה עם השכ״ט והסטטוס')
  ok((c.log || []).some((e) => /עסקה 1 נסגרה/.test(e.text || '')), 'נרשם ביומן הלקוח')
  const had = await open('hadas', 'admin', 'הדס')
  await had.page.evaluate(async (P) => { await write('clients/' + P + '-o', { status: 'won' }, 'update') }, P).catch(() => {})
  await had.page.waitForFunction((P) => S.clients.get(P + '-o') && S.clients.get(P + '-o').status === 'won', P, { timeout: 15000 }).catch(() => {})
  ok(await card(had.page, P + '-o'), 'הדס: "+ עסקה חדשה ללקוח" — כמו קודם')
  const rami = await open('rami', 'center', 'רמי')
  ok(await rami.page.evaluate(() => typeof canNewDeal === 'function' && !canNewDeal()), 'מוקד (רמי): אין עסקה חדשה')
  ok(!nis.errs.length && !dan.errs.length, 'בלי שגיאות ' + [...nis.errs, ...dan.errs].join(' | '))
} finally {
  if (dan) await dan.page.evaluate(async (P) => { for (const id of [P, P + '-o']) await write('clients/' + id, { deletedAt: stamp() }, 'update').catch(() => {}) }, P).catch(() => {})
  await b.close()
}
