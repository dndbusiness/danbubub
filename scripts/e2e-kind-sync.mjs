/**
 * דן 17/12: "בהכר את הלקוח — אם לחצו בהסכמים על הלוואה פרטית, גם בסיווג של הלקוח יופיע שהתהליך הוא הלוואה פרטית. אותו דבר לרכב"
 *   ליד: 💳 פרטית בהסכם → "הכר את הלקוח": סוג התיק "הלוואה פרטית" + הבקשה (בלי חובת נכס) · ליד שכבר יש לו כרטיס לקוח: 🚗 רכב → המוצר, הציר והסיווג
 *   נתונים סינתטיים.  BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-kind-sync.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), ID = (k) => 'e2eks-' + k + '-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  step('ליד עם "הכר את הלקוח" מסוג נכס · ליד שכבר נפתח לו כרטיס לקוח (משכנתא)')
  await page.evaluate(async (R) => {
    const lead = (id, name, extra) => write('leads/' + id, { id, name, phone: '0521234567', division: 'finance', stage: 'followup', ctype: 'נכסים', createdAt: stamp(), updatedAt: stamp(), log: [], ...extra })
    await lead(R.a, 'פרטי Test ' + R.run, {})
    await write('intakes/' + R.a, { id: R.a, clientId: R.a, kind: 'property', request: { amount: 70000 }, borrowers: [{ name: 'פרטי' }, {}], property: {}, credit: {}, updatedAt: stamp() })
    await lead(R.b, 'רכב Test ' + R.run, { clientId: R.c, stage: 'won' })
    await write('clients/' + R.c, { id: R.c, name: 'רכב Test ' + R.run, leadId: R.b, division: 'finance', product: 'nonbank_mortgage', status: 'open', stage: 'signed_collecting_docs', approval: 'pending', proc: { type: 'mortgage', step: 'docs' }, tags: [], log: [], createdAt: stamp(), updatedAt: stamp() })
    await write('intakes/' + R.c, { id: R.c, clientId: R.c, kind: 'property', request: {}, borrowers: [{}, {}], property: {}, credit: {}, updatedAt: stamp() })
  }, { a: ID('a'), b: ID('b'), c: ID('c'), run: RUN })
  await page.waitForFunction((x) => S.clients.has(x) && S.intakes.has(x), ID('c'))

  step('💳 פרטית בהסכם של הליד')
  const pick = async (lid, type) => {
    await page.evaluate((id) => { S.signForm = { ...(S.signForm || {}), [id]: { open: true } }; go('lead', id) }, lid)
    await page.waitForSelector('[data-leadctype="' + type + '"]', { timeout: 15000 }); await page.click('[data-leadctype="' + type + '"]')
  }
  await pick(ID('a'), 'פרטית')
  await page.waitForFunction((id) => (S.intakes.get(id) || {}).kind === 'private', ID('a'), { timeout: 15000 })
  assert(await page.evaluate((id) => S.leads.get(id).ctype, ID('a')) === 'פרטית', 'הליד: פרטית')
  await page.evaluate((id) => go('intake', id), ID('a')); await page.waitForSelector('[data-ikind="private"][aria-pressed="true"]', { timeout: 15000 })
  const ik = await page.textContent('main')
  assert(/הלוואה פרטית — הבקשה/.test(ik) && !/הנכס והבקשה/.test(ik), '"הכר את הלקוח": סוג התיק "הלוואה פרטית" + הבקשה, בלי חובת נכס')
  assert(await page.inputValue('[data-ik="request.amount"]') === '70000', 'הסכום המבוקש נשאר')
  await page.click('[data-ik="privProp"]'); await page.waitForSelector('main h2:has-text("הנכס והבקשה")', { timeout: 10000 })
  assert(true, '"יש נכס שאפשר לשעבד" → פרטי הנכס')

  step('🚗 רכב בהסכם של ליד שכבר יש לו כרטיס לקוח')
  await pick(ID('b'), 'רכב')
  await page.waitForFunction((id) => S.clients.get(id).product === 'car_loan', ID('c'), { timeout: 15000 })
  await page.waitForFunction((id) => (S.clients.get(id).log || []).some((e) => /לפי ההסכם שנבחר/.test(e.text)), ID('c'), { timeout: 15000 }).catch(() => {})
  const c = await page.evaluate((id) => { const c = S.clients.get(id); return { p: c.product, t: procType(c), k: clientKind(c), ik: (S.intakes.get(id) || {}).kind, log: (c.log || []).map((e) => e.text).join(' | ') } }, ID('c'))
  assert(c.p === 'car_loan' && c.t === 'car' && c.k === 'רכב', 'כרטיס הלקוח: הלוואת רכב, ציר רכב, בסינון "רכב"')
  assert(c.ik === 'car', '"הכר את הלקוח" של הלקוח: רכב')
  assert(/התהליך: הלוואת רכב — לפי ההסכם שנבחר/.test(c.log), 'ביומן: "התהליך: הלוואת רכב — לפי ההסכם שנבחר"')
  await page.evaluate((id) => go('client', id), ID('c')); await page.waitForSelector('.psteps')
  assert(/אושר \/ לא אושר/.test(await page.textContent('.psteps')), 'בכרטיס — הציר הקצר של רכב')
  assert(!errs.length, 'בלי שגיאות' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await page.evaluate(async (R) => { for (const id of [R.a, R.b]) await write('leads/' + id, { deletedAt: stamp() }, 'update').catch(() => {}); await write('clients/' + R.c, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const id of [R.a, R.b, R.c]) await write('intakes/' + id, { deletedAt: stamp() }, 'update').catch(() => {}) }, { a: ID('a'), b: ID('b'), c: ID('c') }).catch(() => {})
  await b.close()
}
