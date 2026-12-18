/**
 * 💼 יתרות מחוץ לבנק (דן 18/12: "דשבורד יתרה דרך חברה אחרת — אני אזין שם יתרה, וכל פעם שאני משלם דרך חברה אחרת / מזומן
 *   זה ירד משם, כמו מצב עו״ש"): לוח בקרה ← 💼 → הזן יתרה 50,000 → "+ תשלום מכאן" (הוצאה 1,000 + מע״מ = 1,180 יורד) →
 *   מקדמה במזומן (paidVia) נספרת במזומן לבד · תנועה בבנק לא יורדת · הכנסה לקופה מוסיפה · הפקדה · "כמו דף עו״ש" עם יתרה רצה ולחיצה לתנועה ·
 *   עדכן יתרה → מתחיל מחדש · תנועה לפני היתרה לא נספרת · 390px. נתונים סינתטיים.
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-wallets.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), ID = (k) => 'e2ewal-' + k + '-' + RUN
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const TX = { adv: ID('adv'), bank: ID('bank'), inc: ID('inc'), old: ID('old') }
let saved = null, made = []
const bal = (id) => page.evaluate((id) => { const w = walletList().find((x) => x.id === id), st = w && walletState(w); return st ? st.balance : null }, id)
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  saved = await page.evaluate(() => S.settings.wallets || null)
  await page.evaluate(async () => { await write('settings/main', { wallets: [] }, 'update'); go('home') })
  await page.waitForSelector('#walletCard [data-walset="other"]')
  assert((await page.textContent('#walletCard')).includes('דרך חברה אחרת') && (await page.textContent('#walletCard')).includes('מזומן'), 'לוח בקרה: 💼 יתרות מחוץ לבנק — "דרך חברה אחרת" ו"מזומן", עוד לא הוזנה יתרה')
  /* תנועה ישנה (לפני היתרה) — לא נספרת */
  await page.evaluate(async (TX) => { await write('transactions/' + TX.old, { id: TX.old, division: 'finance', nature: 'expense', deductible: true, wallet: 'other', counterparty: 'ישן בדיקה', date: addDays(today(), -3), net: -500, gross: -590, createdAt: stamp() }) }, TX)
  await page.click('#walletCard [data-walset="other"]'); await page.fill('#dform [name="amount"]', '50000'); await page.click('#dsave')
  await page.waitForFunction(() => { const w = walletList().find((x) => x.id === 'other'); return w && w.opening })
  assert(await bal('other') === 50000, 'הזן יתרה 50,000 → היתרה 50,000 (תשלום מלפני היתרה לא נספר)')
  /* + תשלום מכאן → טופס התנועה עם "שולם דרך" מסומן */
  await page.click('#walletCard [data-walpay="other"]'); await page.waitForSelector('#dform [name="wallet"]')
  assert(await page.inputValue('#dform [name="wallet"]') === 'other', '"+ תשלום מכאן" → בטופס התנועה "שולם / התקבל דרך" = דרך חברה אחרת')
  await page.fill('#dform [name="amount"]', '1000'); await page.fill('#dform [name="counterparty"]', 'Google Ads בדיקה'); await page.click('#dsave')
  await page.waitForFunction(() => live(S.transactions).some((t) => t.wallet === 'other' && t.counterparty === 'Google Ads בדיקה'))
  made = await page.evaluate(() => live(S.transactions).filter((t) => t.counterparty === 'Google Ads בדיקה').map((t) => t.id))
  assert(await bal('other') === 48820, 'הוצאה 1,000 + מע״מ דרך החברה האחרת → יורד 1,180 → 48,820')
  /* מזומן: מקדמה עם "מזומן" באמצעי התשלום נספרת לבד; בנק לא; הכנסה במזומן מוסיפה; הפקדה */
  await page.evaluate(async () => { await walletSave('cash', { opening: { amount: 10000, date: today(), at: stamp() } }) })
  await page.waitForTimeout(30)
  await page.evaluate(async (TX) => {
    await write('transactions/' + TX.adv, { id: TX.adv, division: 'finance', nature: 'advance', counterparty: 'ניסים', description: 'מקדמה בדיקה', paidVia: 'מזומן', date: today(), net: -2500, gross: -2500, createdAt: stamp() })
    await write('transactions/' + TX.bank, { id: TX.bank, division: 'finance', nature: 'expense', deductible: true, counterparty: 'בנק בדיקה', date: today(), net: -700, gross: -826, createdAt: stamp() })
    await write('transactions/' + TX.inc, { id: TX.inc, division: 'finance', nature: 'income', wallet: 'cash', counterparty: 'לקוח מזומן בדיקה', date: today(), net: 1000, gross: 1180, createdAt: stamp() })
  }, TX)
  await page.waitForFunction((id) => S.transactions.has(id), TX.inc)
  assert(await bal('cash') === 8680, 'מזומן 10,000: מקדמה במזומן −2,500 (זוהתה לבד) · הכנסה למזומן +1,180 · הוצאה מהבנק לא נוגעת → 8,680')
  await page.evaluate(() => render()); await page.click('#walletCard [data-waldep="cash"]'); await page.fill('#dform [name="amount"]', '320'); await page.fill('#dform [name="note"]', 'משיכה מכספומט'); await page.click('#dsave')
  await page.waitForFunction(() => (walletList().find((x) => x.id === 'cash').moves || []).length === 1)
  assert(await bal('cash') === 9000, '+ הפקדה 320 → 9,000')
  await page.evaluate(() => render()); await page.click('#walletCard [data-walopen="cash"]')
  const tbl = await page.textContent('#walletCard table')
  assert(/יתרה שהוזנה/.test(tbl) && /מקדמה לניסים/.test(tbl) && /הפקדה/.test(tbl) && /9,000/.test(tbl), '"כמו דף עו״ש": יתרה שהוזנה → כל שורה עם היתרה אחריה')
  await page.click(`#walletCard [data-edittx="${TX.adv}"]`); await page.waitForSelector('#dform [name="wallet"]')
  assert(await page.inputValue('#dform [name="wallet"]') === 'cash', 'לחיצה על שורה → התנועה, "שולם דרך" = מזומן'); await page.evaluate(() => { $('layer').innerHTML = '' })
  /* עדכן יתרה — מתחיל מחדש מהיתרה החדשה */
  await page.click('#walletCard [data-walset="other"]'); await page.fill('#dform [name="amount"]', '40000'); await page.click('#dsave')
  await page.waitForFunction(() => walletList().find((x) => x.id === 'other').opening.amount === 40000)
  assert(await bal('other') === 40000, 'עדכן יתרה 40,000 → מכאן והלאה (התשלום הקודם כבר בתוך היתרה)')
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await page.evaluate(async ([ids, saved]) => { for (const id of ids) await write('transactions/' + id, { deletedAt: stamp() }, 'update').catch(() => {}); await write('settings/main', { wallets: saved }, 'update').catch(() => {}) }, [[...Object.values(TX), ...made], saved]).catch(() => {})
  await b.close()
}
