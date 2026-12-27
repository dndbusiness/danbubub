/**
 * הרשימה האדומה — ע22 (27/12, מאחורי המתג "🎨 מראה חדש"): כרטיס משכנתא — 7 שלבים בתצוגה, כל 16 השלבים בפנים עם התאריכים. נתונים סינתטיים בלבד.
 * כבוי — 16 שלבים כמו קודם · דלוק — 7 קבוצות (מכירה … גבייה וסיום), הנוכחית מסומנת, "שלב N מתוך 7" בראש הכרטיס, 7 פסים · "כל 16 השלבים" נפתח → אותם 16 עם התאריכים
 * לחיצה על קבוצה = הפאנל של השלב שלה · פרטית / רכב — כמו קודם · התיק לא נכתב · 390 / 768 / 1280
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const ok = (c, m) => { if (!c) { console.error('✗ ' + m); process.exitCode = 1 } else console.log('✓ ' + m) }
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const RUN = Date.now().toString(36)
const SHOTS = process.env.SHOTS || ''
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const open = async (k, r, l) => { const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' }); await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(k, r, l), url: BASE }])
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.addInitScript(([k, l]) => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: k, label: l })) }, [k, l])
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 }); return { page, errs } }
const P = 'e2em7-' + RUN
let dan, look0
try {
  dan = await open('dan', 'owner', 'דן'); const pg = dan.page
  look0 = await pg.evaluate(() => S.settings.newLook || 'off')
  await pg.evaluate(async (P) => {
    const hist = { sale: { start: '2026-11-01T10:00:00Z', done: '2026-11-02T10:00:00Z' }, docs: { start: '2026-11-02T10:00:00Z', done: '2026-11-05T10:00:00Z' }, docsReview: { start: '2026-11-05T10:00:00Z', done: '2026-11-06T10:00:00Z' }, analysis: { start: '2026-11-06T10:00:00Z', done: '2026-11-08T10:00:00Z' }, prep: { start: '2026-11-08T10:00:00Z' } }
    await write('clients/' + P, { id: P, name: 'בדיקת 7 שלבים ' + P.slice(-4), division: 'finance', status: 'open', stage: 'signed_collecting_docs', product: 'mortgage', resp: 'hadas', proc: { type: 'mortgage', step: 'prep', hist }, createdAt: stamp(), log: [] }, 'set')
    await write('clients/' + P + 'p', { id: P + 'p', name: 'בדיקת 7 פרטית ' + P.slice(-4), division: 'finance', status: 'open', stage: 'submitted', product: 'private_loan', resp: 'nissim', proc: { type: 'private', step: 'submit', hist: {} }, createdAt: stamp(), log: [] }, 'set')
  }, P)
  await pg.waitForFunction((P) => S.clients.get(P) && S.clients.get(P + 'p'), P, { timeout: 15000 })
  const snap0 = await pg.evaluate((P) => JSON.stringify(S.clients.get(P)), P)
  await pg.evaluate(() => write('settings/main', { newLook: 'off' }, 'update')); await pg.waitForFunction(() => (S.settings.newLook || 'off') === 'off', null, { timeout: 15000 })
  await pg.evaluate((P) => { S.f.procView = null; go('client', P) }, P); await pg.waitForTimeout(500)
  ok(await pg.evaluate(() => !document.querySelector('.m7') && document.querySelectorAll('#cProc .psteps .pstep').length === 16 && document.querySelectorAll('.chprog i').length === 16), 'כבוי — 16 שלבים כמו קודם')
  await pg.evaluate(() => write('settings/main', { newLook: 'dan' }, 'update')); await pg.waitForFunction(() => S.settings.newLook === 'dan', null, { timeout: 15000 })
  await pg.evaluate((P) => { S.f.procView = null; go('client', P) }, P); await pg.waitForTimeout(500)
  const v = await pg.evaluate(() => ({ g: [...document.querySelectorAll('.m7 button')].map((b) => b.className + ':' + b.querySelector('span').textContent), bars: document.querySelectorAll('.chprog i').length, head: document.querySelector('.chm')?.textContent || '', d16: document.querySelectorAll('#cProc details.p16 .pstep').length, open: document.querySelector('#cProc details.p16')?.open }))
  ok(v.g.length === 7 && v.g[0] === 'done:מכירה' && v.g[1] === 'done:מסמכים' && v.g[2] === 'cur:תוכנית והגשה' && v.g[6] === 'next:גבייה וסיום', '7 קבוצות: מכירה ✓ · מסמכים ✓ · תוכנית והגשה (נוכחי) … גבייה וסיום')
  ok(v.bars === 7 && /שלב 3 מתוך 7/.test(v.head) && /הכנת התיק להגשה/.test(v.head), 'בראש הכרטיס: "תוכנית והגשה · הכנת התיק להגשה · שלב 3 מתוך 7" + 7 פסים')
  ok(v.d16 === 16 && v.open === false, 'כל 16 השלבים בפנים (מקופל)')
  await pg.click('#cProc details.p16 > summary'); await pg.waitForTimeout(200)
  const dates = await pg.evaluate(() => [...document.querySelectorAll('#cProc details.p16 .pstep small')].map((s) => s.textContent))
  ok(dates.length === 5 && dates[0].startsWith('01/11'), 'נפתח → אותם 16 עם התאריכים (' + dates.join(', ') + ')')
  await pg.click('.m7 button:nth-child(2)'); await pg.waitForTimeout(400)
  ok(await pg.evaluate(() => S.f.procView === 'docs' && /איסוף מסמכים/.test(document.querySelector('#cProc .ppanel h3')?.textContent || '')), 'לחיצה על "מסמכים" = הפאנל של השלב')
  await pg.evaluate((P) => { S.f.procView = null; go('client', P + 'p') }, P); await pg.waitForTimeout(500)
  ok(await pg.evaluate(() => !document.querySelector('.m7')), 'פרטית — כמו קודם (בלי 7 שלבים)')
  ok(await pg.evaluate((P) => JSON.stringify(S.clients.get(P)), P) === snap0, 'התיק לא נכתב (תצוגה בלבד)')
  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await pg.setViewportSize({ width: w, height: h }); await pg.evaluate((P) => { S.f.procView = null; go('client', P) }, P); await pg.waitForTimeout(400)
    ok(await pg.evaluate((w) => document.documentElement.scrollWidth <= w + 2 && !!document.querySelector('.m7'), w), w + 'px — בלי גלילה לרוחב')
    if (SHOTS) { await pg.evaluate(() => document.querySelector('#cProc')?.scrollIntoView()); await pg.screenshot({ path: SHOTS + '/red-m7-' + w + '.png' }) }
  }
  ok(!dan.errs.length, 'בלי שגיאות ' + dan.errs.join(' | '))
} finally {
  if (dan) await dan.page.evaluate(async ([P, l]) => { await write('settings/main', { newLook: l }, 'update').catch(() => {}); for (const s of ['', 'p']) await write('clients/' + P + s, { deletedAt: stamp() }, 'update').catch(() => {}) }, [P, look0]).catch(() => {})
  await b.close()
}
