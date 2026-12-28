/**
 * 🎨 מראה חדש — חלק ב1 (דן 27/12: "שכל העיצובים יהיו תואמים לסשן"): "היום שלי" של דן לפי הקנבס + אימוג׳י בתפריט + צבע לכל סוג הלוואה.
 * נתונים סינתטיים בלבד. מתג כבוי = "היום שלי" כמו קודם (הקוביות, בלי .nld, בלי אימוג׳י) · "רק אצלי" = רק דן
 * נכנס החודש = אותו סכום של "נגבה מתחילת החודש" · לחיצה = השורות · תיקים לפי סוג (צבע לכל סוג) → פירוט · להיום · מחכה לך · הצפייה לא כותבת · 390 / 768 / 1280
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
const P = 'e2enlb-', ids = []
let dan, had, look0
const day = async (pg) => { await pg.evaluate(() => { S.f.dayClassic = false; go('day') }); await pg.waitForSelector('.vday', { timeout: 15000 }); await pg.waitForTimeout(300) }
try {
  dan = await open('dan', 'owner', 'דן')
  look0 = await dan.page.evaluate(() => S.settings.newLook || 'off')
  const T = await dan.page.evaluate(() => today())
  const made = await dan.page.evaluate(async ([P, RUN, T]) => {
    const W = (coll, k, x) => write(coll + '/' + P + k + '-' + RUN, { id: P + k + '-' + RUN, createdAt: stamp(), ...x }, 'set')
    await W('clients', 'car', { name: 'בדיקה סוג רכב', division: 'finance', status: 'open', stage: 'submitted', proc: { type: 'car', step: 'decision' }, fee: 3000, log: [] })
    await W('clients', 'prv', { name: 'בדיקה סוג פרטית Test Ltd', division: 'finance', status: 'open', stage: 'submitted', proc: { type: 'private', step: 'decision' }, fee: 4000, log: [] })
    await W('clients', 'biz', { name: 'בדיקה סוג עסקים', division: 'finance', status: 'open', stage: 'submitted', proc: { type: 'business', step: 'decision' }, fee: 6000, log: [] })
    await W('transactions', 'tx', { nature: 'income', division: 'finance', date: T, net: 1000, gross: 1180, clientId: P + 'car-' + RUN, counterparty: 'בדיקה סוג רכב' })
    await W('tasks', 'tk', { title: 'משימת בדיקה מראה חדש', due: T, time: '10:00', status: 'open', resp: 'dan', priority: 'normal' })
    await W('tasks', 'late', { title: 'משימת בדיקה באיחור', due: addDays(T, -2), status: 'open', resp: 'dan', priority: 'normal' })
    await new Promise((r) => setTimeout(r, 1500))
    return true
  }, [P, RUN, T])
  ids.push(...['car', 'prv', 'biz'].map((k) => 'clients/' + P + k + '-' + RUN), 'transactions/' + P + 'tx-' + RUN, 'tasks/' + P + 'tk-' + RUN, 'tasks/' + P + 'late-' + RUN)
  ok(made, 'נתונים סינתטיים: 3 תיקים (רכב / פרטית / עסקים), תקבול היום, משימה להיום ומשימה באיחור')
  const snap0 = JSON.stringify(await Promise.all(ids.map((p) => dan.page.evaluate((p) => { const [c, i] = p.split('/'); return S[c].get(i) }, p))))
  // 1. כבוי = כמו קודם
  await dan.page.evaluate(() => write('settings/main', { newLook: 'off' }, 'update')); await dan.page.waitForTimeout(400); await day(dan.page)
  ok(await dan.page.evaluate(() => !document.documentElement.classList.contains('nl') && !document.querySelector('.nld') && !!document.querySelector('[data-ddrill$=":colMonth"]')), 'מתג כבוי: "היום שלי" כמו קודם — הקוביות, בלי הפריסה החדשה')
  ok(await dan.page.evaluate(() => getComputedStyle(document.querySelector('#tabs [data-tab="day"]'), '::before').content === '""' || getComputedStyle(document.querySelector('#tabs [data-tab="day"]'), '::before').content === 'none'), 'מתג כבוי: התפריט עם האייקונים הקיימים (בלי אימוג׳י)')
  // 2. רק אצלי
  await dan.page.evaluate(() => write('settings/main', { newLook: 'dan' }, 'update')); await dan.page.waitForTimeout(500); await day(dan.page)
  ok(await dan.page.evaluate(() => document.documentElement.classList.contains('nl') && !!document.querySelector('.nld') && !!document.querySelector('.nlband .nlhero')), '"רק אצלי": הפריסה החדשה — "נכנס החודש" גדול למעלה')
  ok(await dan.page.evaluate(() => /☀️/.test(getComputedStyle(document.querySelector('#tabs [data-tab="day"]'), '::before').content) && /🎯/.test(getComputedStyle(document.querySelector('#tabs [data-tab="leads"]'), '::before').content)), 'אימוג׳י לכל אזור בתפריט (☀️ היום שלי · 🎯 לידים)')
  const H = await dan.page.evaluate(() => { const D = danDayData(), A = nlAllMoney(D); return { got: A.got, txt: document.querySelector('.nlhero .nlbig').textContent, key: document.querySelector('.nlhero').dataset.ddrill } })
  ok(H.txt.replace(/[^\d]/g, '') === String(Math.round(H.got)) && H.got >= 1180, 'נכנס החודש = אותו סכום של "נגבה מתחילת החודש" (כולל התקבול הסינתטי)')
  await dan.page.click('.nlhero'); await dan.page.waitForSelector('#dform, .drawer', { timeout: 5000 }).catch(() => {})
  ok(await dan.page.evaluate(() => /בדיקה סוג רכב/.test(document.body.textContent) && /נגבה מתחילת החודש/.test(document.body.textContent)), 'לחיצה על "נכנס החודש" → השורות שמרכיבות אותו')
  await dan.page.keyboard.press('Escape'); await day(dan.page)
  ok(await dan.page.evaluate(() => ['forecast', 'signMonth', 'colToday'].every((k) => document.querySelector('.nlrows [data-ddrill$=":' + k + '"]'))), 'שורות: צפוי עד סוף החודש · נחתם החודש · נגבה היום — כל אחת נפתחת')
  const K = await dan.page.evaluate(() => [...document.querySelectorAll('.nlleg-i')].map((b) => ({ k: b.dataset.ddrill, t: b.textContent, c: getComputedStyle(b.querySelector('i')).backgroundColor })))
  ok(K.some((x) => x.k === 'kind:רכב') && K.some((x) => x.k === 'kind:פרטית') && K.some((x) => x.k === 'kind:עסקים'), 'תיקים פתוחים לפי סוג — רכב, פרטיים, עסקים')
  ok(new Set(K.map((x) => x.c)).size === K.length, 'צבע קבוע ושונה לכל סוג הלוואה')
  await dan.page.click('.nlleg-i[data-ddrill="kind:רכב"]'); await dan.page.waitForTimeout(400)
  ok(await dan.page.evaluate(() => /תיקים פתוחים · רכב/.test(document.body.textContent) && /בדיקה סוג רכב/.test(document.body.textContent) && !/בדיקה סוג עסקים/.test([...document.querySelectorAll('[data-client]')].filter((e) => e.closest('table')).map((e) => e.textContent).join(' '))), 'לחיצה על "רכב" → רק תיקי הרכב')
  await dan.page.keyboard.press('Escape'); await day(dan.page)
  ok(await dan.page.evaluate(() => /משימת בדיקה מראה חדש/.test(document.querySelector('.nld').textContent)), '"להיום": המשימה של היום')
  ok(await dan.page.evaluate(() => { const r = [...document.querySelectorAll('.nld .nlrow')].find((e) => /משימות באיחור/.test(e.textContent)); return !!r && +r.querySelector('b').textContent >= 1 && r.dataset.go === 'tasks:late' }), '"מחכה לך": משימות באיחור → לרשימה')
  ok(await dan.page.evaluate(() => !!document.querySelector('[data-go="decisions"]') && !!document.querySelector('details[data-danmore]')), 'ההחלטות שלי ו"עוד ▾" (כל מה שהיה במסך) — נשארו')
  // 3. הצפייה לא כותבת
  const snap1 = JSON.stringify(await Promise.all(ids.map((p) => dan.page.evaluate((p) => { const [c, i] = p.split('/'); return S[c].get(i) }, p))))
  ok(snap0 === snap1, 'הצפייה והלחיצות לא שינו אף רשומה')
  // 4. עובדת אחרת — "רק אצלי"
  had = await open('hadas', 'admin', 'הדס'); await day(had.page)
  ok(await had.page.evaluate(() => !document.documentElement.classList.contains('nl') && !document.querySelector('.nld')), '"רק אצלי" — אצל הדס הכל כמו קודם')
  // 5. מסכים
  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await dan.page.setViewportSize({ width: w, height: h }); await day(dan.page)
    ok(await dan.page.evaluate((w) => document.documentElement.scrollWidth <= w + 2, w), w + 'px — בלי גלילה לרוחב')
    if (SHOTS) await dan.page.screenshot({ path: SHOTS + '/nlb1-' + w + '.png', fullPage: false })
  }
  await dan.page.setViewportSize({ width: 1280, height: 900 })
  // 6. כיבוי מחזיר
  await dan.page.evaluate(() => write('settings/main', { newLook: 'off' }, 'update')); await dan.page.waitForTimeout(500); await day(dan.page)
  ok(await dan.page.evaluate(() => !document.documentElement.classList.contains('nl') && !document.querySelector('.nld')), 'כבוי → "היום שלי" הישן חוזר')
  ok(!dan.errs.length && !had.errs.length, 'בלי שגיאות ' + [...dan.errs, ...had.errs].join(' | '))
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  if (dan) await dan.page.evaluate(async ([ids, look0]) => { await write('settings/main', { newLook: look0 }, 'update').catch(() => {}); for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {}) }, [ids, look0]).catch(() => {})
  await b.close()
}
console.log(process.exitCode ? '\nנכשל' : '\n✓ הכל עבר')
