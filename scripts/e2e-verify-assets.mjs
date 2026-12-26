/**
 * 🚗🏠 אימות פרטים לפני שיחה — רכב ונכס (דן 26/12, רמי: "יש רכב? כמה שווה ומה המימון עליו? יש נכס — איפה?")
 * יש רכב → כמה שווה + "כמה עוד חייב על הרכב?" (car.lien; 0 = לא חייב · ריק = לא נשאל) → חייב → למי · יש נכס → איפה · "משועבד" לא מסומן · ציונים של לידים אחרים לא זזים
 * "לא" נשמר כ"לא" · לא נשאל = לא נגעו · ריק לא דורס ערך קיים · "יש רכב" לא הופך להלוואת רכב (kind / ctype בלי שינוי) · 390px. נתונים סינתטיים.
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const ok = (c, m) => { if (!c) { console.error('✗ ' + m); process.exitCode = 1 } else console.log('✓ ' + m) }
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
const cookie = encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url'))
const RUN = Date.now().toString(36), ID = (k) => 'e2eva-' + k + '-' + RUN
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie, url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const ik = (k) => page.evaluate((id) => JSON.parse(JSON.stringify(S.intakes.get(id) || null)), ID(k))
const lead = (k) => page.evaluate((id) => JSON.parse(JSON.stringify(S.leads.get(id) || null)), ID(k))
const openL = async (k) => { await page.evaluate((id) => go('lead', id), ID(k)); await page.waitForSelector('#vcard', { timeout: 15000 }) }
const q = (k, f, v) => page.click('[data-vq="' + ID(k) + '|' + f + '|' + v + '"]')
const fill = (k, f, v) => page.fill('[data-vi="' + ID(k) + '|' + f + '"]', v)
const save = async (k) => { await page.click('[data-vsave="' + ID(k) + '"]'); await page.waitForFunction((id) => { const l = S.leads.get(id); return l && l.verify }, ID(k), { timeout: 15000 }); await page.waitForTimeout(500) }
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 })
  await page.evaluate(async (RUN) => {
    const ID = (k) => 'e2eva-' + k + '-' + RUN
    const L = (k, name) => write('leads/' + ID(k), { id: ID(k), name, phone: '05' + String(Math.floor(Math.random() * 9e7) + 1e7).slice(0, 8), division: 'finance', stage: 'new', source: 'api', marketer: 'אפטר יו', createdAt: stamp(), updatedAt: stamp() })
    await L('new', 'בדיקה רכב חדש'); await L('no', 'בדיקה בלי רכב'); await L('old', 'בדיקה רכב קיים'); await L('none', 'בדיקה לא נשאל'); await L('zero', 'בדיקה לא חייב')
    await write('intakes/' + ID('old'), { id: ID('old'), clientId: ID('old'), property: { type: 'apartment', address: 'רחוב הבדיקה 1, חולון' }, car: { maker: 'מאזדה', year: 2020, pledged: 'yes', lien: 30000, lienWho: 'חברת מימון בדיקה' }, borrowers: [{}, {}], updatedAt: stamp() })
    await new Promise((r) => setTimeout(r, 1000))
  }, RUN)

  const gradesBefore = await page.evaluate(() => JSON.stringify(live(S.leads).filter((l) => !String(l.id).startsWith('e2e')).map((l) => { const g = leadGradeOf(l); return [l.id, g && g.g, g && g.why] })))
  await openL('new')
  ok(!(await page.$('[data-vi="' + ID('new') + '|carValue"]')) && !(await page.$('[data-vi="' + ID('new') + '|propAddr"]')), 'לפני תשובה — רק "יש לך רכב?" (בלי שאלות המשך)')
  await q('new', 'car', 'yes'); await page.waitForSelector('[data-vi="' + ID('new') + '|carValue"]')
  ok(/כמה עוד חייב על הרכב/.test(await page.textContent('#vcard')) && !(await page.$('[data-vi="' + ID('new') + '|carLienWho"]')), 'יש רכב → "כמה שווה" + "כמה עוד חייב על הרכב?" (עוד בלי "למי")')
  await fill('new', 'carValue', '85000'); await fill('new', 'carLien', '40000'); await q('new', 'car', 'yes'); await q('new', 'car', 'yes')
  await page.waitForSelector('[data-vi="' + ID('new') + '|carLienWho"]'); await fill('new', 'carLienWho', 'בנק בדיקה')
  await q('new', 'prop', 'yes'); await page.waitForSelector('[data-vi="' + ID('new') + '|propAddr"]'); await fill('new', 'propAddr', 'פתח תקווה')
  await save('new')
  const a = await ik('new'), la = await lead('new')
  ok(a.car && a.car.has === 'yes' && a.car.valueClient === 85000 && a.car.lien === 40000 && a.car.lienWho === 'בנק בדיקה', 'נשמר ב"הכר את הלקוח": רכב כן · שווה 85,000 · חייב 40,000 (car.lien) · בנק בדיקה')
  ok(a.car.pledged === undefined, '"משועבד" לא סומן — לא שאלו')
  ok(a.property && a.property.address === 'פתח תקווה', 'נכס — כן → "איפה" נשמר בכתובת הנכס')
  ok(a.kind !== 'car' && la.ctype !== 'רכב' && !la.ctype, '"יש רכב" לא הפך להלוואת רכב (סוג התיק / הסיווג בלי שינוי)')
  ok(la.log && /רכב — כן/.test(la.log[0].text) && /חייב על הרכב 40,000/.test(la.log[0].text), 'ביומן הליד: "רכב — כן · שווה … · חייב על הרכב 40,000"')

  await openL('no'); await q('no', 'car', 'no'); await page.waitForTimeout(200)
  ok(!(await page.$('[data-vi="' + ID('no') + '|carValue"]')), 'אין רכב → בלי שאלות המשך')
  await save('no'); const n0 = await ik('no')
  ok(n0.car && n0.car.has === 'no' && n0.car.valueClient === undefined && n0.car.pledged === undefined, '"לא" נשמר כ"לא" (car.has = no)')

  await openL('zero'); await q('zero', 'car', 'yes'); await page.waitForSelector('[data-vi="' + ID('zero') + '|carLien"]'); await fill('zero', 'carLien', '0')
  await q('zero', 'car', 'yes'); await q('zero', 'car', 'yes'); await page.waitForTimeout(200)
  ok(!(await page.$('[data-vi="' + ID('zero') + '|carLienWho"]')), 'לא חייב כלום (0) → בלי "למי"')
  await save('zero'); const zz = await ik('zero'), lz = await lead('zero')
  ok(zz.car.lien === 0 && zz.car.pledged === undefined && /לא חייב על הרכב/.test(lz.log[0].text), '0 נשמר כ-0 (לא חייב), שונה מריק · ביומן "לא חייב על הרכב"')
  await openL('old')
  const card = (await page.textContent('#vcard')).replace(/\s+/g, ' ')
  ok(/לפי הספק \/ שיחה קודמת: כן/.test(card) && /30,000/.test(card) && /חברת מימון בדיקה/.test(card) && /רחוב הבדיקה 1/.test(card), 'מה שכבר ידוע מוצג לאימות (רכב כן, מימון 30,000, למי, כתובת)')
  await fill('old', 'carLien', ''); await fill('old', 'carLienWho', ''); await fill('old', 'propAddr', '')
  await save('old'); const o = await ik('old')
  ok(o.car.lien === 30000 && o.car.lienWho === 'חברת מימון בדיקה' && o.car.maker === 'מאזדה' && o.property.address === 'רחוב הבדיקה 1, חולון', 'שדה שנמחק בטופס — הערך הקיים לא נדרס בריק')

  await openL('none'); await fill('none', 'income', '9000'); await save('none'); const z = await ik('none')
  ok(z && z.car === undefined, 'לא נשאל על רכב → "הכר את הלקוח" בלי car (לא נשאל ≠ לא)')
  const gradesAfter = await page.evaluate(() => JSON.stringify(live(S.leads).filter((l) => !String(l.id).startsWith('e2e')).map((l) => { const g = leadGradeOf(l); return [l.id, g && g.g, g && g.why] })))
  ok(gradesBefore === gradesAfter, 'הסיווג A/B/C של כל שאר הלידים (' + JSON.parse(gradesAfter).length + ') — בלי שינוי')
  /* "הכר את הלקוח" ← רכב: היתרה מהשיחה מוצגת גם בלי "משועבד" */
  const ikCard = await page.evaluate((ids) => ids.map((id) => { const x = JSON.parse(JSON.stringify(intakeDoc(id))); return carIntakeCard(x, true).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') }), [ID('new'), ID('zero'), ID('no')])
  ok(/יתרה על הרכב \(מהשיחה\)/.test(ikCard[0]) && /יתרה על הרכב \(מהשיחה\)/.test(ikCard[1]) && !/יתרה על הרכב \(מהשיחה\)/.test(ikCard[2]), '"הכר את הלקוח" ← רכב: היתרה מהשיחה מוצגת (גם 0) בלי "משועבד" · בלי רכב — לא')
  ok(await page.evaluate((ids) => ids.map((id) => leadGradeOf(S.leads.get(id))).every((g) => g == null || typeof g === 'object'), [ID('new'), ID('no')]), 'הסיווג הפנימי מחושב בלי שגיאה')
  /* ליד קיים עם car.valueClient בלבד (בלי יצרן / שווי מבדיקה) — הסיווג לא משתנה (דן: אם ציוני A/B/C של לידים קיימים ישתנו — לשאול קודם) */
  const gr = await page.evaluate(async (RUN) => { const id = 'e2eva-vc-' + RUN, id2 = 'e2eva-vc2-' + RUN
    for (const [i, car] of [[id, { valueClient: 90000 }], [id2, {}]]) { await write('leads/' + i, { id: i, name: 'בדיקה סיווג', phone: '0509' + String(Date.now()).slice(-6), division: 'finance', stage: 'new', source: 'api', marketer: 'אפטר יו', amount: 120000, createdAt: stamp() }, 'set'); await write('intakes/' + i, { id: i, clientId: i, car, property: { type: 'apartment' }, borrowers: [{}, {}] }, 'set') }
    await new Promise((r) => setTimeout(r, 2500)); const a = leadGradeOf(S.leads.get(id)), b2 = leadGradeOf(S.leads.get(id2))
    for (const i of [id, id2]) { await write('leads/' + i, { deletedAt: stamp() }, 'update'); await write('intakes/' + i, { deletedAt: stamp() }, 'update') }
    return [a && a.g, b2 && b2.g, JSON.stringify(a && a.why) === JSON.stringify(b2 && b2.why)] }, RUN)
  ok(gr[0] === gr[1] && gr[2], 'ליד קיים עם "שווי לפי הלקוח" בלבד — אותו סיווג (' + gr[0] + ') ואותן סיבות כמו בלי רכב: ציונים קיימים לא משתנים')

  await page.setViewportSize({ width: 390, height: 844 }); await openL('new'); await page.waitForTimeout(300)
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= 392), '390px — בלי גלילה לרוחב')
  ok(!errs.length, 'בלי שגיאות ' + errs.join(' | '))
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  await page.evaluate(async (ids) => { for (const id of ids) { await write('leads/' + id, { deletedAt: stamp() }, 'update').catch(() => {}); if (S.intakes.get(id)) await write('intakes/' + id, { deletedAt: stamp() }, 'update').catch(() => {}) } }, ['new', 'no', 'old', 'none'].map(ID)).catch(() => {})
  await b.close()
}
console.log(process.exitCode ? '\nנכשל' : '\n✓ הכל עבר')
