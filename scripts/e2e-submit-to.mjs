/**
 * דן 16/12: "בחתם / איסוף מסמכים — לרשום במשכנתאות לאן להגיש במקום הצעד הבא, במודגש. אחרי שהוגש יחזור לצעד הבא" (לקוחות)
 *   נתונים סינתטיים.  BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-submit-to.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), ID = (k) => 'e2est-' + k + '-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })); localStorage.removeItem('harel-ckinds') })
const ids = [ID('a'), ID('b'), ID('c')], LN = 'גוף בדיקה ' + RUN
const cell = (id) => page.evaluate((x) => { const tr = document.querySelector('main tr[data-client="' + x + '"]'); return tr ? tr.lastElementChild.innerHTML : null }, id)
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  step('שלושה תיקי משכנתא ב"חתם / איסוף מסמכים": עם הנחיות להגשה · בלי · כבר הוגש')
  await page.evaluate(async (R) => {
    await write('lenders/' + R.lid, { id: R.lid, name: R.ln, division: 'finance', createdAt: stamp() })
    const base = (id, name, extra) => write('clients/' + id, { id, name, phone: '', division: 'finance', product: 'nonbank_mortgage', status: 'open', stage: 'signed_collecting_docs', approval: 'pending', tags: [], checklist: [], submissions: [], log: [], nextAction: { text: 'להתקשר ללקוח', date: null }, createdAt: stamp(), updatedAt: stamp(), ...extra })
    await base(R.a, 'משכנתא הנחיות ' + R.run, { proc: { type: 'mortgage', step: 'docs', prep: { note: 'להגיש ל' + R.ln + ' בלבד' } } })
    await base(R.b, 'משכנתא בלי ' + R.run, {})
    await base(R.c, 'משכנתא הוגש ' + R.run, { proc: { type: 'mortgage', step: 'docs', prep: { note: 'להגיש ל' + R.ln } }, submissions: [{ bank: R.ln, status: 'submitted', at: stamp() }] })
  }, { a: ids[0], b: ids[1], c: ids[2], lid: ID('l'), ln: LN, run: RUN })
  await page.waitForFunction((x) => S.clients.has(x) && live(S.lenders).some((l) => l.id === x.replace('-c-', '-l-')), ids[2])
  await page.evaluate(() => { S.f.clientView = 'table'; S.f.clientStatus = ''; S.f.hideTail = false; go('clients') })
  await page.waitForSelector('main tr[data-client="' + ids[0] + '"]')
  const a = await cell(ids[0]), bb = await cell(ids[1]), c = await cell(ids[2])
  assert(/<b>לאן להגיש: /.test(a) && a.includes(LN) && /לפי ההנחיות להגשה/.test(a) && !/להתקשר ללקוח/.test(a), 'עם הנחיות: "לאן להגיש: ' + LN + '" במודגש, במקום הצעד הבא')
  assert(/לאן להגיש: .*עוד לא נקבע/.test(bb), 'בלי הנחיות ובלי "הכר את הלקוח": "לאן להגיש: עוד לא נקבע"')
  assert(!/לאן להגיש/.test(c) && /להתקשר ללקוח/.test(c), 'כבר הוגש: חוזר לצעד הבא')
  assert(/לאן להגיש<\/th>|הצעד הבא/.test(await page.textContent('main thead')), 'כותרת העמודה')

  step('הוגש → חוזר לצעד הבא')
  await page.evaluate(async (R) => { await write('clients/' + R.a, { submissions: [{ bank: R.ln, status: 'submitted', at: stamp() }], updatedAt: stamp() }, 'update') }, { a: ids[0], ln: LN })
  await page.waitForFunction((x) => { const tr = document.querySelector('main tr[data-client="' + x + '"]'); return tr && !/לאן להגיש/.test(tr.lastElementChild.textContent) }, ids[0], { timeout: 15000 })
  assert(/להתקשר ללקוח/.test(await cell(ids[0])), 'אחרי ההגשה: הצעד הבא')

  step('שלב אחר / לא משכנתא — בלי שינוי')
  await page.evaluate(async (R) => { await write('clients/' + R.b, { product: 'private_loan', updatedAt: stamp() }, 'update') }, { b: ids[1] })
  await page.waitForFunction((x) => { const tr = document.querySelector('main tr[data-client="' + x + '"]'); return tr && !/לאן להגיש/.test(tr.lastElementChild.textContent) }, ids[1], { timeout: 15000 })
  assert(true, 'הלוואה פרטית: הצעד הבא כרגיל')
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await page.evaluate(async (R) => { for (const id of R.ids) await write('clients/' + id, { deletedAt: stamp() }, 'update').catch(() => {}); await write('lenders/' + R.l, { deletedAt: stamp() }, 'update').catch(() => {}) }, { ids, l: ID('l') }).catch(() => {})
  await b.close()
}
