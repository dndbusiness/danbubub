/**
 * דן 30/11: דוח שעות לפי כניסה ויציאה — המערכת לא מוציאה לבד · מה-30 לחודש העובד חייב להסביר כל יציאה וכל יום בלי יציאה
 * (מסך שלא נסגר, גם לא ב-Escape) · הצעת שעת יציאה → דן מאשר → "שינוי ידני לבקשת העובד — אושר" · יום חסר שדן מוסיף ·
 * PDF לכל עובד עם ההסברים, השינויים, מה שיש לו לפי ההסכם, וחתימות.
 * נתונים סינתטיים (עובד e2eatt), נמחקים בסוף. CHROMIUM=<נתיב> · JSPDF / H2C=<נתיבים> כשאין cdnjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const secret = env.SECRETS_KEY || env.APP_PASSWORD || ''
const cookie = (s) => { const p0 = Buffer.from(JSON.stringify({ ...s, e: Date.now() + 36e5 })).toString('base64url'); return { name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + secret).update(p0).digest('base64url')), url: BASE } }
const K = 'e2eatt', LBL = 'עובד שעון Test'
const libs = async (ctx) => {
  if (process.env.JSPDF) await ctx.route('**/jspdf/2.5.1/jspdf.umd.min.js', (r) => r.fulfill({ path: process.env.JSPDF, contentType: 'application/javascript' }))
  if (process.env.H2C) await ctx.route('**/html2canvas/1.4.1/html2canvas.min.js', (r) => r.fulfill({ path: process.env.H2C, contentType: 'application/javascript' }))
}
const dctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, timezoneId: 'Asia/Jerusalem' }); await libs(dctx)
await dctx.addCookies([cookie({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן' })])
const dan = await dctx.newPage(), errs = []; dan.on('pageerror', (e) => errs.push('דן: ' + e.message)); dan.on('dialog', (d) => d.accept())
await dan.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let saved = null, ids = []
try {
  await dan.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await dan.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  const T0 = await dan.evaluate(() => today()), M = T0.slice(0, 7)
  const prev = await dan.evaluate((m) => addDays(m + '-01', -1).slice(0, 7), M)
  saved = await dan.evaluate(() => JSON.parse(JSON.stringify({ users: S.settings.users || [], payroll: S.settings.payroll || null })))
  ids = await dan.evaluate(async ([K, LBL, prev]) => {
    const iso = (d, hm) => new Date(d + 'T' + hm + ':00').toISOString(), mk = (d, over) => ({ id: K + '_' + d, key: K, label: LBL, date: d, div: 'finance', in: { at: iso(d, '09:00'), place: 'office' }, out: { at: iso(d, '17:00'), place: 'office' }, lastActive: iso(d, '17:00'), gaps: [], ...over })
    await write('settings/main', { users: [...(S.settings.users || []), { username: K, resp: K, role: 'center', divs: ['finance'], label: LBL }],
      payroll: { ...(S.settings.payroll || {}), employees: [...(((S.settings.payroll || {}).employees) || []), { key: K, attKey: K, name: LBL, division: 'finance', components: [{ id: 'h', type: 'rate', label: 'שעות', unit: 'hours', rate: 50 }, { id: 'c', type: 'pct', label: 'עמלה על עסקאות', pct: 5 }] }] } }, 'update')
    const D = [mk(prev + '-15', { aways: [{ from: iso(prev + '-15', '11:00'), back: iso(prev + '-15', '11:40') }] }), mk(prev + '-16', { out: null, lastActive: iso(prev + '-16', '16:20') })]
    for (const a of D) await write('attendance/' + a.id, a, 'set', { noAtt: true })
    return D.map((a) => a.id)
  }, [K, LBL, prev])
  await dan.waitForFunction((ids) => ids.every((id) => S.attendance.has(id)), ids)

  step('העובד: חודש שעבר עם יציאות → מסך ההסבר קופץ ולא נסגר')
  const ectx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Jerusalem' }); await libs(ectx)
  await ectx.addCookies([cookie({ k: K, r: 'center', d: ['finance'], l: LBL })])
  const emp = await ectx.newPage(); emp.on('pageerror', (e) => errs.push('עובד: ' + e.message))
  await emp.addInitScript(([K, LBL]) => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ username: K, resp: K, label: LBL })) }, [K, LBL])
  await emp.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await emp.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await emp.waitForSelector('#layer #dform', { timeout: 20000 })
  assert(await emp.locator('#layer [data-close]').count() === 0, 'אין כפתור סגירה')
  await emp.keyboard.press('Escape'); await emp.waitForTimeout(300); assert(await emp.locator('#layer #dform').count() === 1, 'Escape לא סוגר')
  const txt = await emp.locator('#layer').textContent()
  assert(/יצא\/ה מהמשרד ב-11:00, חזר\/ה ב-11:40/.test(txt) && /לא נרשמה יציאה \(פעילות אחרונה 16:20\)/.test(txt), 'רואה את היציאה ואת היום בלי יציאה, עם השעה')
  await emp.click('#dsave'); assert(/חסרות 2/.test(await emp.locator('#derr').textContent()), 'בלי הסבר — לא נשמר')
  await emp.fill('#d_w0', 'פגישה אצל לקוח בחולון'); await emp.fill('#d_w1', 'שכחתי לצאת, יצאתי ב-17:05'); await emp.fill('#d_o1', '17:05'); await emp.fill('#d_mnote', 'ב-20 לחודש עבדתי ולא נרשמתי')
  await emp.click('#dsave'); await emp.waitForFunction(() => !document.querySelector('#layer #dform'), null, { timeout: 15000 })
  assert(true, 'נשמר — המסך נסגר')
  await emp.waitForTimeout(800); assert(await emp.locator('#layer #dform').count() === 0, 'לא קופץ שוב')

  step('דן: ההסברים בדוח, אישור הבקשה, יום חסר')
  await dan.waitForFunction(([a, b2]) => Object.keys(S.attendance.get(a).whys || {}).length === 1 && !!(S.attendance.get(b2).fixReq || {}).out, ids, { timeout: 15000 })
  await dan.evaluate((d) => { S.f.attDay = d; S.f.rep = 'att'; go('reports') }, prev + '-16'); await dan.waitForSelector('#attReqs')
  assert(/יציאה מבוקשת 17:05/.test(await dan.locator('#attReqs').textContent()), 'בקשת שינוי: יציאה 17:05')
  assert(/פגישה אצל לקוח בחולון/.test(await dan.locator('#attEx').textContent()) && /הכל מוסבר/.test(await dan.locator('#attEx').textContent()), 'יציאות והסברים — הכל מוסבר')
  await dan.click('[data-attreq="' + ids[1] + '|ok"]'); await dan.waitForFunction((id) => !!(S.attendance.get(id).out) && !S.attendance.get(id).fixReq, ids[1])
  const notes = await dan.evaluate((id) => attNotes(S.attendance.get(id)), ids[1])
  assert(notes.some((x) => /^שינוי ידני לבקשת עובד שעון Test: יציאה מ-— ל-17:05 \(שכחתי לצאת, יצאתי ב-17:05\) — אושר ע״י דן$/.test(x)), 'בדוח: "שינוי ידני לבקשת העובד — אושר ע״י דן"')
  await dan.click('[data-act="attAddDay"]'); await dan.waitForSelector('#d_key'); await dan.selectOption('#d_key', K); await dan.fill('#d_date', prev + '-20'); await dan.fill('#d_tin', '09:30'); await dan.fill('#d_tout', '16:30'); await dan.fill('#d_why', 'דיווח בהערה לחודש')
  await dan.click('#dsave'); const addId = K + '_' + prev + '-20'; ids.push(addId); await dan.waitForFunction((id) => { const a = S.attendance.get(id); return a && !a.deletedAt && a.manual && ((a.fixes || [])[0] || {}).why === 'דיווח בהערה לחודש'; }, addId, { timeout: 15000 })
  const add = await dan.evaluate((id) => ({ h: attHours(S.attendance.get(id)), n: attNotes(S.attendance.get(id)) }), addId)
  assert(add.h === 7 && add.n.some((x) => /יום שנוסף ידנית 09:30–16:30 \(דיווח בהערה לחודש\) — אושר ע״י דן/.test(x)), 'יום חסר נוסף: 7 שעות, "יום שנוסף ידנית — אושר ע״י דן"')

  step('הדוח לעובד: שעות, הערות, מה שיש לו לפי ההסכם, חתימות')
  const rep = await dan.evaluate(([K, m]) => { S.f.attRepWho = K; S.f.attDay = m + '-16'; const R = attReport(m + '-01', m + '-31', K); return { sum: R.sum, rows: R.rows.map((r) => [r.date, r.in, r.out, r.note]), extra: attRepExtra(R.sum[0], m, '', '') } }, [K, prev])
  assert(rep.sum[0].days === 3 && rep.sum[0].h === 23.08, 'סה״כ: 3 ימים · ' + rep.sum[0].h + ' שעות')
  assert(rep.rows.some((r) => /הסבר: פגישה אצל לקוח בחולון/.test(r[3])), 'ההסבר בשורת היום')
  assert(/לפי ההסכם של עובד שעון Test/.test(rep.extra) && /שעות/.test(rep.extra) && /ב-20 לחודש עבדתי ולא נרשמתי/.test(rep.extra) && /חתימת העובד/.test(rep.extra) && /אישור דן/.test(rep.extra), 'מה שיש לו לפי ההסכם, הערת החודש וחתימות')
  if (process.env.JSPDF && process.env.H2C) {
    const [dl] = await Promise.all([dan.waitForEvent('download', { timeout: 60000 }), dan.evaluate(() => attReportDl('pdf'))])
    assert(readFileSync(await dl.path()).subarray(0, 5).toString() === '%PDF-', 'PDF לפני התלוש')
  }
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nדוח שעות — הכל עבר ✓')
} finally {
  await dan.evaluate(async ([ids, saved]) => {
    for (const id of ids) await write('attendance/' + id, { deletedAt: stamp() }, 'update', { noAtt: true }).catch(() => {})
    if (saved) await write('settings/main', { users: saved.users, payroll: saved.payroll }, 'update').catch(() => {})
  }, [ids, saved]).catch((e) => console.error('ניקוי:', e.message))
  await b.close()
}
