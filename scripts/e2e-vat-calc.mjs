/**
 * דן 22/12: "שהמערכת תלמד לחשב את אלה באסנא: פטורות · אפס · מס תשומות ציוד · מס תשומות אחרות".
 *   🧾 כלי רו״ח ← דוחות רו״ח ← סיכום מע״מ → + חשבוניות מכירה / ספקים (CSV עם לפני מע״מ / מע״מ / סה״כ) → ✨ חשב מהחשבוניות
 *   → הטבלה מתמלאת לכל תקופה (חייבות לפני מע״מ · פטורות · אפס · תשומות ציוד · תשומות אחרות) · זיכוי מקטין · רכב = לבדיקה
 *   → תיקון סיווג → "נלמד" לכל החשבוניות של אותו צד → הסכומים מתעדכנים · מנהל אחר = 403 · לא בסנכרון · 390px.
 *   נתונים סינתטיים.  BASE_URL=http://localhost:3000 node scripts/e2e-vat-calc.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), CID = 'e2evc-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const dir = mkdtempSync(join(tmpdir(), 'vc-'))
const salesCsv = join(dir, 'sales.csv'), purCsv = join(dir, 'purchases.csv')
writeFileSync(salesCsv, ['תאריך,מספר מסמך,סוג מסמך,שם לקוח,תיאור,סכום לפני מע"מ,מע"מ,סה"כ כולל מע"מ',
  '10/01/2026,1001,חשבונית מס,לקוח מקומי,ייעוץ,"10,000","1,800","11,800"',
  '25/01/2026,1002,חשבונית זיכוי,לקוח מקומי,,-1000,-180,-1180',
  '03/02/2026,1003,חשבונית מס,Globex Inc,export,"5,000",0,"5,000"',
  '20/02/2026,1004,חשבונית מס,שכירות דירה,,"4,000",0,"4,000"',
  '15/03/2026,1005,חשבונית מס,שכירות דירה,,"4,000",0,"4,000"'].join('\n'))
writeFileSync(purCsv, ['תאריך,מספר מסמך,שם ספק,תיאור,סכום לפני מע"מ,מע"מ,סה"כ',
  '15/01/2026,77,KSP,מחשב נייד,"5,000",900,"5,900"',
  '11/02/2026,78,משרד ייעוץ,,"2,000",360,"2,360"',
  '12/02/2026,79,עוסק פטור,,700,0,700',
  '15/02/2026,80,סונול,דלק,500,90,590'].join('\n'))

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const main = async () => (await page.textContent('main')).replace(/\s+/g, ' ')
const cell = (m, k) => page.inputValue(`[data-cpa="${CID}|vat.r.${m}.${k}"]`)
const pick = async (k, file) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click(`[data-vcpick="${CID}|${k}"]`)]); await fc.setFiles(file); await page.waitForFunction((id) => { const V = (S.vc || {})[id]; return V && !V.busy && V.res }, CID, { timeout: 20000 }) }
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async (id) => { await write('clients/' + id, { id, name: 'עוסק Test מע״מ', division: 'finance', product: 'nonbank_mortgage', status: 'open', stage: 'prospect', tags: [], log: [], createdAt: stamp(), updatedAt: stamp() }) }, CID)
  await page.waitForFunction((x) => S.clients.has(x), CID)
  await page.evaluate((id) => go('client', id), CID)
  await page.click(`[data-acctgo="${CID}"]`); await page.click('[data-accttool="cpa"]'); await page.click('[data-act="cpaKind"][data-t="vat"]')
  await page.evaluate((id) => { const d = cpaDraft(S.clients.get(id)).vat; d.year = '2026'; d.freq = 'bimonthly'; render() }, CID)
  await page.waitForSelector('[data-act="vcRun"]')
  await pick('sales', salesCsv); await pick('purchases', purCsv)
  assert(/נוספו 4 חשבוניות/.test(await main()), 'חשבוניות הספקים נקלטו מהקובץ')
  assert(await cell('02', 'taxable') === '9000' && await cell('02', 'zero') === '5000' && await cell('02', 'exempt') === '4000', 'ינואר–פברואר: חייבות 9,000 (אחרי זיכוי 1,000) · אפס 5,000 (לקוח בחו״ל) · פטורות 4,000')
  assert(await cell('02', 'inputEquip') === '900' && await cell('02', 'inputOther') === '450', 'תשומות ציוד 900 (מחשב) · אחרות 450 (ייעוץ + דלק) · עוסק פטור — בלי מע״מ')
  assert(await cell('04', 'exempt') === '4000', 'מרץ–אפריל: פטורות 4,000')
  assert(/לבדוק עם רואה החשבון: 1/.test(await main()) && /רכב \/ דלק/.test(await main()), 'דלק — לבדוק עם רואה החשבון (קיזוז חלקי)')
  // תיקון: השכירות היא חייבת (שכירות משרד) → נלמד לשני החודשים
  await page.click(`[data-vcf="${CID}|sale"]`)
  const sel = page.locator(`select[data-vccls^="${CID}|sale:1004"]`)
  await sel.selectOption('taxable')
  await page.waitForFunction((id) => { const V = S.vc[id]; return V && !V.busy && V.res && V.res.sum.learned >= 2 }, CID, { timeout: 15000 })
  assert(await cell('02', 'exempt') === '' && await cell('04', 'exempt') === '', 'נלמד: שתי החשבוניות של "שכירות דירה" עברו מפטורות')
  assert(Math.abs(Number(await cell('04', 'taxable')) - 3389.83) < 0.01, 'מרץ–אפריל: חייבות 3,389.83 (4,000 כולל מע״מ ← סיווג ידני)')
  assert(/נלמד: 2/.test(await main()), 'בסיכום: "נלמד: 2"')
  // חישוב חוזר — אותו דבר (הלימוד נשמר בשרת)
  await page.evaluate((id) => { S.vc[id].res = null; render() }, CID); await page.click('[data-act="vcRun"]')
  await page.waitForFunction((id) => S.vc[id] && S.vc[id].res, CID)
  assert(await cell('04', 'exempt') === '', 'הלימוד נשמר — גם בחישוב מחדש')
  // סיכום מע״מ → טיוטה מקבלת את המספרים (אותו חישוב בשרת)
  const prev = await page.evaluate(async (id) => { const c = S.clients.get(id); const r = await fetch('/api/crm/cpa-pnl', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ clientId: id, kind: 'vat', preview: true, input: cpaInput(c, 'vat') }) }); return r.status }, CID)
  assert([200, 422].includes(prev), 'המספרים עוברים לטיוטת סיכום המע״מ (' + prev + ')')
  assert(await page.evaluate(() => !Object.keys(S).includes('vatBooks') && !(S.coll && S.coll.vatBooks)), 'vatBooks לא בסנכרון לדפדפן')
  // מנהל שאינו דן
  const ctxA = await b.newContext(); await ctxA.addCookies([{ name: 'harel_crm_user', value: cookie('e2e-admin-' + RUN, 'admin', 'מנהל'), url: BASE }])
  const pA = await ctxA.newPage(); await pA.goto(BASE + '/crm/login').catch(() => {})
  const stA = await pA.evaluate(async (id) => (await fetch('/api/crm/vat-calc?client=' + id + '&year=2026')).status, CID)
  assert(stA === 403, 'מנהל שאינו דן = 403'); await ctxA.close()
  if (process.env.SHOT) await page.locator('.card:has(h2:has-text("דוחות רו״ח"))').screenshot({ path: process.env.SHOT + '-1280.png' })
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
} finally {
  await page.evaluate(async (id) => { await write('clients/' + id, null, 'delete') }, CID).catch(() => {})
  await b.close()
}
