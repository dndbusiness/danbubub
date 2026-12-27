/**
 * הרשימה האדומה — ע19 (27/12): "⏳ מחכה ללקוח" בכרטיס לקוח (מאחורי המתג "🎨 מראה חדש"). נתונים סינתטיים בלבד.
 * מתג כבוי — אין כפתור · דלוק — "⏳ מחכה ללקוח" → מה מחכים + תאריך תזכורת → באנר בכרטיס + משימה לאחראי בתאריך + יומן · ברשימת הלקוחות "⏳ מחכה ללקוח"
 * עדכון = אותה משימה (לא כפולה) · "✓ הלקוח השלים" → המשימה נסגרת, waitHist · לא נשלח שום דבר ללקוח (תיבת היוצא לא גדלה) · 390 / 768 / 1280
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
const P = 'e2ewc-' + RUN
let dan, look0
const outN = (pg) => pg.evaluate(() => live(S.outbox).length + (S.waMsgs ? live(S.waMsgs).length : 0))
try {
  dan = await open('dan', 'owner', 'דן'); const pg = dan.page
  look0 = await pg.evaluate(() => S.settings.newLook || 'off')
  await pg.evaluate(async (P) => { await write('clients/' + P, { id: P, name: 'בדיקת מחכה ללקוח ' + P.slice(-4), phone: '0500000003', division: 'finance', status: 'open', stage: 'docs', product: 'mortgage', resp: 'hadas', createdAt: stamp(), log: [] }, 'set') }, P)
  await pg.waitForFunction((P) => S.clients.get(P), P, { timeout: 15000 })
  await pg.evaluate(() => write('settings/main', { newLook: 'off' }, 'update')); await pg.waitForFunction(() => (S.settings.newLook || 'off') === 'off', null, { timeout: 15000 })
  await pg.evaluate((P) => go('client', P), P); await pg.waitForTimeout(500)
  ok(await pg.evaluate(() => !document.querySelector('[data-waitset]')), 'מתג כבוי — אין כפתור "מחכה ללקוח"')
  await pg.evaluate(() => write('settings/main', { newLook: 'dan' }, 'update')); await pg.waitForFunction(() => S.settings.newLook === 'dan', null, { timeout: 15000 })
  await pg.evaluate((P) => go('client', P), P); await pg.waitForTimeout(500)
  const out0 = await outN(pg)
  await pg.click('.chacts [data-waitset]'); await pg.waitForSelector('#dform')
  await pg.click('#dsave'); await pg.waitForTimeout(300)
  ok(await pg.evaluate(() => /לכתוב מה מחכים/.test(document.querySelector('#derr')?.textContent || '')), 'בלי "מה מחכים" — לא נשמר')
  await pg.fill('#d_what', 'תלושי שכר 3 חודשים'); await pg.fill('#d_remindAt', '2027-01-04'); await pg.click('#dsave')
  await pg.waitForFunction((P) => S.clients.get(P).waitClient && S.clients.get(P).waitClient.on, P, { timeout: 15000 })
  const c1 = await pg.evaluate((P) => S.clients.get(P).waitClient, P)
  ok(c1.what === 'תלושי שכר 3 חודשים' && c1.remindAt === '2027-01-04', 'נשמר בתיק: מה מחכים + תאריך')
  await pg.waitForFunction((P) => live(S.tasks).some((t) => t.clientId === P && t.ruleKey && t.ruleKey.startsWith('waitcl:')), P, { timeout: 15000 })
  const t1 = await pg.evaluate((P) => live(S.tasks).filter((t) => t.clientId === P && t.ruleKey && t.ruleKey.startsWith('waitcl:')), P)
  ok(t1.length === 1 && t1[0].due === '2027-01-04' && t1[0].resp === 'hadas' && t1[0].status === 'open', 'משימת תזכורת לאחראי (הדס) בתאריך')
  await pg.waitForTimeout(500)
  ok(await pg.evaluate(() => /מחכה ללקוח/.test(document.querySelector('#waitBanner')?.textContent || '') && /תלושי שכר/.test(document.querySelector('#waitBanner').textContent)), 'באנר בכרטיס')
  await pg.click('#waitBanner [data-waitset]'); await pg.waitForSelector('#dform'); await pg.fill('#d_remindAt', '2027-01-06'); await pg.click('#dsave')
  await pg.waitForFunction((P) => S.clients.get(P).waitClient.remindAt === '2027-01-06', P, { timeout: 15000 }); await pg.waitForTimeout(600)
  const t2 = await pg.evaluate((P) => live(S.tasks).filter((t) => t.clientId === P && t.ruleKey && t.ruleKey.startsWith('waitcl:')), P)
  ok(t2.length === 1 && t2[0].due === '2027-01-06', 'עדכון = אותה משימה, תאריך חדש (לא כפולה)')
  await pg.evaluate(() => { S.f.clTable = false; go('clients') }); await pg.waitForTimeout(600)
  const inList = await pg.evaluate((P) => { const r = document.querySelector('.nlcr [data-client="' + P + '"]'); return r ? /מחכה ללקוח/.test(r.textContent) : null }, P)
  ok(inList !== false, 'ברשימת הלקוחות (מראה חדש): "⏳ מחכה ללקוח"' + (inList === null ? ' (התיק לא בעמוד הנוכחי)' : ''))
  await pg.evaluate((P) => go('client', P), P); await pg.waitForTimeout(500)
  await pg.click('#waitBanner [data-waitdone]')
  await pg.waitForFunction((P) => !S.clients.get(P).waitClient.on, P, { timeout: 15000 }); await pg.waitForTimeout(800)
  const c3 = await pg.evaluate((P) => { const c = S.clients.get(P); return { hist: (c.waitHist || []).length, done: live(S.tasks).filter((t) => t.clientId === P && t.ruleKey && t.ruleKey.startsWith('waitcl:')).every((t) => t.status === 'done'), log: (c.log || []).some((l) => /הלקוח השלים/.test(l.text || '')), banner: !!document.querySelector('#waitBanner') } }, P)
  ok(c3.hist === 1 && c3.done && c3.log && !c3.banner, '"✓ הלקוח השלים" → המשימה נסגרה, נשמר בהיסטוריה וביומן, הבאנר ירד')
  ok(await outN(pg) === out0, 'לא נשלח שום דבר ללקוח (תיבת היוצא לא גדלה)')
  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await pg.setViewportSize({ width: w, height: h }); await pg.evaluate((P) => go('client', P), P); await pg.waitForTimeout(400)
    ok(await pg.evaluate((w) => document.documentElement.scrollWidth <= w + 2 && !!document.querySelector('.chacts [data-waitset]'), w), w + 'px — בלי גלילה לרוחב')
    if (SHOTS) await pg.screenshot({ path: SHOTS + '/red-wait-' + w + '.png' })
  }
  ok(!dan.errs.length, 'בלי שגיאות ' + dan.errs.join(' | '))
} finally {
  if (dan) await dan.page.evaluate(async ([P, l]) => { await write('settings/main', { newLook: l }, 'update').catch(() => {}); for (const t of live(S.tasks).filter((t) => t.clientId === P)) await write('tasks/' + t.id, { deletedAt: stamp() }, 'update').catch(() => {}); await write('clients/' + P, { deletedAt: stamp() }, 'update').catch(() => {}) }, [P, look0]).catch(() => {})
  await b.close()
}
