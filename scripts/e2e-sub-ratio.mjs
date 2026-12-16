/**
 * דן 17/12: "סטטוס נוסף — נסגר לא אושר · צריך לבחון את היחס הגשות לאישורים".
 * גופי מימון ← 📊 ציר הגשות ← "יחס הגשות לאישורים": לקוח שאושר · לקוח שכל ההגשות שלו נדחו → "סגור — לא אושר" → סטטוס בכרטיס,
 *   יוצא מהרשימות הפעילות, ונשאר ביחס · לכל גוף: הגשות / אושרו / נדחו / אחוז אישור → פירוט · 390px. נתונים סינתטיים.
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-sub-ratio.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), ID = (k) => 'e2esr-' + k + '-' + RUN, BANK = 'גוף יחס ' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const ids = [ID('ok'), ID('dec'), ID('wait')]
const stats = () => page.evaluate((ids) => { const R = subDashRange('d90', today()), C = subClientStats(subDashRows(), R.from, R.to, (id) => (S.clients.get(id) || {}).status)
  return { ap: C.approved.includes(ids[0]), dec: C.allDec.includes(ids[1]), wait: C.pending.includes(ids[2]), closed: C.closedRej.includes(ids[1]) } }, ids)
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async ([ids, BANK, RUN]) => {
    const d = addDays(today(), -10), base = { division: 'finance', product: 'nonbank_mortgage', status: 'open', stage: 'submitted', approval: 'pending', tags: [], log: [], createdAt: stamp(), updatedAt: stamp() }
    await write('clients/' + ids[0], { id: ids[0], name: 'אושר ' + RUN, submissions: [{ bank: BANK, status: 'approved', submittedAt: d }], ...base })
    await write('clients/' + ids[1], { id: ids[1], name: 'נדחה בכל מקום ' + RUN, submissions: [{ bank: BANK, status: 'declined', submittedAt: d }, { bank: 'גוף שני ' + RUN, status: 'declined', submittedAt: d }], ...base })
    await write('clients/' + ids[2], { id: ids[2], name: 'ממתין ' + RUN, submissions: [{ bank: BANK, status: 'submitted', submittedAt: d }], ...base })
  }, [ids, BANK, RUN])
  await page.waitForFunction((x) => S.clients.has(x), ids[2])
  const st = await stats()
  assert(st.ap && st.dec && st.wait, 'לפי לקוח: אושר · כל ההגשות נדחו (עוד לא נסגר) · ממתין')
  await page.evaluate(() => { S.f.subDashP = 'd90'; go('lenders') })
  if (!(await page.$('#subRatio'))) { await page.click('[data-lendview="dash"]') }
  await page.waitForSelector('#subRatio', { timeout: 20000 })
  const bank = await page.evaluate((BANK) => subBankStats(subDashRows(), subDashRange('d90', today()).from, today()).find((x) => x.bank === BANK), BANK)
  assert(bank && bank.n === 3 && bank.approved === 1 && bank.declined === 1 && bank.pending === 1 && bank.rate === 50, 'לפי גוף: 3 הגשות · 1 אושרה · 1 נדחתה · 1 ממתינה · 50% אישור')
  await page.click('#subRatio [data-subcl="allDec"]'); await page.waitForSelector(`#subClDrill [data-subrej="${ids[1]}"]`)
  await page.click(`#subClDrill [data-subrej="${ids[1]}"]`)
  await page.waitForFunction((id) => S.clients.get(id).status === 'rejected', ids[1])
  await page.waitForFunction((id) => (S.clients.get(id).log || []).some((x) => /לא אושר/.test(x.text)), ids[1], { timeout: 10000 })
  const st2 = await stats(), after = await page.evaluate((id) => ({ active: subsAll().some((r) => r.c.id === id), lbl: L.status.rejected, hidden: isRejected(S.clients.get(id)) }), ids[1])
  assert(st2.closed && after.lbl === 'נסגר — לא אושר', '"סגור — לא אושר" → בכרטיס "נסגר — לא אושר" ונספר ביחס')
  assert(!after.active && after.hidden, 'יוצא מהרשימות הפעילות (סטטוס בקשות) + נרשם ביומן הלקוח')
  await page.click(`#subRatio [data-subbank="${BANK}"]`); await page.waitForSelector('#subBankDrill')
  assert((await page.$$('#subBankDrill tr')).length === 3, 'לחיצה על גוף → 3 ההגשות שלו')
  const t = (await page.textContent('#subRatio')).replace(/\s+/g, ' ')
  assert(/יחס הגשות לאישורים/.test(t) && /נסגרו — לא אושרו/.test(t) && /אחוז אישור/.test(t), 'במסך: יחס הגשות לאישורים · נסגרו — לא אושרו · אחוז אישור לכל גוף')
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await page.evaluate(async (ids) => { for (const id of ids) await write('clients/' + id, { deletedAt: stamp() }, 'update').catch(() => {}) }, ids).catch(() => {})
  await b.close()
}
