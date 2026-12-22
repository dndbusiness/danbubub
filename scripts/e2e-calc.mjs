/**
 * דן 22/12: 🧮 מחשבונים בכרטיס לקוח — שכר ברוטו → נטו (מס לפי מדרגות, נקודות, ב״ל, בריאות, פנסיה) · עצמאי · מע״מ ·
 *   משכנתא: תמהיל → החזר לכל מסלול, בדיקות בנק ישראל (שליש קבועה, שני שלישים משתנה, 30 שנה, אחוז מימון, יחס החזר), הכנסה מוכרת, כושר החזר ·
 *   📊 רווח והפסד (רו״ח): בלי פרטי רואה החשבון — אי אפשר לשלוח · 390px. נתונים סינתטיים.
 *   BASE_URL=http://localhost:3000 node scripts/e2e-calc.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), CID = 'e2ecalc-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const main = async () => (await page.textContent('main')).replace(/\s+/g, ' ')
const fill = async (k, v) => { await page.fill(`[data-fc="${CID}|${k}"]`, String(v)) }
const run = async () => { await page.evaluate((id) => { const st = S.fc && S.fc[id]; if (st) st.res[st.tab] = null }, CID); await page.click('[data-act="fcRun"]'); await page.waitForFunction((id) => { const st = S.fc && S.fc[id]; return st && st.res[st.tab] }, CID) }
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async (id) => { await write('clients/' + id, { id, name: 'לקוח מחשבון Test', division: 'finance', product: 'nonbank_mortgage', status: 'open', stage: 'prospect', tags: [], log: [], createdAt: stamp(), updatedAt: stamp() }) }, CID)
  await page.waitForFunction((x) => S.clients.has(x), CID)
  await page.evaluate((id) => go('client', id), CID)
  assert(!(await page.$(`[data-ctool="${CID}|fcalc"]`)), 'המחשבונים לא בכרטיס הלקוח — במסך "כלי רו״ח" (דן 22/12)')
  await page.click(`[data-acctgo="${CID}"]`); await page.click('[data-accttool="calc"]'); await page.waitForSelector('[data-act="fcRun"]')
  await fill('gross', '10,000'); await run()
  let t = await main()
  assert(/נטו\s*8,412\.14/.test(t), 'שכר 10,000 ברוטו → נטו 8,412.14')
  assert(/מס הכנסה\s*−365\.10/.test(t) && /ביטוח לאומי\s*−251\.69/.test(t) && /מס בריאות\s*−371\.07/.test(t), 'פירוק: מס 365.10 · ב״ל 251.69 · בריאות 371.07')
  assert(/84,120 × 10% = 8,412\.00/.test(t), 'drill-down: המדרגות')
  await page.click('[data-act="fcTab"][data-t="self"]'); await fill('profit', 120000); await run(); t = await main()
  assert(/נטו לשנה\s*101,367\.51/.test(t), 'עצמאי 120,000 → נטו 101,367.51')
  await page.click('[data-act="fcTab"][data-t="vat"]'); await fill('sales', 118000); await fill('purchases', 59000); await page.check(`[data-fc="${CID}|incl"]`); await run(); t = await main()
  assert(/לתשלום\s*9,000\.00/.test(t), 'מע״מ כולל: 118,000 / 59,000 → 9,000 לתשלום')
  await page.click('[data-act="fcTab"][data-t="mortgage"]')
  await fill('propertyValue', 1200000); await page.selectOption(`[data-fc="${CID}|buyer"]`, 'investor'); await fill('incSalary', 9000)
  await fill('prime_a', 900000); await fill('prime_r', 5.5); await fill('prime_y', 32); await fill('fixed_linked_a', 100000); await fill('fixed_linked_r', 4)
  await run(); t = await main()
  assert(/ריבית קבועה 10% — פחות משליש/.test(t) && /ריבית משתנה 90% — מעל שני שלישים/.test(t) && /תקופה 32 שנה — מעל 30/.test(t), 'תמהיל שגוי: שליש קבועה / שני שלישים / 30 שנה')
  assert(/אחוז מימון 83% — מעל 50% \(דירה נוספת/.test(t) && /יחס החזר \d+% — מעל 50%/.test(t), 'אחוז מימון למשקיע + יחס החזר')
  await fill('prime_a', 400000); await fill('prime_y', 30); await fill('fixed_linked_a', 0); await fill('fixed_unlinked_a', 400000); await fill('fixed_unlinked_r', 5)
  await fill('var5_linked_a', 200000); await fill('var5_linked_r', 4); await fill('var5_linked_y', 25); await fill('propertyValue', 1500000)
  await page.selectOption(`[data-fc="${CID}|buyer"]`, 'single'); await fill('incSalary', 20000); await fill('incRent', 4000); await run(); t = await main()
  const ck = await page.evaluate((id) => S.fc[id].res.mortgage.mix.checks.map((x) => x.ok), CID);
  assert(/✓ ריבית קבועה 40%/.test(t) && /✓ אחוז מימון 67% — עד 75%/.test(t) && ck.every((x) => x === true), 'תמהיל תקין: כל הבדיקות ✓')
  assert(/שכירות.{0,25}3,200\.00/.test(t) && /סה״כ מוכרת\s*23,200\.00/.test(t), 'הכנסה מוכרת: שכירות 80%')
  assert(/ביחס החזר 40%/.test(t) && /ביחס החזר 50%/.test(t), 'כושר החזר 40% / 50%')
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: false })
  await page.click('[data-accttool="cpa"]'); await page.waitForSelector('[data-act="cpaSend"]')
  assert(await page.isDisabled('[data-act="cpaSend"]') && /אין רואי חשבון במערכת|חסרים פרטי רואה החשבון/.test(await main()), 'רווח והפסד: בלי פרטי רואה החשבון — אי אפשר לשלוח')
  await page.click('[data-accttool="calc"]')
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs[0] : ''))
} finally {
  await page.evaluate(async (id) => { try { await write('clients/' + id, { deletedAt: stamp() }, 'update') } catch {} }, CID).catch(() => {})
  await b.close()
}
