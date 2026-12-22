/**
 * דן 22/12: 🏦 התאמה לבנק ללקוח — כרטיס לקוח ← "🏦 התאמה לבנק" → דף בנק (CSV) + חשבוניות מכירה (קובץ) + ספקים (הדבקה)
 *   → מותאם / לא צריך חשבונית (עמלה, ביטוח לאומי, אשראי) / חסרה (יצא בלי חשבונית ספק, נכנס בלי חשבונית מכירה) → סימון ידני גובר
 *   → חיבור לחשבונית · העתקת בקשת אסמכתאות · הוספת חשבוניות פותרת חסרה · השמירה בשרת בלבד (לא בסנכרון) · עובד בלי הרשאת לקוחות = 403 · 390px.
 *   נתונים סינתטיים.  BASE_URL=http://localhost:3000 node scripts/e2e-client-recon.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), CID = 'e2erc-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const dir = mkdtempSync(join(tmpdir(), 'rc-'))
const bankCsv = join(dir, 'bank.csv'), salesCsv = join(dir, 'sales.csv')
writeFileSync(bankCsv, [
  'תאריך,תיאור הפעולה,חובה,זכות,יתרה',
  '05/03/2026,העברה Acme Tech,,11800,21800',
  '08/03/2026,ספק משרדי בעמ,2360,,19440',
  '10/03/2026,עמלת פעולה,12.50,,19427.50',
  '12/03/2026,תשלום לספק לא מוכר,5900,,13527.50',
  '15/03/2026,הפקדה,,3000,16527.50',
  '16/03/2026,ביטוח לאומי,1500,,15027.50',
  '20/03/2026,ישראכרט,4100,,10927.50',
].join('\n'))
writeFileSync(salesCsv, ['תאריך מסמך,מספר מסמך,שם לקוח,סה"כ כולל מע"מ', '20/02/2026,1001,Acme Tech,"11,800"', '25/03/2026,1002,לקוח אחר,4720'].join('\n'))

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const main = async () => (await page.textContent('main')).replace(/\s+/g, ' ')
const cur = () => page.evaluate((id) => (S.rc[id] || {}).cur, CID)
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async (id) => { await write('clients/' + id, { id, name: 'ישראל לקוח Test', division: 'finance', product: 'nonbank_mortgage', status: 'open', stage: 'prospect', tags: [], log: [], createdAt: stamp(), updatedAt: stamp() }) }, CID)
  await page.waitForFunction((x) => S.clients.has(x), CID)
  await page.evaluate((id) => go('client', id), CID)
  assert(!(await page.$(`[data-ctool="${CID}|recon"]`)) && !(await page.$(`[data-ctool="${CID}|cpapnl"]`)), 'הכלים לא בכרטיס הלקוח — רק "🧾 כלי רו״ח ↗"')
  await page.click(`[data-acctgo="${CID}"]`); await page.click('[data-accttool="recon"]'); await page.waitForSelector('[data-act="rcRun"]')
  assert(await page.evaluate(() => !document.querySelector('#tabs [data-tab="acct"]').hidden && S.view.tab === 'acct'), 'מסך נפרד "כלי רו״ח" בתפריט, ללקוח שנבחר')
  assert(await page.isDisabled('[data-act="rcRun"]'), 'בלי דף בנק — אי אפשר להתאים')
  const pick = async (k, file) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click(`[data-rcpick="${CID}|${k}"]`)]); await page.evaluate(() => render()); await fc.setFiles(file); await page.waitForFunction(([id, k]) => S.rc[id].files[k], [CID, k]) }
  await pick('bank', bankCsv); await pick('sales', salesCsv)
  assert(/bank\.csv/.test(await main()) && /sales\.csv/.test(await main()), 'הקבצים נשמרים גם כשהמסך מתרענן בזמן הבחירה')
  await page.click('summary:has-text("להדביק")'); await page.fill(`[data-rctext="${CID}|purchasesText"]`, '01/03/2026 ; 77 ; ספק משרדי ; 2,360\n02/03/2026 ; 78 ; ספק בלי תשלום ; 900')
  await page.click('[data-act="rcRun"]'); await page.waitForFunction((id) => S.rc[id] && S.rc[id].cur && !S.rc[id].busy, CID, { timeout: 20000 })
  let v = await cur(), s = v.result.sum
  assert(s.rows === 7 && s.matched === 2 && s.exempt === 3 && s.missing === 2, 'מותאמות 2 · לא צריך 3 (עמלה, ביטוח לאומי, ישראכרט) · חסרות 2')
  assert(s.missingOut === 5900 && s.missingIn === 3000 && s.vatAtRisk === 900, 'יצא בלי חשבונית ספק 5,900 (מע״מ בסיכון 900) · נכנס בלי חשבונית 3,000')
  assert(v.bank.balanceMatches === true && /היתרה בדף מסתדרת/.test(await main()), 'היתרה בדף מסתדרת')
  const t = await main()
  assert(/תשלום לספק לא מוכר/.test(t) && /הפקדה/.test(t) && !/העברה Acme Tech/.test(t), 'ברירת המחדל: רק החסרות')
  assert(v.requestText.includes('שלום ישראל') && v.requestText.includes('12/03 — תשלום לספק לא מוכר — 5,900 ₪'), 'נוסח בקשת האסמכתאות ללקוח')
  // סימון ידני: הפקדה = הלוואת בעלים
  page.once('dialog', (d) => d.accept('הלוואת בעלים'))
  const dep = v.result.rows.find((r) => r.description === 'הפקדה').ref
  await page.click(`[data-act="rcRow"][data-t="exempt"][data-ref="${dep}"]`)
  await page.waitForFunction((id) => S.rc[id].cur.result.sum.missing === 1, CID)
  v = await cur(); assert(v.result.rows.find((r) => r.ref === dep).exemptReason === 'הלוואת בעלים', 'סימון ידני "לא צריך" עם הסיבה נשמר')
  // חיבור לחשבונית הספק שנשארה פתוחה (900 ≠ 5,900 — ידני)
  const out = v.result.rows.find((r) => r.description === 'תשלום לספק לא מוכר').ref, p78 = v.invoices.find((i) => i.number === '78').id
  await page.selectOption(`[data-rclink="${CID}|${out}"]`, p78)
  await page.waitForFunction((id) => S.rc[id].cur.result.sum.missing === 0, CID)
  assert(/לכל התנועות יש חשבונית או שלא צריך/.test(await main()), 'חיבור ידני לחשבונית → אין חסרות')
  // ביטול: "נתק" מחזיר לחסרה
  await page.click('[data-act="rcFilter"][data-t="all"]'); await page.click(`[data-act="rcRow"][data-t="unlink"][data-ref="${out}"]`)
  await page.waitForFunction((id) => S.rc[id].cur.result.sum.missing === 1, CID)
  assert(true, 'נתק → חזר לחסרה')
  // הוספת חשבונית ספק מתאימה → נפתר אוטומטית
  assert(await page.isVisible(`[data-rctext="${CID}|purchasesText"]`), 'אזור ההדבקה נשאר פתוח אחרי רענון המסך')
  await page.fill(`[data-rctext="${CID}|purchasesText"]`, '10/03/2026 ; 79 ; ספק חדש ; 5,900')
  await page.click('[data-act="rcAdd"]'); await page.waitForFunction((id) => S.rc[id].cur && S.rc[id].cur.invoices.length === 5 && !S.rc[id].busy, CID, { timeout: 20000 })
  v = await cur(); assert(v.result.sum.missing === 0 && v.result.rows.find((r) => r.ref === out).status === 'matched', 'הוספת חשבונית 5,900 → התאמה אוטומטית')
  // שמירה בשרת בלבד
  const inSync = await page.evaluate(async () => { const r = await (await fetch('/api/crm/sync?after=0')).json(); return (r.changes || []).some((c) => c.coll === 'clientRecon') })
  assert(!inSync, 'clientRecon לא נשלח בסנכרון לדפדפן')
  const list = await page.evaluate(async (id) => (await (await fetch('/api/crm/client-recon?client=' + id)).json()).recons, CID)
  assert(list.length === 1 && list[0].sum.missing === 0, 'ההתאמה נשמרה וחוזרת מהשרת')
  // מנהל (לא דן) — המסך מוסתר והשרת דוחה את שלושת הכלים
  const ctxA = await b.newContext(); await ctxA.addCookies([{ name: 'harel_crm_user', value: cookie('e2e-admin-' + RUN, 'admin', 'מנהל'), url: BASE }])
  const pA = await ctxA.newPage(); await pA.goto(BASE + '/crm/login').catch(() => {})
  const stA = await pA.evaluate(async (id) => [(await fetch('/api/crm/client-recon?client=' + id)).status, (await fetch('/api/crm/cpa-pnl', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, (await fetch('/api/crm/fin-calc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status], CID)
  assert(stA.every((x) => x === 403), 'מנהל שאינו דן: התאמה / דוחות / מחשבונים = 403 (' + stA.join(',') + ')'); await ctxA.close()
  // עובד בלי הרשאת לקוחות
  const ctx2 = await b.newContext(); await ctx2.addCookies([{ name: 'harel_crm_user', value: cookie('e2e-nobody-' + RUN, 'center', 'אורח'), url: BASE }])
  const p2 = await ctx2.newPage(); await p2.goto(BASE + '/crm/login').catch(() => {})
  const st2 = await p2.evaluate(async (id) => (await fetch('/api/crm/client-recon?client=' + id)).status, CID)
  assert(st2 === 403 || st2 === 401, 'בלי הרשאה לכרטיסי לקוח = ' + st2); await ctx2.close()
  if (process.env.SHOT) { await page.click('[data-act="rcFilter"][data-t="all"]'); await page.locator('.card:has(h2:has-text("התאמה לבנק"))').screenshot({ path: process.env.SHOT + '-1280.png' }) }
  // 390px
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '390px בלי גלילה לרוחב')
  if (process.env.SHOT) await page.locator('.card:has(h2:has-text("התאמה לבנק"))').screenshot({ path: process.env.SHOT + '-390.png' })
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
} finally {
  await page.evaluate(async (id) => { await write('clients/' + id, null, 'delete') }, CID).catch(() => {})
  await b.close()
}
