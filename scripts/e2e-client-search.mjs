/**
 * 🔎 חיפוש מוצא כל כרטיס (דן 17/12: "איפה הלקוח אלי זמיר ושכ״ט שלו · חסר לי רחלי · שירי-הדס" — הכרטיסים היו ב"הסתיימו" / מוסתרים):
 *   "הסתר בביצוע והשלמות" דלוק + לוח מעקב → חיפוש לפי שם → "תוצאות חיפוש" עם הכרטיס שהסתיים, שבוטל ושבשלב "הושלמה" · בלי חיפוש — עדיין מוסתרים · 390px.
 *   + קישור הכנה למחיקת כפילות (t:"del") → התנועה הכפולה מסומנת כמחוקה, המקורית נשארת. נתונים סינתטיים.
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-client-search.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), NAME = 'זמירבדיקה' + RUN, ID = (k) => 'e2ecs-' + k + '-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const ids = { won: ID('won'), cxl: ID('cxl'), tail: ID('tail'), t1: ID('t1'), t2: ID('t2') }
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async ([ids, NAME]) => {
    const base = { division: 'finance', product: 'nonbank_mortgage', log: [], createdAt: stamp() }
    await write('clients/' + ids.won, { id: ids.won, name: NAME + ' הסתיים', status: 'won', stage: 'completed', approval: 'finished', fee: 96000, ...base })
    await write('clients/' + ids.cxl, { id: ids.cxl, name: NAME + ' בוטל', status: 'cancelled', stage: 'signed_collecting_docs', approval: 'cancelled', ...base })
    await write('clients/' + ids.tail, { id: ids.tail, name: NAME + ' הושלמה', status: 'open', stage: 'completed', approval: 'approved', fee: 70000, ...base })
    await write('transactions/' + ids.t1, { id: ids.t1, nature: 'income', division: 'finance', clientId: ids.won, date: '2026-08-31', net: 25000, gross: 29500, confirmed: true, createdAt: stamp() })
    await write('transactions/' + ids.t2, { id: ids.t2, nature: 'income', division: 'finance', clientId: ids.won, date: '2026-12-17', net: 25000, gross: 29500, confirmed: true, createdAt: stamp() })
    S.f.hideTail = true; S.f.clientView = 'board'; S.f.clientQ = ''; go('clients')
  }, [ids, NAME])
  await page.waitForFunction((id) => S.transactions.has(id), ids.t2)
  assert(!(await page.$('#clientSearch')), 'בלי חיפוש — לוח מעקב רגיל (המוסתרים מוסתרים)')
  await page.evaluate((NAME) => { S.f.clientQ = NAME; render() }, NAME); await page.waitForSelector('#clientSearch')
  const t = (await page.textContent('#clientSearch')).replace(/\s+/g, ' ')
  assert(t.includes(NAME + ' הסתיים') && t.includes(NAME + ' בוטל') && t.includes(NAME + ' הושלמה'), 'חיפוש לפי שם → הכרטיס שהסתיים, שבוטל ושבשלב "הושלמה" — גם כש"הסתר בביצוע" דלוק')
  /* קישור למחיקת כפילות */
  const hash = '#do=' + Buffer.from(JSON.stringify({ a: [{ t: 'del', id: ids.t2, of: ids.t1 }] }), 'utf8').toString('base64url')
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '') + hash); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.waitForSelector('#dform'); const dt = (await page.textContent('#dform')).replace(/\s+/g, ' ')
  assert(/מחיקת כפילות/.test(dt) && /כפילות של: 31\/08/.test(dt) && /\(נשארת\)/.test(dt), 'קישור מחיקת כפילות: מראה את השורה הכפולה ואת המקורית שנשארת')
  await page.click('#dsave')
  await page.waitForFunction(([a, b]) => !live(S.transactions).some((t) => t.id === b) && live(S.transactions).some((t) => t.id === a), [ids.t1, ids.t2], { timeout: 15000 })
  assert(true, 'שמור → הכפולה נמחקה (סימון), המקורית נשארת')
  await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate((NAME) => { S.f.clientQ = NAME; go('clients') }, NAME); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await page.evaluate(async (ids) => { S.f.hideTail = false; S.f.clientQ = ''; for (const k of ['won', 'cxl', 'tail']) await write('clients/' + ids[k], { deletedAt: stamp() }, 'update').catch(() => {}); for (const k of ['t1', 't2']) await write('transactions/' + ids[k], { deletedAt: stamp() }, 'update').catch(() => {}) }, ids).catch(() => {})
  await b.close()
}
