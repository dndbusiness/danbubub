/**
 * 🎨 מראה חדש — חלק ד (דן 27/12: "תמשיך לכל החלקים"): רשימת הלקוחות לפי הקנבס (PhoneClients / DeskClients), מאחורי אותו מתג.
 * נתונים סינתטיים בלבד. כבוי = טבלה כמו קודם · שורה לתיק: עיגול בצבע הסוג, "סוג, סכום", שלב + כמה זמן לא זז, "⚠ חסרים" בכתום, מצב, אחראי
 * "▦ הצג כטבלה" מחזיר · לחיצה = כרטיס הלקוח · הצפייה לא כותבת · 390 / 768 / 1280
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
const P = 'e2enld-', ids = []
let dan, look0
const setLook = async (l) => { await dan.page.evaluate((l) => write('settings/main', { newLook: l }, 'update'), l); await dan.page.waitForFunction((l) => (S.settings.newLook || 'off') === l, l, { timeout: 15000 }) }
const list = async () => { await dan.page.evaluate((P) => { S.f.clientView = 'table'; S.f.clientQ = 'בדיקת מראה ' + P.slice(0, 5); S.f.clTable = false; go('clients') }, P); await dan.page.waitForTimeout(600) }
try {
  dan = await open('dan', 'owner', 'דן')
  look0 = await dan.page.evaluate(() => S.settings.newLook || 'off')
  await dan.page.evaluate(async ([P, RUN]) => {
    const W = (coll, id, x) => write(coll + '/' + id, { id, createdAt: stamp(), ...x }, 'set')
    await W('clients', P + 'car-' + RUN, { name: 'בדיקת מראה e2enl רכב Test', division: 'finance', status: 'open', stage: 'signed_collecting_docs', proc: { type: 'car' }, resp: 'dan', nextAction: { text: 'להתקשר לשמאי בדיקה', date: today() }, log: [] })
    await W('intakes', P + 'car-' + RUN, { clientId: P + 'car-' + RUN, request: { amount: 90000 } })
    await W('clients', P + 'sub-' + RUN, { name: 'בדיקת מראה e2enl הוגש', division: 'finance', status: 'open', stage: 'submitted', product: 'mortgage', log: [] })
    await W('tasks', P + 'tsk-' + RUN, { title: 'לבקש תלוש מעודכן בדיקה', clientId: P + 'sub-' + RUN, resp: 'hadas', due: today(), status: 'open', priority: 'normal' })
    await new Promise((r) => setTimeout(r, 1500))
  }, [P, RUN])
  ids.push('tasks/' + P + 'tsk-' + RUN, 'clients/' + P + 'car-' + RUN, 'clients/' + P + 'sub-' + RUN, 'intakes/' + P + 'car-' + RUN)
  ok(true, 'נתונים סינתטיים: תיק רכב 90,000 ₪, ותיק "הוגש" בלי גוף')
  const snapOf = () => Promise.all(ids.map((p) => dan.page.evaluate((p) => { const [c, i] = p.split('/'); return JSON.stringify(S[c].get(i)) }, p))).then(JSON.stringify)
  const snap0 = await snapOf()
  await setLook('off'); await list()
  const offN = await dan.page.evaluate(() => document.querySelectorAll('tr[data-client]').length)
  ok(offN === 2 && await dan.page.evaluate(() => !document.querySelector('.nlcl')), 'מתג כבוי: לקוחות כמו קודם — טבלה (2 שורות)')
  await setLook('dan'); await list()
  const R = await dan.page.evaluate((P) => { const row = (k) => document.querySelector('.nlcr [data-client^="' + P + k + '"]')?.closest('.nlcr'); const car = row('car'), sub = row('sub')
    return { n: document.querySelectorAll('.nlcr').length, carAva: car?.querySelector('.nlla')?.getAttribute('style') || '', carTxt: car?.textContent || '', carPill: car?.querySelector('.nlcst .pill')?.textContent, rchip: !!car?.querySelector('.rchip'),
      subMiss: sub?.querySelector('.nlcmiss')?.textContent || '', subPill: sub?.querySelector('.nlcst .pill')?.textContent, toggle: document.querySelector('[data-act="nlClTable"]')?.textContent } }, P)
  ok(R.n === offN, 'לקוחות כרשימה כמו בקנבס — אותם ' + offN + ' תיקים, שורה לתיק')
  ok(/--lt-car/.test(R.carAva) && /🚗/.test(R.carTxt) && /רכב, 90,000/.test(R.carTxt), 'עיגול בצבע הסוג · "רכב, 90,000 ₪"')
  ok(/איסוף מסמכים|חתם/.test(R.carTxt) && /(היום|יום|יומיים|ימים)/.test(R.carTxt) && R.carPill === 'פתוח' && R.rchip, 'השלב, כמה זמן · המצב · אחראי')
  ok(/חסרים: לאיזה גוף הוגש/.test(R.subMiss) && R.subPill === 'הוגש', '"⚠ חסרים: לאיזה גוף הוגש" בכתום · מצב "הוגש"')
  const R2 = await dan.page.evaluate((P) => { const row = (k) => document.querySelector('.nlcr [data-client^="' + P + k + '"]')?.closest('.nlcr'); return { car: row('car')?.querySelector('.nlcnext')?.textContent || '', sub: row('sub')?.textContent || '', subNext: row('sub')?.querySelector('.nlcnext')?.textContent || '', } }, P)
  ok(/הצעד הבא:.*להתקשר לשמאי בדיקה/.test(R2.car), 'דן 27/12: "הצעד הבא" בשורה כמו בטבלה')
  ok(/לבקש תלוש מעודכן בדיקה/.test(R2.subNext) && /הוגש/.test(R2.sub) && /(היום|יום|יומיים|ימים)/.test(R2.sub), 'המשימה הפתוחה + אחראי בשורה · השלב נשאר גם כשיש "⚠ חסרים"')
  await dan.page.click('[data-act="nlClTable"]'); await dan.page.waitForTimeout(500)
  ok(await dan.page.evaluate(() => document.querySelectorAll('tr[data-client]').length === 2 && !document.querySelector('.nlcl') && /הצג כרשימה/.test(document.querySelector('[data-act="nlClTable"]').textContent)), '"▦ הצג כטבלה" → הטבלה הישנה · "☰ הצג כרשימה" חוזר')
  await dan.page.click('[data-act="nlClTable"]'); await dan.page.waitForTimeout(500)
  ok(await dan.page.evaluate(() => !!document.querySelector('.nlcl')), 'חזרה לרשימה')
  await dan.page.click('.nlcr [data-client^="' + P + 'car"]'); await dan.page.waitForTimeout(800)
  ok(await dan.page.evaluate((P) => S.view.tab === 'client' && String(S.view.clientId).startsWith(P + 'car') && !!document.querySelector('#nlTop'), P), 'לחיצה על שורה → כרטיס הלקוח (עם המצב בראש)')
  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await dan.page.setViewportSize({ width: w, height: h }); await list()
    ok(await dan.page.evaluate((w) => document.documentElement.scrollWidth <= w + 2 && document.querySelectorAll('.nlcr').length === 2, w), w + 'px — רשימת הלקוחות בלי גלילה לרוחב')
    if (SHOTS) await dan.page.screenshot({ path: SHOTS + '/nld-clients-' + w + '.png' })
  }
  ok(snap0 === await snapOf(), 'הצפייה והלחיצות לא שינו אף רשומה')
  await setLook('off'); await list()
  ok(await dan.page.evaluate(() => !document.querySelector('.nlcl') && document.querySelectorAll('tr[data-client]').length === 2), 'כבוי → כמו קודם')
  ok(!dan.errs.length, 'בלי שגיאות ' + dan.errs.join(' | '))
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  if (dan) await dan.page.evaluate(async ([ids, look0]) => { await write('settings/main', { newLook: look0 }, 'update').catch(() => {}); S.f.clientQ = ''; for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {}) }, [ids, look0]).catch(() => {})
  await b.close()
}
console.log(process.exitCode ? '\nנכשל' : '\n✓ הכל עבר')
