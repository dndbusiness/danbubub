/**
 * 🎨 מראה חדש — חלק ב2 (דן 27/12: "תמשיך לכל החלקים"): לידים לפי הקנבס (PhoneLeads / DeskLeads), מאחורי אותו מתג.
 * נתונים סינתטיים בלבד. כבוי = כמו קודם · "רק אצלי": "לטיפול" — חדשים + לחזור אליהם, סוג בצבע, סכום, נקודה כחולה, חיוג · כרטיס ליד: סוג / סכום / מתי
 * תור / לוח / סיכום יום נשארים · הצפייה לא כותבת · הדס כמו קודם · 390 / 768 / 1280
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
const P = 'e2enlb2-', ids = []
let dan, had, look0
const leads = async (pg) => { await pg.evaluate(() => { S.f.leadView = ''; go('leads') }); await pg.waitForTimeout(500) }
try {
  dan = await open('dan', 'owner', 'דן')
  look0 = await dan.page.evaluate(() => S.settings.newLook || 'off')
  const T = await dan.page.evaluate(() => today())
  await dan.page.evaluate(async ([P, RUN, T]) => {
    const W = (k, x) => write('leads/' + P + k + '-' + RUN, { id: P + k + '-' + RUN, createdAt: stamp(), division: 'finance', source: 'manual', log: [], ...x }, 'set')
    await W('car', { name: 'בדיקת ליד רכב Test Motors', phone: '0500000901', stage: 'new', ctype: 'רכב', amount: 90000 })
    await W('biz', { name: 'בדיקת ליד עסקים', phone: '0500000902', stage: 'new', ctype: 'עסקים', amount: 200000 })
    await W('due', { name: 'בדיקת ליד לחזור', phone: '0500000903', stage: 'followup', ctype: 'פרטית', followUp: T, note: 'מחכה לתלושי שכר' })
    /* ליד עם הערה ארוכה — שורה בלי שבירה לא מרחיבה את המסך בנייד */
    await W('long', { name: 'בדיקת רוחב Long-English-Name-Without-Spaces-Test', phone: '0500000904', stage: 'followup', ctype: 'נכסים', followUp: T, note: 'כתב שהוא מחכה לתלושים של אשתו ולדוח האשראי המעודכן מהבנק, יחזור אלינו ביום חמישי אחרי הצהריים עם כל המסמכים', log: [{ at: stamp(), text: 'כתב שהוא מחכה לתלושים של אשתו ולדוח האשראי המעודכן מהבנק, יחזור אלינו ביום חמישי אחרי הצהריים עם כל המסמכים' }] })
    await new Promise((r) => setTimeout(r, 1500))
  }, [P, RUN, T])
  ids.push(...['car', 'biz', 'due', 'long'].map((k) => 'leads/' + P + k + '-' + RUN))
  ok(true, 'נתונים סינתטיים: ליד רכב חדש, ליד עסקים חדש, ליד פרטית לחזור היום, ליד עם הערה ארוכה ושם בלי רווחים')
  const snapOf = () => Promise.all(ids.map((p) => dan.page.evaluate((p) => { const [c, i] = p.split('/'); return JSON.stringify(S[c].get(i)) }, p))).then(JSON.stringify)
  const snap0 = await snapOf()
  // 1. כבוי
  await dan.page.evaluate(() => write('settings/main', { newLook: 'off' }, 'update')); await dan.page.waitForTimeout(400); await leads(dan.page)
  ok(await dan.page.evaluate(() => !document.querySelector('[data-leadview="todo"]') && !document.querySelector('.nllt') && /לוח מעקב/.test(document.querySelector('h1').textContent)), 'מתג כבוי: לידים כמו קודם — לוח מעקב, בלי "לטיפול"')
  // 2. רק אצלי
  await dan.page.evaluate(() => write('settings/main', { newLook: 'dan' }, 'update')); await dan.page.waitForTimeout(500); await leads(dan.page)
  ok(await dan.page.evaluate(() => document.querySelector('[data-leadview="todo"]')?.getAttribute('aria-pressed') === 'true' && !!document.querySelector('.nllt')), '"רק אצלי": לידים נפתח ב"לטיפול"')
  ok(await dan.page.evaluate(() => ['list', 'board', 'day'].every((k) => document.querySelector('[data-leadview="' + k + '"]'))), 'תור · לוח · סיכום יום — נשארו במקטע')
  const R = await dan.page.evaluate((P) => { const secs = [...document.querySelectorAll('.nllsec')]; const row = (id) => document.querySelector('.nllm[data-leadopen^="' + P + id + '"]')?.closest('.nllr')
    return { heads: secs.map((s) => s.querySelector('h2').textContent), car: row('car')?.textContent, carSec: row('car')?.closest('.nllsec').querySelector('h2').textContent, due: row('due')?.closest('.nllsec').querySelector('h2').textContent, dueTxt: row('due')?.textContent,
      cCar: row('car') && getComputedStyle(row('car').querySelector('.nlla')).backgroundColor, cBiz: row('biz') && getComputedStyle(row('biz').querySelector('.nlla')).backgroundColor, dot: !!row('car')?.querySelector('.nlldot'), dotDue: !!row('due')?.querySelector('.nlldot'), tel: row('car')?.querySelector('a.nllc')?.getAttribute('href') } }, P)
  ok(/חדשים/.test(R.heads[0]) && /לחזור אליהם/.test(R.heads[1]), 'שני אזורים כמו בקנבס: חדשים · לחזור אליהם')
  ok(/חדשים/.test(R.carSec || '') && /רכב, 90,000/.test(R.car || '') && /🚗/.test(R.car || ''), 'ליד חדש: 🚗 + "רכב, 90,000 ₪"')
  ok(/לחזור אליהם/.test(R.due || '') && /היום/.test(R.dueTxt || '') && /מחכה לתלושי שכר/.test(R.dueTxt || ''), 'לחזור אליהם: "היום" + הסטטוס והערה אחרונה')
  ok(R.cCar && R.cBiz && R.cCar !== R.cBiz, 'צבע שונה לכל סוג הלוואה (רכב / עסקים)')
  ok(R.dot && !R.dotDue, 'נקודה כחולה רק על ליד חדש')
  ok(R.tel === 'tel:0500000901', 'כפתור חיוג לכל שורה')
  await dan.page.click('.nllm[data-leadopen^="' + P + 'car"]'); await dan.page.waitForTimeout(600)
  ok(await dan.page.evaluate(() => S.view.tab === 'lead' && /רכב, 90,000/.test(document.querySelector('.nllhead')?.textContent || '') && /נכנס/.test(document.querySelector('.nllhead').textContent)), 'לחיצה → כרטיס הליד, ובראשו: סוג, סכום, מתי נכנס')
  ok(await dan.page.evaluate(() => /אימות פרטים|מה היה|סטטוס/.test(document.body.textContent) && !!document.querySelector('a[href^="tel:"]')), 'כרטיס הליד — כל מה שהיה בו נשאר (חיוג, סטטוס, אימות פרטים)')
  await dan.page.evaluate(() => { S.f.leadView = 'list'; go('leads') }); await dan.page.waitForTimeout(500)
  ok(await dan.page.evaluate(() => !!document.querySelector('table.leads') && !!document.querySelector('table.leads .nlla')), 'תור: הטבלה המלאה נשארה (סינון, הקצאה), עם סוג ההלוואה בעיגול')
  const snap1 = await snapOf()
  ok(snap0 === snap1, 'הצפייה והלחיצות לא שינו אף ליד')
  had = await open('hadas', 'admin', 'הדס'); await leads(had.page)
  ok(await had.page.evaluate(() => !document.querySelector('[data-leadview="todo"]') && !document.querySelector('.nllt')), '"רק אצלי" — אצל הדס הלידים כמו קודם')
  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await dan.page.setViewportSize({ width: w, height: h }); await leads(dan.page)
    ok(await dan.page.evaluate((w) => document.documentElement.scrollWidth <= w + 2 && !!document.querySelector('.nllt'), w), w + 'px — "לטיפול" בלי גלילה לרוחב (גם עם הערה ארוכה)')
    if (SHOTS) await dan.page.screenshot({ path: SHOTS + '/nlb2-' + w + '.png', fullPage: false })
  }
  /* נייד אמיתי (isMobile): דף רחב מהמסך מתכווץ — כך זה נמדד בבדיקה החיצונית */
  { const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Jerusalem' }); await ctx.addCookies(await dan.page.context().cookies()); const pg = await ctx.newPage()
    await pg.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
    await pg.goto(dan.page.url()); await pg.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 }); await leads(pg)
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= 392 && innerWidth <= 392 && !!document.querySelector('.nllt')), 'טלפון אמיתי 390 — הדף לא מתכווץ ולא רחב מהמסך (' + await pg.evaluate(() => document.documentElement.scrollWidth + '/' + innerWidth) + ')')
    await ctx.close() }
  await dan.page.setViewportSize({ width: 1280, height: 900 })
  await dan.page.evaluate(() => write('settings/main', { newLook: 'off' }, 'update')); await dan.page.waitForTimeout(500); await leads(dan.page)
  ok(await dan.page.evaluate(() => !document.querySelector('.nllt') && /לוח מעקב/.test(document.querySelector('h1').textContent)), 'כבוי → הלידים הישנים חוזרים')
  ok(!dan.errs.length && !had.errs.length, 'בלי שגיאות ' + [...dan.errs, ...had.errs].join(' | '))
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  if (dan) await dan.page.evaluate(async ([ids, look0]) => { await write('settings/main', { newLook: look0 }, 'update').catch(() => {}); for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {}) }, [ids, look0]).catch(() => {})
  await b.close()
}
console.log(process.exitCode ? '\nנכשל' : '\n✓ הכל עבר')
