/**
 * יחס החזר 40% / 50% / 60% מדוח האשראי (דן 8/12): "הכר את הלקוח" ← ניתוחים → כל ההלוואות מהדוח → "❓ אילו הלוואות ייסגרו?" →
 * סימון "ייסגר" → הלוואה חדשה = סכום מבוקש + כיסוי → עומד / לא עומד בכל יעד + פער בחודש / בסכום / בהכנסה → גם בסקירת המסמכים.
 * נתונים סינתטיים; הכל חוזר בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const txt = async (page) => (await page.textContent('#dtiCard')).replace(/\s*₪/g, '')
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), CID = 'e2edti-' + RUN
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  step('לקוח: הכנסה 10,000, סכום מבוקש 200,000 (25 שנה, ריבית ברירת מחדל 8%), דוח אשראי מאומת עם 3 הלוואות')
  await page.evaluate(async (CID) => {
    await write('clients/' + CID, { id: CID, name: 'יחס בדיקה', division: 'finance', status: 'open', stage: 'signed_collecting_docs', product: 'mortgage', log: [], createdAt: stamp(), updatedAt: stamp() })
    await write('intakes/' + CID, { id: CID, clientId: CID, kind: 'property', borrowers: [{ name: 'יחס בדיקה', income: 10000 }, {}], request: { amount: 200000, years: 25 }, property: { type: 'apartment', value: 1500000 }, credit: {},
      reports: [{ id: 'r1', who: 0, status: 'verified', file: 'דוח.pdf', data: { loans: [{ lender: 'בנק א', kind: 'הלוואה', balance: 100000, monthly: 3000 }, { lender: 'חברת אשראי', kind: 'הלוואה', balance: 50000, monthly: 2000 }], mortgages: [{ lender: 'בנק ב', balance: 600000, monthly: 1000 }] } }] })
  }, CID)
  await page.waitForFunction((CID) => S.clients.has(CID) && S.intakes.has(CID), CID)
  await page.evaluate((CID) => go('intake', CID), CID); await page.waitForSelector('#dtiCard', { timeout: 20000 })
  let t = await txt(page)
  assert(/אילו הלוואות מהדוח ייסגרו/.test(t), 'בלי סימון — "❓ אילו הלוואות מהדוח ייסגרו בעסקה?"')
  assert(/3 הלוואות בדוח · החזר היום 6,000/.test(t) && /היום 60%/.test(t), 'מונה את כל ההלוואות מהדוח: 3 · החזר היום 6,000 (60%)')
  assert(/הלוואה חדשה: 200,000/.test(t), 'הלוואה חדשה = הסכום המבוקש 200,000 (עוד לא נסגר כלום)')

  step('סימון "ייסגר" על הלוואה מבנק א → חישוב מחדש')
  await page.check('#dtiCard input[data-rk="0|loans.0.consolidate"]')
  await page.waitForFunction(() => !/אילו הלוואות מהדוח ייסגרו/.test(document.querySelector('#dtiCard').textContent), null, { timeout: 15000 })
  t = await txt(page); if (process.env.DBG) console.log(t)
  assert(/הלוואה חדשה: 300,000/.test(t) && /סכום מבוקש 200,000 \+ כיסוי הלוואות 100,000/.test(t), 'הלוואה חדשה 300,000 = סכום מבוקש 200,000 + כיסוי הלוואות 100,000')
  assert(/החזר חדש 2,315/.test(t) && /החזר כולל אחרי: 5,315 \(נשארות 3,000\)/.test(t), 'החזר כולל אחרי: 3,000 שנשארות + 2,315 חדש = 5,315')
  const rows = await page.$eval('#dtiCard', (el) => [...[...el.querySelectorAll('table')].pop().querySelectorAll('tbody tr')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()))
  assert(/^40%/.test(rows[0]) && /לא עומד\s+לא עומד/.test(rows[0]), '40%: לא עומד גם אחרי (' + rows[0] + ')')
  assert(/^60%/.test(rows[2]) && !/לא עומד/.test(rows[2]), '60%: עומד (' + rows[2] + ')')
  assert(/ב-40%: חסר 1,315 בחודש — להקטין את ההלוואה ב-170,435, לסגור עוד הלוואות, או הכנסה נוספת של 3,289/.test(t), 'רושם את הפער ל-40%: 1,315 בחודש / 170,435 בסכום / 3,289 הכנסה')
  assert(rows.length === 3 && /^50%/.test(rows[1]) && /^60%/.test(rows[2]), 'שלוש שורות: 40% · 50% · 60%')

  step('ביטול הסגירה ועם סכום גדול — פער בכל יעד')
  await page.evaluate(async (CID) => { const x = JSON.parse(JSON.stringify(S.intakes.get(CID))); x.reports[0].data.loans[0].consolidate = false; x.request.amount = 900000; await write('intakes/' + CID, x) }, CID)
  await page.waitForFunction(() => /הלוואה חדשה: 900,000/.test(document.querySelector('#dtiCard').textContent), null, { timeout: 15000 })
  t = await txt(page)
  assert(/אילו הלוואות מהדוח ייסגרו/.test(t) && /הלוואה חדשה: 900,000/.test(t), 'שוב שואל, הלוואה חדשה 900,000')
  assert(/ב-40%: חסר/.test(t) && /ב-50%: חסר/.test(t) && /ב-60%: חסר/.test(t), 'פער בכל שלושת היעדים')

  step('גם בסקירת המסמכים (PDF) — אותה פונקציה')
  const pdf = await page.evaluate((CID) => dtiText(S.clients.get(CID)), CID)
  assert(/יחס החזר — 40% \/ 50% \/ 60%/.test(pdf) && /לשאול אילו הלוואות ייסגרו/.test(pdf), 'בסקירה: הכותרת + "לשאול אילו הלוואות ייסגרו"')

  step('נייד 390px')
  await page.setViewportSize({ width: 390, height: 860 }); await page.evaluate(() => render()); await page.waitForTimeout(300)
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(ov <= 1, 'ב-390px אין גלילה לרוחב (' + ov + ')')
  if (process.env.SHOT) { await page.evaluate(() => document.getElementById('dtiCard').scrollIntoView()); await page.screenshot({ path: process.env.SHOT, fullPage: false }) }
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nיחס החזר 40/50/60 — הכל עבר ✓')
} finally {
  await page.evaluate(async (CID) => { await write('clients/' + CID, { deletedAt: stamp() }, 'update').catch(() => {}); await write('intakes/' + CID, { deletedAt: stamp() }, 'update').catch(() => {}) }, CID).catch((e) => console.error('ניקוי:', e.message))
  await b.close()
}
