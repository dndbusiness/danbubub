/**
 * בדיקת קצה-לקצה — דן 15/12: "הלוואה פרטית כמו הלוואה עסקית … פתיחת כרטיס לקוח וחתימה, העברה לגורם המממן,
 *   אושר / לא אושר, אושר ← חתימה בקרן, העברה וביצוע, גבייה וסיום. כנ״ל ברכב. עסקים להשאיר רגיל.
 *   בלקוחות: תהליך כנגד נכס / עסקים / פרטיים / רכב — ללחוץ ולראות רק את מה שאני רוצה"
 *   נתונים סינתטיים.
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-short-proc.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), ID = (k) => 'e2esp-' + k + '-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const open = async (w = 1280) => { const ctx = await b.newContext({ viewport: { width: w, height: 900 }, timezoneId: 'Asia/Jerusalem' })
  await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
  await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })); localStorage.removeItem('harel-ckinds') })
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 }); return { page, errs, ctx } }
const ids = []
const openClient = async (page, id) => { await page.evaluate((x) => go('client', x), id); await page.waitForFunction((x) => S.view.clientId === x && document.querySelector('main h1') && document.querySelector('main h1').textContent === S.clients.get(x).name && document.querySelector('.psteps'), id) }
let P
try {
  P = await open()
  const { page, errs } = P
  step('ארבעה לקוחות: פרטית · רכב (בציר הישן: GO / NO GO) · עסקים · כנגד נכס — וליד "פרטית" שהופך ללקוח')
  await page.evaluate(async (R) => {
    const base = (id, name, extra) => write('clients/' + id, { id, name, phone: '', division: 'finance', status: 'open', approval: 'pending', tags: [], checklist: [], submissions: [], log: [], createdAt: stamp(), updatedAt: stamp(), ...extra })
    await base(R.priv, 'פרטית בדיקה ' + R.run, { product: 'private_loan', stage: 'signed_collecting_docs' })
    await base(R.car, 'רכב בדיקה ' + R.run, { product: 'car_loan', stage: 'signed_collecting_docs', proc: { type: 'car', step: 'gonogo', gonogo: { decision: 'go', reason: 'רכב 2021' } } })
    await base(R.biz, 'עסקים בדיקה ' + R.run, { product: 'business_nonbank', stage: 'submitted' })
    await base(R.prop, 'נכס בדיקה ' + R.run, { product: 'nonbank_mortgage', stage: 'submitted' })
    await write('leads/' + R.lead, { id: R.lead, name: 'ליד פרטית ' + R.run, phone: '0520000000', division: 'finance', ctype: 'פרטית', stage: 'followup', createdAt: stamp(), log: [] })
  }, { priv: ID('priv'), car: ID('car'), biz: ID('biz'), prop: ID('prop'), lead: ID('lead'), run: RUN })
  ids.push(ID('priv'), ID('car'), ID('biz'), ID('prop'))
  await page.waitForFunction((id) => S.clients.has(id) && S.leads.has(id.replace('-prop-', '-lead-')), ID('prop'))

  const kinds = await page.evaluate((R) => R.map((id) => clientKind(S.clients.get(id))), [ID('priv'), ID('car'), ID('biz'), ID('prop')])
  assert(kinds.join(',') === 'פרטית,רכב,עסקים,נכסים', 'סוג התהליך לכל לקוח: ' + kinds.join(' / '))
  const types = await page.evaluate((R) => R.map((id) => procType(S.clients.get(id))), [ID('priv'), ID('car'), ID('biz'), ID('prop')])
  assert(types.join(',') === 'private,car,business,mortgage', 'ציר: פרטית / רכב קצר, עסקים ונכס — כרגיל (' + types.join(', ') + ')')
  const legacy = await page.evaluate((id) => procCur(S.clients.get(id)), ID('car'))
  assert(legacy === 'sign', 'רכב שהיה בשלב "GO / NO GO" בציר הקודם — עכשיו "חתימה על ההסכם"')

  step('ליד "פרטית" → לקוח: מוצר הלוואה פרטית')
  await page.evaluate((id) => go('lead', id), ID('lead'))
  await page.waitForSelector('main [data-convert="' + ID('lead') + '"]', { timeout: 15000 })
  page.once('dialog', (d) => d.accept())
  await page.click('main [data-convert="' + ID('lead') + '"]')
  await page.waitForFunction((id) => live(S.clients).some((c) => c.leadId === id), ID('lead'), { timeout: 15000 })
  const conv = await page.evaluate((id) => { const c = live(S.clients).find((k) => k.leadId === id); return { id: c.id, product: c.product, ctype: c.ctype, type: procType(c), lbl: cStageLbl(c) } }, ID('lead'))
  ids.push(conv.id)
  assert(conv.product === 'private_loan' && conv.ctype === 'פרטית' && conv.type === 'private', 'מוצר: הלוואה פרטית לכל מטרה, ציר פרטית')
  assert(conv.lbl === 'פתיחת כרטיס לקוח', 'השלב בכרטיס: ' + conv.lbl)
  await page.waitForFunction((id) => S.view.clientId === id, conv.id); await page.waitForTimeout(1500) /* הניווט של "חתם — פתח לקוח" נגמר */

  step('כרטיס לקוח פרטית: הציר הקצר')
  await openClient(page, ID('priv'))
  const chips = await page.$$eval('.psteps .pstep span', (x) => x.map((e) => e.textContent.trim()))
  assert(chips.join(' | ') === 'פתיחת כרטיס לקוח | חתימה על ההסכם | העברה לגורם המממן | אושר / לא אושר | חתימה בקרן | העברה וביצוע | גבייה וסיום | התיק הסתיים', 'שלבים: ' + chips.join(' → '))
  const stSel = await page.$$eval('#cStage option', (x) => x.map((e) => e.textContent))
  assert(stSel.includes('חתם על ההסכם') && !stSel.includes('שמאות'), 'בחירת השלב בכרטיס — בשמות הציר הקצר, בלי שמאות')
  await page.click('[data-procnext]')
  await page.waitForFunction((id) => procCur(S.clients.get(id)) === 'submit', ID('priv'))
  await page.click('[data-procnext]'); await page.waitForFunction((id) => procCur(S.clients.get(id)) === 'decision', ID('priv'))
  await page.waitForSelector('[data-procdecide="yes"]', { timeout: 10000 })
  assert(await page.isVisible('[data-procdecide="no"]'), '"אושר / לא אושר": שני כפתורים')
  await page.click('[data-procdecide="yes"]')
  await page.waitForFunction((id) => procCur(S.clients.get(id)) === 'fundSign' && (S.clients.get(id).log || []).some((e) => /חתימה בקרן/.test(e.text)), ID('priv'), { timeout: 15000 })
  const ap = await page.evaluate((id) => { const c = S.clients.get(id); return { a: c.approval, st: c.stage, lbl: cStageLbl(c), log: (c.log || []).map((e) => e.text).join(' / ') } }, ID('priv'))
  assert(ap.a === 'approved' && ap.st === 'approved_in_principle', '✓ אושר ← "חתימה בקרן" (אישור: אושר)')
  assert(ap.lbl === 'אושר — לחתימה בקרן', 'בטבלת הלקוחות: ' + ap.lbl)
  assert(/חתימה בקרן/.test(ap.log), 'ביומן: ' + ap.log.slice(0, 90))

  step('רכב: ✕ לא אושר')
  await openClient(page, ID('car'))
  assert(await page.isVisible('text=בדיקת GO / NO GO') === false, 'בשלב החתימה — בלי GO / NO GO (הוא בפתיחת הכרטיס)')
  await page.click('[data-procnext]'); await page.waitForFunction((id) => procCur(S.clients.get(id)) === 'submit', ID('car'))
  await page.click('[data-procnext]'); await page.waitForFunction((id) => procCur(S.clients.get(id)) === 'decision', ID('car'))
  await page.waitForSelector('[data-procdecide="no"]', { timeout: 10000 }); await page.click('[data-procdecide="no"]')
  await page.waitForFunction((id) => S.clients.get(id).approval === 'rejected', ID('car'), { timeout: 15000 })
  assert(await page.evaluate((id) => procCur(S.clients.get(id)), ID('car')) === 'decision', '✕ לא אושר: האישור "לא אושר", התיק נשאר בשלב')

  step('עסקים — רגיל')
  await openClient(page, ID('biz'))
  const bz = await page.$$eval('.psteps .pstep span', (x) => x.map((e) => e.textContent.trim()))
  assert(!bz.includes('אושר / לא אושר') && bz.length > 5, 'ציר העסקים לא השתנה (' + bz.slice(0, 3).join(', ') + '…)')

  step('לקוחות ← תהליכים: ☐ כנגד נכס ☐ עסקים ☐ פרטיים ☐ רכב')
  /* "לא אושר" מוסתר ברשימה (רק בחיפוש "לא אושר") — מחזירים את הרכב ל"ממתין" לבדיקת הסינון */
  await page.evaluate(async (id) => { await write('clients/' + id, { approval: 'pending' }, 'update') }, ID('car'))
  await page.evaluate(() => { S.f.clientView = 'table'; S.f.clientStatus = ''; go('clients') })
  await page.waitForSelector('[data-ckind]')
  const chipTxt = await page.$$eval('[data-ckind]', (x) => x.map((e) => e.textContent.replace(/\s+/g, ' ').trim()))
  assert(['כנגד נכס', 'עסקים', 'פרטיים', 'רכב'].every((t) => chipTxt.some((c) => c.includes(t))), 'ארבעה סימונים: ' + chipTxt.join(' · '))
  const shown = async () => page.evaluate((R) => R.filter((id) => !!document.querySelector('[data-client="' + id + '"]')).map((id) => id.split('-')[1]), [ID('priv'), ID('car'), ID('biz'), ID('prop')])
  assert((await shown()).length === 4, 'בלי סימון — כולם')
  await page.click('[data-ckind="פרטית"]'); await page.waitForSelector('[data-ckind="פרטית"][aria-pressed="true"]')
  assert((await shown()).join(',') === 'priv', 'סימון "פרטיים" — רק הפרטית')
  const heads = await page.$$eval('main h2', (x) => x.map((e) => e.textContent))
  assert(heads.some((h) => /אושר — לחתימה בקרן/.test(h)), 'כותרת השלב — בשם הציר הקצר')
  await page.click('[data-ckind="רכב"]'); await page.waitForSelector('[data-ckind="רכב"][aria-pressed="true"]')
  assert((await shown()).join(',') === 'priv,car', 'ועוד "רכב" — פרטית + רכב')
  assert(await page.evaluate(() => localStorage.getItem('harel-ckinds')) === '["פרטית","רכב"]', 'הסימון נשמר')
  await page.click('[data-ckind="*"]'); await page.waitForFunction(() => !(S.f.clientKinds || []).length)
  assert((await shown()).length === 4, '"הצג הכל" — כולם שוב')

  step('390px')
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert(ov <= 2, 'בלי גלילה לרוחב (' + ov + 'px)')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  if (P) await P.page.evaluate(async (R) => { for (const id of R.ids) await write('clients/' + id, { deletedAt: stamp() }, 'update').catch(() => {}); await write('leads/' + R.lead, { deletedAt: stamp() }, 'update').catch(() => {}) }, { ids, lead: ID('lead') }).catch(() => {})
  await b.close()
}
