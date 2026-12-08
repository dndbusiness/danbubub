/**
 * סיווג פנימי של לידים (דן 7/12): אבינועם ראשונים תמיד → A (מעל 150K + נכס + ריבוי אשראים, גם עם הוצל״פ) → B (תקין + נכס / רכב + רוצה הלוואה) → C.
 * לידים ← התור: מיון ברירת מחדל לפי הסיווג · תווית ⭐ / A / B / C ליד השם · סינון לפי סיווג · כרטיס הליד: "סיווג פנימי" + הסיבות + מה חסר.
 * נתונים סינתטיים; הכל חוזר בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), TAG = 'סווג' + RUN
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const ids = { av: 'e2egr-av-' + RUN, a: 'e2egr-a-' + RUN, b: 'e2egr-b-' + RUN, c: 'e2egr-c-' + RUN }
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  step('4 לידים: מאבינועם (בלי נתונים), A, B, C — ה-C החדש ביותר')
  await page.evaluate(async ([ids, TAG]) => {
    const at = (h) => today() + 'T0' + h + ':00:00.000Z'
    const L = (id, name, h, extra = {}) => write('leads/' + id, { id, name: name + ' ' + TAG, phone: '05' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'), division: 'finance', stage: 'new', platform: 'פייסבוק', marketer: 'אפטר יו', ctype: 'נכסים', createdAt: at(h), updatedAt: at(h), log: [], ...extra })
    const X = (id, x) => write('intakes/' + id, { id, clientId: id, borrowers: [{}, {}], ...x })
    await L(ids.av, 'אבינועם', 1, { marketer: 'אבינועם' })
    await L(ids.a, 'אלף', 2); await X(ids.a, { request: { amount: 300000 }, property: { type: 'apartment', value: 1500000 }, balLoans: 80000, balNonbank: 40000, balOverdraft: 0, credit: { execution: true, checks: true } })
    await L(ids.b, 'בית', 3); await X(ids.b, { request: { amount: 90000 }, property: { type: 'apartment', value: 1200000 }, balLoans: 0, credit: { execution: false, restricted: false, checks: false, bdi: 'good' } })
    await L(ids.c, 'גימל', 4); await X(ids.c, { request: { amount: 90000 }, property: { type: 'apartment', value: 1200000 }, balLoans: 0, credit: { execution: true } })
  }, [ids, TAG])
  await page.waitForFunction((ids) => Object.values(ids).every((x) => S.leads.has(x)) && S.intakes.has(ids.a) && S.intakes.has(ids.c), ids)

  step('לידים ← התור: מיון לפי סיווג (ברירת מחדל)')
  await page.evaluate((TAG) => { S.division = 'finance'; S.f.leadView = 'list'; S.f.leadSt = 'all'; S.f.leadSort = null; S.f.leadGrade = null; S.f.leadQ = TAG; go('leads') }, TAG)
  await page.waitForSelector('table.leads')
  const order = await page.$$eval('table.leads tr[data-lead]', (trs) => trs.map((t) => t.dataset.lead))
  assert(JSON.stringify(order) === JSON.stringify([ids.av, ids.a, ids.b, ids.c]), 'הסדר: אבינועם → A → B → C (ה-C נכנס אחרון ועדיין אחרון)')
  const chip = (id) => page.locator('tr[data-lead="' + id + '"] [data-grade]').innerText()
  assert((await chip(ids.av)) === '⭐ A' && (await chip(ids.a)) === 'A' && (await chip(ids.b)) === 'B' && (await chip(ids.c)) === 'C', 'התוויות: ⭐ A (אבינועם — תמיד A, גם בלי נתונים) · A · B · C')
  assert(/מיון/.test(await page.textContent('.lfilt')) && await page.locator('#fLeadSort option[value="grade"]:checked').count() === 1, 'במיון: "לפי סיווג — אבינועם, A, B, C" נבחר')

  step('סינון לפי סיווג')
  await page.selectOption('#fLeadGrade', 'A'); await page.waitForTimeout(300)
  assert(JSON.stringify(await page.$$eval('table.leads tr[data-lead]', (trs) => trs.map((t) => t.dataset.lead))) === JSON.stringify([ids.av, ids.a]), 'סיווג A — אבינועם (ראשון) וה-A של אפטר יו')
  await page.selectOption('#fLeadGrade', 'av'); await page.waitForTimeout(300)
  assert(JSON.stringify(await page.$$eval('table.leads tr[data-lead]', (trs) => trs.map((t) => t.dataset.lead))) === JSON.stringify([ids.av]), '⭐ אבינועם — רק הוא')
  await page.selectOption('#fLeadGrade', '')

  step('כרטיס הליד: סיווג פנימי, הסיבות ומה חסר')
  await page.evaluate((id) => go('lead', id), ids.a); await page.waitForSelector('#leadGrade')
  const ga = await page.textContent('#leadGrade')
  assert(/לקוח A/.test(ga) && /300,000 \(מעל 150K\)/.test(ga) && /ריבוי אשראים \(2\)/.test(ga) && /הוצל״פ/.test(ga), 'A: סכום 300,000 · נכס · ריבוי אשראים (2) · הוצל״פ לא הוריד')
  await page.evaluate((id) => go('lead', id), ids.av); await page.waitForSelector('#leadGrade')
  const gv = await page.textContent('#leadGrade')
  assert(/לקוח A/.test(gv) && /תמיד A, ראשון בתור/.test(gv), 'אבינועם: "לקוח A" · "תמיד A, ראשון בתור"')

  step('נייד 390px')
  await page.setViewportSize({ width: 390, height: 860 }); await page.evaluate(() => go('leads')); await page.waitForTimeout(300)
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(ov <= 1, 'ב-390px אין גלילה לרוחב (' + ov + ')')
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: false })
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nסיווג פנימי של לידים — הכל עבר ✓')
} finally {
  await page.evaluate(async (ids) => { for (const id of Object.values(ids)) { await write('leads/' + id, { deletedAt: stamp() }, 'update').catch(() => {}); await write('intakes/' + id, { deletedAt: stamp() }, 'update').catch(() => {}) }
    S.f.leadQ = ''; S.f.leadGrade = null }, ids).catch((e) => console.error('ניקוי:', e.message))
  await b.close()
}
