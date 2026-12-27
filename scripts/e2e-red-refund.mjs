/**
 * הרשימה האדומה — ע11 (27/12): "↩ הוחזר" בהוצאה ישירה — מה מימנו ללקוח ומה חזר. נתונים סינתטיים בלבד.
 * הוצאה ישירה 1,000 על לקוח → "↩ הוחזר" בכרטיס → 600 → "↩ הוחזר 600" · יותר מההוצאה = נדחה · השכ״ט / נגבה / הוצאות / פתוח של הלקוח
 * וההתחשבנות (ledgerData) — זהים לפני ואחרי · כספים ← "↩ מה מימנו ללקוחות ומה חזר": 1,000 / 600 / 400 → לחיצה = הלקוח · 390 / 768 / 1280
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
const P = 'e2erf-' + RUN
let dan
try {
  dan = await open('dan', 'owner', 'דן'); const pg = dan.page
  await pg.evaluate(async (P) => {
    await write('clients/' + P, { id: P, name: 'בדיקת הוחזר ' + P.slice(-4) + ' Appraiser Ltd', division: 'finance', status: 'open', stage: 'appraisal', fee: 8000, product: 'mortgage', createdAt: stamp(), log: [] }, 'set')
    await write('transactions/' + P + '-x', withVat({ id: P + '-x', date: today(), nature: 'expense', net: -1000, vatMode: 'exempt', vatRate: S.settings.vatRate, clientId: P, counterparty: 'שמאי בדיקה', category: 'שמאות', division: 'finance', deductible: true, caseNo: 1, review: 'ok', description: 'שמאות', createdAt: stamp(), source: 'crm' }), 'set')
    await write('transactions/' + P + '-i', withVat({ id: P + '-i', date: today(), nature: 'income', net: 3000, vatMode: 'exempt', vatRate: S.settings.vatRate, clientId: P, counterparty: 'לקוח', division: 'finance', caseNo: 1, review: 'ok', createdAt: stamp(), source: 'crm' }), 'set')
  }, P)
  await pg.waitForFunction((P) => S.transactions.get(P + '-x') && S.transactions.get(P + '-i'), P, { timeout: 20000 })
  ok(true, 'נתונים סינתטיים: לקוח (שכ״ט 8,000), הוצאה ישירה 1,000, תקבול 3,000')
  const money0 = await pg.evaluate((P) => { const m = clientMoney(S.clients.get(P)); const L = ledgerData(); return JSON.stringify([m.fee, m.collected, m.direct, m.open, L.got, L.dir, L.open, L.ok]) }, P)
  await pg.evaluate((P) => go('client', P), P); await pg.waitForTimeout(700)
  ok(await pg.evaluate(() => !!document.querySelector('[data-txrefund]') && !document.querySelector('.pill')?.textContent.includes('↩ הוחזר')), 'בכרטיס: "↩ הוחזר" ליד ההוצאה הישירה · מתחיל ריק')
  ok(await pg.evaluate((P) => document.querySelectorAll('[data-txrefund]').length === 1 && document.querySelector('[data-txrefund]').dataset.txrefund === P + '-x', P), 'רק בהוצאה הישירה — לא בתקבול')
  await pg.evaluate(() => document.querySelector('[data-txrefund]').click()); await pg.waitForTimeout(300)
  await pg.fill('#dform [name="amount"]', '1500'); await pg.click('#dsave'); await pg.waitForTimeout(500)
  ok(await pg.evaluate(() => /יותר מההוצאה/.test(document.querySelector('#derr').textContent)), 'יותר מההוצאה (1,500 מתוך 1,000) — נדחה')
  await pg.fill('#dform [name="amount"]', '600'); await pg.click('#dsave')
  await pg.waitForFunction((P) => (S.transactions.get(P + '-x').refund || {}).amount === 600, P, { timeout: 15000 }); await pg.waitForTimeout(600)
  const tx = await pg.evaluate((P) => S.transactions.get(P + '-x'), P)
  ok(tx.net === -1000 && tx.refund.amount === 600 && !!tx.refund.date, 'נשמר: הוחזר 600 — ההוצאה עצמה (1,000) לא השתנתה')
  ok(await pg.evaluate(() => [...document.querySelectorAll('.pill')].some((p) => /↩ הוחזר 600/.test(p.textContent))), 'בכרטיס: "↩ הוחזר 600"')
  await pg.waitForFunction((P) => (S.clients.get(P).log || []).some((e) => /↩ הוחזר/.test(e.text || '')), P, { timeout: 10000 }).catch(() => {})
  ok(await pg.evaluate((P) => (S.clients.get(P).log || []).some((e) => /↩ הוחזר 600/.test(e.text || '')), P), 'נרשם ביומן הלקוח')
  const money1 = await pg.evaluate((P) => { const m = clientMoney(S.clients.get(P)); const L = ledgerData(); return JSON.stringify([m.fee, m.collected, m.direct, m.open, L.got, L.dir, L.open, L.ok]) }, P)
  ok(money0 === money1, 'שכ״ט / נגבה / הוצאות / פתוח של הלקוח והתחשבנות — זהים לפני ואחרי (' + money1 + ')')
  await pg.evaluate(() => { S.f.rfShow = 'all'; S.f.rfOpen = true; S.f.money = 'settle'; go('money') }); await pg.waitForTimeout(800)
  const R = await pg.evaluate((P) => { const c = document.querySelector('#refundCard'); const tr = c && [...c.querySelectorAll('tbody tr')].find((r) => r.querySelector('[data-client="' + P + '"]')); return { card: !!c, row: tr ? tr.textContent : '' } }, P)
  ok(R.card && /1,000/.test(R.row) && /600/.test(R.row) && /400/.test(R.row), 'כספים ← התחשבנות ← "↩ מה מימנו ללקוחות ומה חזר": הוצאה 1,000 · חזר 600 · לא חזר 400')
  await pg.click('#refundCard [data-client="' + P + '"]'); await pg.waitForTimeout(600)
  ok(await pg.evaluate((P) => S.view.tab === 'client' && S.view.clientId === P, P), 'לחיצה על הלקוח = כרטיס הלקוח')
  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await pg.setViewportSize({ width: w, height: h }); await pg.evaluate(() => { S.f.rfOpen = true; S.f.money = 'settle'; go('money') }); await pg.waitForTimeout(600)
    await pg.evaluate(() => document.querySelector('#refundCard')?.scrollIntoView())
    ok(await pg.evaluate((w) => document.documentElement.scrollWidth <= w + 2 && !!document.querySelector('#refundCard'), w), w + 'px — בלי גלילה לרוחב')
    if (SHOTS) await pg.screenshot({ path: SHOTS + '/red-refund-' + w + '.png' })
  }
  ok(!dan.errs.length, 'בלי שגיאות ' + dan.errs.join(' | '))
} finally {
  if (dan) await dan.page.evaluate(async (P) => { for (const p of ['transactions/' + P + '-x', 'transactions/' + P + '-i', 'clients/' + P]) await write(p, { deletedAt: stamp() }, 'update').catch(() => {}) }, P).catch(() => {})
  await b.close()
}
