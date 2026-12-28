/**
 * טבלת לידים ידנית (דן 3/12: "אם מקור הלידים ידני — כמו עביר — שלא יירשם על אבינועם, זה מבלבל את החישוב").
 * שתי טבלאות: של אבינועם (בלי ספק מוגדר = אבינועם, כמו היום) ו"E2E עביר". לפני: שתיהן על אבינועם, במחיר ובחשבון.
 * בכרטיס "לידים מהטבלאות": "E2E עביר" → "ידני — בלי עלות" → הלידים שלה: מקור = שם הטבלה, מחיר 0, לא בחשבון של אבינועם; של אבינועם — בלי שינוי.
 * נתונים סינתטיים; ההגדרות חוזרות בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const M = new Date().toISOString().slice(0, 7), DAY = M + '-02'
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = [], dialogs = []; let acceptDlg = true; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => { dialogs.push(d.message()); acceptDlg ? d.accept() : d.dismiss() })
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let saved = null; const IDS = ['e2ems-av1', 'e2ems-av2', 'e2ems-ab1', 'e2ems-ab2', 'e2ems-ab3']
const state = () => page.evaluate((ids) => { const L2 = ids.map((id) => S.leads.get(id)); const av = leadBill(new Date().toISOString().slice(0, 7), 'finance').sup.find((s) => s.name === 'אבינועם');
  return { ch: L2.map((l) => leadChannel(l)), cost: L2.map((l) => leadCostOf(l)), avIds: av ? Object.values(av.cats).flatMap((c) => c.ids.in).filter((id) => id.startsWith('e2ems-')) : [] } }, IDS)
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  saved = await page.evaluate(() => JSON.parse(JSON.stringify({ sheets: S.settings.leadSheets || null })))
  await page.evaluate(async ([ids, DAY]) => {
    await write('settings/main', { leadSheets: [...(S.settings.leadSheets || []).filter((s) => !/^e2ems/.test(s.key || '')), { key: 'e2emsav', fileId: 'e2emsav00000000', label: 'E2E לידים', costPerLead: 160 }, { key: 'e2emsab', fileId: 'e2emsab00000000', label: 'E2E עביר' }] }, 'update')
    for (const id of ids) { const ab = id.includes('-ab'); await write('leads/' + id, { id, name: 'ליד ' + id, phone: '05' + String(Math.abs([...id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7)) % 1e8).padStart(8, '0'), source: 'sheet', srcKey: ab ? 'e2emsab' : 'e2emsav', sheet: ab ? 'E2E עביר' : 'E2E לידים', marketer: 'אבינועם', division: 'finance', stage: 'new', createdAt: DAY + 'T10:00:00.000Z', log: [] }) }
  }, [IDS, DAY])
  await page.waitForFunction((ids) => ids.every((id) => S.leads.has(id)) && (S.settings.leadSheets || []).some((s) => s.key === 'e2emsab'), IDS); await page.waitForTimeout(300)

  step('לפני: טבלה בלי ספק מוגדר = אבינועם (כמו שהיה)')
  const a = await state()
  assert(a.ch.every((c) => c === 'אבינועם') && a.cost.every((c) => c > 0) && a.avIds.length === 5, 'כל 5 הלידים על אבינועם, עם מחיר, בחשבון שלו — הבעיה')

  step('לידים ← שיווק ← "לידים מהטבלאות" → "E2E עביר": ידני — בלי עלות')
  await page.evaluate(() => { S.division = 'finance'; S.f.mktDiv = 'finance'; S.f.mkt = 'funnel'; go('marketing') }); await page.waitForTimeout(500)
  if (!(await page.locator('[data-srcsup="e2emsab"]').count())) { await page.evaluate(() => { S.f.mkt = 'leads'; render() }); await page.waitForTimeout(500) }
  await page.waitForSelector('[data-srcsup="e2emsab"]', { timeout: 20000 })
  assert((await page.locator('[data-srcsup="e2emsav"]').inputValue()) === 'אבינועם', 'הטבלה של אבינועם מוצגת כ"אבינועם"')
  /* דן 27/12: בחירה בטעות (חיצים / גלגלת) לא נשמרת — אישור עם כמה לידים יעברו; ביטול = חוזר, כלום לא נכתב */
  acceptDlg = false; const mk0 = await page.evaluate(() => ['e2ems-ab1', 'e2ems-ab2', 'e2ems-ab3'].map((id) => S.leads.get(id).marketer).join('|'))
  /* 28/12 (שלב 1.2): במקום חלון אישור של הדפדפן — חלון עם מה היה, מה יהיה וכמה לידים */
  await page.selectOption('[data-srcsup="e2emsab"]', '__manual'); await page.waitForSelector('#dform')
  const dt0 = (await page.innerText('#dform')).replace(/\s+/g, ' ')
  assert(/← ידני — בלי עלות/.test(dt0) && /לידים מהטבלה 3/.test(dt0), 'שינוי ספק לטבלה — שואל קודם, עם כמה לידים יעברו')
  await page.click('#layer [data-close]'); await page.waitForTimeout(500)
  assert((await page.locator('[data-srcsup="e2emsab"]').inputValue()) !== '__manual' && await page.evaluate((mk0) => { const s = (S.settings.leadSheets || []).find((x) => x.key === 'e2emsab'); return !s.manual && ['e2ems-ab1', 'e2ems-ab2', 'e2ems-ab3'].map((id) => S.leads.get(id).marketer).join('|') === mk0 }, mk0), 'ביטול — הבחירה חזרה, לא נשמר כלום (לא הטבלה ולא הלידים)')
  acceptDlg = true
  await page.selectOption('[data-srcsup="e2emsab"]', '__manual'); await page.waitForSelector('#dform'); await page.click('#dsave')
  await page.waitForFunction(() => { const s = (S.settings.leadSheets || []).find((x) => x.key === 'e2emsab'); return s && s.manual && ['e2ems-ab1', 'e2ems-ab2', 'e2ems-ab3'].every((id) => S.leads.get(id).marketer === 'E2E עביר') }, null, { timeout: 20000 })
  const z = await state()
  assert(z.ch[0] === 'אבינועם' && z.ch[1] === 'אבינועם' && z.cost[0] > 0 && z.cost[1] > 0, 'הלידים של אבינועם — בלי שינוי')
  assert(z.ch.slice(2).every((c) => c === 'E2E עביר') && z.cost.slice(2).every((c) => c === 0), 'הלידים של "E2E עביר": מקור = שם הטבלה, מחיר 0')
  assert(z.avIds.length === 2 && z.avIds.every((id) => id.includes('-av')), 'בחשבון של אבינועם — רק 2 הלידים שלו')
  await page.reload(); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 }); await page.evaluate(() => { S.division = 'finance'; S.f.mktDiv = 'finance'; S.f.mkt = 'funnel'; go('marketing') }); await page.waitForTimeout(500)
  if (!(await page.locator('[data-srcsup="e2emsab"]').count())) { await page.evaluate(() => { S.f.mkt = 'leads'; render() }); await page.waitForTimeout(500) }
  assert((await page.locator('[data-srcsup="e2emsab"]').inputValue()) === '__manual', 'אחרי רענון — נשאר "ידני"')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nטבלה ידנית לא על אבינועם — הכל עבר ✓')
} finally {
  if (saved) await page.evaluate(async ({ s, ids }) => { for (const id of ids) if (S.leads.has(id)) await write('leads/' + id, { deletedAt: stamp() }, 'update'); await write('settings/main', { leadSheets: s.sheets || [] }, 'update') }, { s: saved, ids: IDS }).catch((e) => console.error('ניקוי:', e.message))
  await b.close()
}
