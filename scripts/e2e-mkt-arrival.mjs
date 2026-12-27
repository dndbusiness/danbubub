/**
 * שיווק לפי מקור הגעה (דן 26/12: "ROI ושיווק לפי נתונים שעלו למערכת לפי מקור ההגעה — אפטר יו, פייסבוק רכב, אבינועם, אלכס — בלי צורך באקסל"):
 * הספק שממנו הליד נכנס, או פלטפורמה + סוג → טבלה ראשונה בעלות ובהמרה/ROI → לחיצה = הלידים · העלאת קובץ — אופציונלי · 390px. נתונים סינתטיים; מנקה אחריו.
 */
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
const BASE = 'http://localhost:3000'
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]))
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) process.exitCode = 1 }
const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 })
await page.waitForTimeout(1500); await page.evaluate(() => { document.getElementById('layer').innerHTML = '' })
const T = 'e2earr' + Date.now().toString(36)
const r = await page.evaluate(async (T) => {
  const mk = async (id, x) => write('leads/' + id, { id, name: 'ליד ' + id, phone: '0500000' + String(Math.random()).slice(2, 5), division: 'finance', stage: 'new', createdAt: stamp(), updatedAt: stamp(), ...x })
  await mk(T + 'a', { source: 'api', platform: 'פייסבוק', origin: { sup: 'אפטר יו', at: stamp() } })
  await mk(T + 'b', { source: 'crm', platform: 'פייסבוק', ctype: 'רכב' })
  await mk(T + 'c', { source: 'crm', marketer: 'אלכס', origin: { sup: 'אלכס', at: stamp() }, stage: 'won' })
  await new Promise((r) => setTimeout(r, 1200))
  return [T + 'a', T + 'b', T + 'c'].map((id) => arrivalSrc(S.leads.get(id)))
}, T)
console.log(JSON.stringify(r))
ok(r[0] === 'אפטר יו' && r[1] === 'פייסבוק · רכב' && r[2] === 'אלכס', 'מקור הגעה: ספק / פלטפורמה + סוג')
const fb = await page.evaluate(async (T) => {
  await write('campaigns/' + T + 'k1', { id: T + 'k1', name: 'מודעות רכב ' + T, platform: 'פייסבוק', marketer: 'סוכנות בדיקה', spend: 1000, division: 'finance', leadCampaigns: [T + ' לשונית'] })
  await write('campaigns/' + T + 'k2', { id: T + 'k2', name: 'קמפיין ספק ' + T, platform: 'פייסבוק', marketer: 'אבינועם', spend: 0, division: 'finance', leadCampaigns: [T + ' ספק'] })
  await write('leads/' + T + 'd', { id: T + 'd', name: 'ליד ' + T + 'd', phone: '0500000771', division: 'finance', stage: 'new', createdAt: stamp(), source: 'sheet', campaign: T + ' לשונית', marketer: 'אבינועם', ctype: 'נכסים', origin: { sup: 'אבינועם', at: stamp() } })
  await write('leads/' + T + 'e', { id: T + 'e', name: 'ליד ' + T + 'e', phone: '0500000772', division: 'finance', stage: 'new', createdAt: stamp(), source: 'sheet', campaign: T + ' ספק', marketer: 'אבינועם', origin: { sup: 'אבינועם', at: stamp() } })
  await new Promise((r) => setTimeout(r, 1200))
  const L = S.leads.get(T + 'd'), row = costRows('arrival').find((r) => r.k === 'פייסבוק · רכב')
  return { d: arrivalSrc(L), e: arrivalSrc(S.leads.get(T + 'e')), origin: L.origin.sup, marketer: L.marketer, spend: row && row.spendC, leads: row && row.leads }
}, T)
console.log(JSON.stringify(fb))
ok(fb.d === 'פייסבוק · רכב' && fb.spend >= 1000 && fb.leads >= 1, 'ליד מטבלה שמוזנת מקמפיין מודעות → "פייסבוק · רכב", באותה שורה עם ההוצאה (לא לפי ברירת המחדל "נכסים")')
ok(fb.e === 'אבינועם', 'קמפיין של ספק לידים → נשאר על הספק')
ok(fb.origin === 'אבינועם' && fb.marketer === 'אבינועם', 'origin / marketer לא השתנו (תצוגה בלבד)')
ok(await page.evaluate(() => groupLeads('arrival').reduce((a, r) => a + r.leads, 0) === live(S.leads).length && costRows('arrival').reduce((a, r) => a + r.leads, 0) === live(S.leads).length), 'סך הלידים בטבלה = סך הלידים במערכת')
ok(await page.evaluate(() => /לא נכללה/.test(spendBoth({ spendC: 100, spendL: 50 })) && spendBoth({ spendC: 100, spendL: 0 }) === '' && spendBoth({ spendL: 50 }) === ''), 'קמפיין + עלות לליד באותו מקור → ⚠ "יש גם עלות לידים שלא נכללה" (תצוגה בלבד)')
await page.evaluate(() => { S.division = 'finance'; S.f.mktDiv = 'finance'; S.f.mkt = 'roi'; go('marketing') }); await page.waitForTimeout(600)
const txt = await page.textContent('main')
ok(/לפי מקור הגעה/.test(txt) && /פייסבוק · רכב/.test(txt), 'ROI: טבלת מקור הגעה')
await page.locator('[data-costdrill="arrival|פייסבוק · רכב|all"]').first().click(); await page.waitForTimeout(600)
ok(await page.locator('main').getByText('ליד ' + T + 'b').count() > 0, 'לחיצה → רשימת הלידים של המקור')
await page.evaluate(() => { S.f.leadCost = null; S.f.mkt = 'cost'; go('marketing') }); await page.waitForTimeout(600)
ok(/לפי מקור הגעה/.test(await page.textContent('main')), 'עלות: טבלת מקור הגעה')
ok(/העלאת קובץ \(אופציונלי\)/.test(await page.textContent('main')), 'העלאת קובץ — אופציונלי')
await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(300)
ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, '390px')
ok(!errs.length, 'בלי שגיאות ' + errs.join('|'))
await page.evaluate(async (T) => { for (const x of ['a', 'b', 'c', 'd', 'e']) await write('leads/' + T + x, { deletedAt: stamp() }, 'update'); for (const x of ['k1', 'k2']) await write('campaigns/' + T + x, { deletedAt: stamp() }, 'update') }, T)
await b.close()
