/**
 * השלמת העיצוב (דן 28/12: "העיצוב והדגשים — שכל הדרישות שלי בוצעו"; SPEC_GAPS 9.1 · 9.4 · 9.5, מאחורי המתג "🎨 מראה חדש"):
 *   9.1 "מחכות להחלטה שלך" ב"היום שלי" של דן — "לאשר" ליד "לפתוח" לאישור מסמכים להגשה (אותה פעולה כמו "אשר מסמכים": בלי שליחה) · מחיקה — רק "לפתוח"
 *   9.4 שעון המשמרת בראש "היום שלי" של העובדים (הדס) — אותו כרטיס, פעם אחת
 *   9.5 משימות: רשימה (באיחור / היום / בהמשך) כברירת מחדל · "לוח יומי" נשאר לשונית, והבחירה נשמרת · מתג כבוי = לוח יומי כמו קודם
 *   390 / 768 / 1280 · נתונים סינתטיים.
 *   BASE_URL=http://localhost:3000 node scripts/e2e-design-done.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const SHOT = process.env.SHOTS || ''
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), ID = (k) => 'e2edd-' + k + '-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctxs = []
const open = async (who, role, label, vp = { width: 1280, height: 900 }, ctx0) => {
  const ctx = ctx0 || await b.newContext({ viewport: vp, timezoneId: 'Asia/Jerusalem' }); ctxs.push(ctx)
  await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(who, role, label), url: BASE }])
  const page = await ctx.newPage(); page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.addInitScript(([r, l]) => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: r, label: l })) }, [who, label])
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  return page
}
const C = ID('c'), AS = ID('asub'), AD = ID('adel'), T1 = ID('t1')
let page, look0 = null, both0 = null
try {
  page = await open('dan', 'owner', 'דן')
  ;[look0, both0] = await page.evaluate(() => [S.settings.newLook || 'off', S.settings.apprBoth ?? null])
  /* מתג כבוי — לוח יומי כמו קודם */
  await page.evaluate(() => write('settings/main', { newLook: 'off' }, 'update')); await page.waitForFunction(() => !nlOn())
  await page.evaluate(() => { S.f.taskView = 'lanes'; S.f.taskViewInit = false; go('tasks') }); await page.waitForTimeout(500)
  assert(await page.evaluate(() => S.f.taskView === 'lanes'), 'מתג כבוי: משימות נפתחות בלוח יומי, כמו קודם')
  await page.evaluate(async ([C, AS, AD, T1, RUN]) => {
    await write('settings/main', { newLook: 'all' }, 'update')
    await write('clients/' + C, { id: C, name: 'לקוח עיצוב ' + RUN, division: 'finance', status: 'open', stage: 'signed_collecting_docs', log: [], createdAt: stamp() })
    await write('approvals/' + AS, { id: AS, kind: 'submission', status: 'pending', clientId: C, bank: 'גוף בדיקה', label: 'לקוח עיצוב ' + RUN + ' → גוף בדיקה', at: stamp(), by: 'hadas', byResp: 'hadas', to: ['test@example.com'], files: [] }, 'create')
    await write('approvals/' + AD, { id: AD, kind: 'delete', status: 'pending', coll: 'tasks', docId: 'nope-' + RUN, label: 'משימה למחיקה ' + RUN, at: stamp(), by: 'hadas', byResp: 'hadas' }, 'create')
    await write('tasks/' + T1, { id: T1, title: 'משימת עיצוב ' + RUN, resp: 'dan', assignee: S.me.id, status: 'open', dueDate: today(), createdAt: stamp() }, 'create')
  }, [C, AS, AD, T1, RUN])
  await page.waitForFunction(([AS, AD, T1]) => nlOn() && S.approvals.has(AS) && S.approvals.has(AD) && S.tasks.has(T1), [AS, AD, T1])
  /* 9.5 */
  await page.evaluate(() => { localStorage.removeItem('harel-taskview-' + S.me.id); S.f.taskView = 'lanes'; S.f.taskViewInit = false; go('tasks') }); await page.waitForTimeout(600)
  assert(await page.evaluate(() => S.f.taskView === 'mine' && !!document.querySelector('[data-act="nlTaskTable"]')), 'מתג דלוק: משימות נפתחות כרשימה (באיחור / היום / בהמשך)')
  await page.click('[data-tv="lanes"]'); await page.waitForTimeout(400)
  assert(await page.evaluate(() => S.f.taskView === 'lanes' && localStorage.getItem('harel-taskview-' + S.me.id) === 'lanes'), '"לוח יומי" נשאר לשונית, והבחירה נשמרת')
  await page.reload(); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(() => go('tasks')); await page.waitForTimeout(500)
  assert(await page.evaluate(() => S.f.taskView === 'lanes'), 'אחרי רענון — נפתח במה שבחרתי (לוח יומי)')
  await page.click('[data-tv="mine"]'); await page.waitForTimeout(300)
  /* 9.1 */
  await page.evaluate(() => go('day')); await page.waitForSelector('.nlapr', { timeout: 20000 })
  const rows = await page.$$eval('.nlapr', (els) => els.map((e) => ({ t: e.innerText.replace(/\s+/g, ' '), ok: e.querySelector('[data-approkonly]')?.dataset.approkonly || '', open: !!e.querySelector('[data-go="decisions"].btn') })))
  const rs = rows.find((r) => r.ok === AS), rd = rows.find((r) => /משימה למחיקה/.test(r.t))
  assert(rs && /מסמכים להגשה:/.test(rs.t) && rs.open, '"מחכות להחלטה שלך": מסמכים להגשה — "לאשר" + "לפתוח"')
  assert(!rd || (!rd.ok && rd.open), 'מחיקה — רק "לפתוח", בלי "לאשר"')
  if (SHOT) { await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => document.querySelector('.nlapr').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); await page.screenshot({ path: SHOT + '/dd-appr-390.png' }); await page.setViewportSize({ width: 1280, height: 900 }) }
  await page.evaluate(() => { window.subMoveApproved = async () => true; window.procReach = async () => {} })
  await page.click(`[data-approkonly="${AS}"]`)
  await page.waitForFunction((AS) => S.approvals.get(AS).status === 'approved', AS, { timeout: 15000 })
  assert(await page.evaluate((AS) => { const a = S.approvals.get(AS); return a.noSend === true && !a.sentAt }, AS), '"לאשר" → אושר בלי שליחה (noSend), כמו "אשר מסמכים" — לא יצא כלום לגוף')
  /* 9.4 */
  const hadas = await open('hadas', 'admin', 'הדס')
  await hadas.evaluate(() => go('day')); await hadas.waitForTimeout(1200)
  const att = await hadas.evaluate(() => { const v = document.querySelector('.vday'); const cards = [...v.querySelectorAll('.attcard')]; const all = [...v.querySelectorAll('section.card')]; return { n: cards.length, idx: cards.length ? all.indexOf(cards[0]) : -1 } })
  assert(att.n === 1 && att.idx >= 0 && att.idx <= 1, 'הדס: שעון המשמרת בראש "היום שלי", פעם אחת (מקום ' + att.idx + ')')
  if (SHOT) { await hadas.setViewportSize({ width: 390, height: 844 }); await hadas.waitForTimeout(300); await hadas.screenshot({ path: SHOT + '/dd-att-390.png' }) }
  for (const vp of [{ width: 390, height: 844 }, { width: 768, height: 1000 }, { width: 1280, height: 900 }]) {
    for (const v of ['day', 'tasks']) {
      await page.setViewportSize(vp); await page.evaluate((v) => go(v), v); await page.waitForTimeout(400)
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      assert(ov <= 1, vp.width + 'px ' + v + ' — בלי גלילה לרוחב')
    }
  }
  assert(!page.errs.length && !hadas.errs.length, 'בלי שגיאות בדף' + (page.errs.length ? ': ' + page.errs[0] : hadas.errs.length ? ': ' + hadas.errs[0] : ''))
  console.log('הכל עבר')
} finally {
  if (page) await page.evaluate(async ([C, AS, AD, T1, look0]) => {
    await write('clients/' + C, { deletedAt: stamp(), deletedBy: 'e2e' }, 'update').catch(() => {})
    for (const a of [AS, AD]) await write('approvals/' + a, { deletedAt: stamp(), deletedBy: 'e2e' }, 'update').catch(() => {})
    await write('tasks/' + T1, { deletedAt: stamp(), deletedBy: 'e2e' }, 'update').catch(() => {})
    await write('settings/main', { newLook: look0 }, 'update').catch(() => {})
  }, [C, AS, AD, T1, look0]).catch(() => {})
  await b.close()
}
