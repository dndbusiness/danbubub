/**
 * 🎨 מראה חדש — חלק ב3 (דן 27/12: "תמשיך לכל החלקים"): משימות ו"היום שלי" של הצוות לפי הקנבס (PhoneTasks / DeskTasks / PhoneRami), מאחורי אותו מתג.
 * נתונים סינתטיים בלבד. כבוי = כמו קודם · משימות כרשימה: באיחור · היום · בהמשך (✓ ועריכה כמו בטבלה; הטבלה בלחיצה) · לוח יומי בלי שינוי
 * "אצל כולם": רמי — הליד הבא + לחזור אליהם + להיום (רק שלו) · הדס — להיום · "הבא" לא כותב · 390 / 768 / 1280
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
const P = 'e2enlb3-', ids = []
let dan, rami, had, look0
const tasks = async (pg, v = 'all') => { await pg.evaluate((v) => { S.f.taskView = v; S.f.taskWho = ''; S.f.nlTaskTable = false; go('tasks') }, v); await pg.waitForTimeout(500) }
const day = async (pg) => { await pg.evaluate(() => go('day')); await pg.waitForSelector('.vday', { timeout: 15000 }); await pg.waitForTimeout(300) }
const setLook = async (l) => { await dan.page.evaluate((l) => write('settings/main', { newLook: l }, 'update'), l); await dan.page.waitForTimeout(600) }
try {
  dan = await open('dan', 'owner', 'דן')
  look0 = await dan.page.evaluate(() => S.settings.newLook || 'off')
  const T = await dan.page.evaluate(() => today())
  await dan.page.evaluate(async ([P, RUN, T]) => {
    const W = (coll, k, x) => write(coll + '/' + P + k + '-' + RUN, { id: P + k + '-' + RUN, createdAt: stamp(), ...x }, 'set')
    await W('clients', 'cl', { name: 'בדיקת משימות Test Ltd', division: 'finance', status: 'open', log: [] })
    await W('tasks', 'late', { title: 'בדיקה משימה באיחור', due: addDays(T, -1), status: 'open', resp: 'dan', priority: 'high', clientId: P + 'cl-' + RUN })
    await W('tasks', 'now', { title: 'בדיקה משימה להיום', due: T, time: '10:00', status: 'open', resp: 'dan', priority: 'normal' })
    await W('tasks', 'later', { title: 'בדיקה משימה מחר', due: addDays(T, 1), status: 'open', resp: 'dan', priority: 'normal' })
    await W('tasks', 'rami', { title: 'בדיקה משימה של רמי', due: T, status: 'open', resp: 'rami', priority: 'normal' })
    await W('leads', 'l1', { name: 'בדיקה ליד ראשון לרמי', phone: '0500000911', division: 'finance', source: 'manual', stage: 'new', ctype: 'עסקים', amount: 200000, resp: 'rami', log: [] })
    await W('leads', 'l2', { name: 'בדיקה ליד לחזור לרמי', phone: '0500000912', division: 'finance', source: 'manual', stage: 'followup', ctype: 'פרטית', followUp: T, resp: 'rami', note: 'מחכה לתלושים', log: [] })
    await new Promise((r) => setTimeout(r, 1500))
  }, [P, RUN, T])
  ids.push('clients/' + P + 'cl-' + RUN, ...['late', 'now', 'later', 'rami'].map((k) => 'tasks/' + P + k + '-' + RUN), ...['l1', 'l2'].map((k) => 'leads/' + P + k + '-' + RUN))
  ok(true, 'נתונים סינתטיים: 3 משימות לדן (אתמול / היום 10:00 / מחר), משימה לרמי, שני לידים של רמי (חדש + לחזור היום)')
  const snapOf = () => Promise.all(ids.map((p) => dan.page.evaluate((p) => { const [c, i] = p.split('/'); return JSON.stringify(S[c].get(i)) }, p))).then(JSON.stringify)
  const snap0 = await snapOf()
  // 1. כבוי
  await setLook('off'); await tasks(dan.page)
  ok(await dan.page.evaluate(() => !document.querySelector('.nltl') && !!document.querySelector('[data-edittask]')?.closest('table')), 'מתג כבוי: משימות כמו קודם — טבלה')
  // 2. רק אצלי
  await setLook('dan'); await tasks(dan.page)
  const R = await dan.page.evaluate((P) => { const row = (k) => [...document.querySelectorAll('.nltr')].find((r) => r.querySelector('[data-taskdone^="' + P + k + '"]'))
    const sec = (k) => row(k)?.closest('.nllsec')?.querySelector('h2')?.textContent || ''; const when = (k) => row(k)?.querySelector('.nltw')?.textContent
    return { late: sec('late'), now: sec('now'), later: sec('later'), wl: when('late'), wn: when('now'), wr: when('later'), cl: /בדיקת משימות Test Ltd/.test(row('late')?.textContent || ''), pill: !!row('late')?.querySelector('.rchip'), edit: !!row('now')?.querySelector('[data-edittask]'), lateRed: row('late')?.querySelector('.nltw')?.classList.contains('late') } }, P)
  ok(/באיחור/.test(R.late) && /היום/.test(R.now) && /בהמשך/.test(R.later), 'משימות כרשימה כמו בקנבס: באיחור · היום · בהמשך')
  ok(R.wl === 'מאתמול' && R.wn === '10:00' && /^מחר/.test(R.wr || ''), 'מתי: "מאתמול" · "10:00" · "מחר"')
  ok(R.lateRed && R.cl && R.pill && R.edit, 'באיחור באדום · שם הלקוח · מי אחראי · ✓ בוצע ועריכה — כמו בטבלה')
  await dan.page.click('[data-act="nlTaskTable"]'); await dan.page.waitForTimeout(400)
  ok(await dan.page.evaluate(() => !document.querySelector('.nltl') && !!document.querySelector('[data-edittask]')?.closest('table') && !!document.querySelector('[data-act="nlTaskList"]')), '"▦ הצג כטבלה" → הטבלה הישנה · "☰ הצג כרשימה" חוזר')
  await dan.page.click('[data-act="nlTaskList"]'); await dan.page.waitForTimeout(400)
  ok(await dan.page.evaluate(() => !!document.querySelector('.nltl')), 'חזרה לרשימה')
  await tasks(dan.page, 'lanes')
  ok(await dan.page.evaluate(() => !document.querySelector('.nltl') && /לוח יומי/.test(document.body.textContent)), 'לוח יומי (מסלולים לפי אדם) — נשאר כמו שהוא')
  rami = await open('rami', 'staff', 'רמי'); await day(rami.page)
  ok(await rami.page.evaluate(() => !document.querySelector('.nlstaff')), '"רק אצלי" — אצל רמי "היום שלי" כמו קודם')
  // 3. אצל כולם
  await setLook('all'); await rami.page.waitForFunction(() => S.settings.newLook === 'all', null, { timeout: 15000 }); await day(rami.page)
  const Q = await rami.page.evaluate(() => ({ on: !!document.querySelector('.nlstaff'), head: document.querySelector('.nlnext small')?.textContent || '', name: document.querySelector('.nlnext h2')?.textContent || '', p: document.querySelector('.nlnext p')?.textContent || '', tel: document.querySelector('.nlnext a[href^="tel:"]')?.getAttribute('href'),
    due: [...document.querySelectorAll('.nlstaff .nlsec')].find((s) => /לחזור אליהם/.test(s.textContent))?.textContent || '', today: [...document.querySelectorAll('.nlstaff .nlsec')].find((s) => /להיום/.test(s.querySelector('h2').textContent))?.textContent || '' }))
  ok(Q.on && /הליד הבא, 1 מתוך 2/.test(Q.head) && /בדיקה ליד ראשון לרמי/.test(Q.name), '"אצל כולם": אצל רמי "הליד הבא, 1 מתוך 2" — הליד החדש ראשון')
  ok(/מחפש הלוואה עסקית של 200,000/.test(Q.p) && Q.tel === 'tel:0500000911', '"מחפש הלוואה עסקית של 200,000 ₪" + חיוג')
  ok(/בדיקה ליד לחזור לרמי/.test(Q.due) && /בדיקה משימה של רמי/.test(Q.today) && !/בדיקה משימה להיום/.test(Q.today), 'לחזור אליהם · להיום — רק של רמי')
  await rami.page.click('[data-act="nlNext"]'); await rami.page.waitForTimeout(400)
  ok(await rami.page.evaluate(() => /2 מתוך 2/.test(document.querySelector('.nlnext small').textContent) && /בדיקה ליד לחזור לרמי/.test(document.querySelector('.nlnext h2').textContent)), '"הבא ←" עובר לליד הבא (רק במסך)')
  ok(await rami.page.evaluate(() => !!document.querySelector('.vday .dayhead') && /הודעות ללקוחות|תקציר בוקר|פתיחת יום/.test(document.body.textContent)), 'כל מה שהיה ב"היום שלי" של רמי נשאר מתחת')
  had = await open('hadas', 'admin', 'הדס'); await had.page.waitForFunction(() => S.settings.newLook === 'all', null, { timeout: 15000 }); await day(had.page)
  ok(await had.page.evaluate(() => !!document.querySelector('.nlstaff') && !document.querySelector('.nlnext')), '"אצל כולם": אצל הדס "להיום" למעלה (אין לה לידים — בלי "הליד הבא")')
  ok(snap0 === await snapOf(), 'הצפייה והלחיצות לא שינו אף רשומה')
  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await rami.page.setViewportSize({ width: w, height: h }); await day(rami.page)
    await dan.page.setViewportSize({ width: w, height: h }); await tasks(dan.page)
    ok(await rami.page.evaluate((w) => document.documentElement.scrollWidth <= w + 2, w) && await dan.page.evaluate((w) => document.documentElement.scrollWidth <= w + 2 && !!document.querySelector('.nltl'), w), w + 'px — משימות ו"היום שלי" של רמי בלי גלילה לרוחב')
    if (SHOTS) { await rami.page.screenshot({ path: SHOTS + '/nlb3-rami-' + w + '.png' }); await dan.page.screenshot({ path: SHOTS + '/nlb3-tasks-' + w + '.png' }) }
  }
  await setLook('off'); await rami.page.waitForFunction(() => (S.settings.newLook || 'off') === 'off', null, { timeout: 15000 }); await day(rami.page); await tasks(dan.page)
  ok(await rami.page.evaluate(() => !document.querySelector('.nlstaff')) && await dan.page.evaluate(() => !document.querySelector('.nltl')), 'כבוי → הכל כמו קודם')
  ok(!dan.errs.length && !rami.errs.length && !had.errs.length, 'בלי שגיאות ' + [...dan.errs, ...rami.errs, ...had.errs].join(' | '))
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  if (dan) await dan.page.evaluate(async ([ids, look0]) => { await write('settings/main', { newLook: look0 }, 'update').catch(() => {}); for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {}) }, [ids, look0]).catch(() => {})
  await b.close()
}
console.log(process.exitCode ? '\nנכשל' : '\n✓ הכל עבר')
