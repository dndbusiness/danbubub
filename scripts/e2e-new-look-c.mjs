/**
 * 🎨 מראה חדש — חלק ג (דן 27/12: "תמשיך לכל החלקים"): כספים ושיווק לפי הקנבס (NDashMoney / NMkCost), מאחורי אותו מתג.
 * נתונים סינתטיים בלבד. כבוי = כמו קודם · דשבורד כספים: כרטיס כהה עם נכנס החודש, נקודת ה-0, עוד יצא, מקדמות ניסים וקו מצטבר — אותם מספרים של ההתחשבנות
 * שיווק: עלות ללקוח שחתם (+ הזול / היקר) מעל טבלת יחס ההמרה — אותם מספרים · לחיצה = פירוט · הצפייה לא כותבת · 390 / 768 / 1280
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
let dan, look0
const setLook = async (l) => { await dan.page.evaluate((l) => write('settings/main', { newLook: l }, 'update'), l); await dan.page.waitForFunction((l) => (S.settings.newLook || 'off') === l, l, { timeout: 15000 }) }
const money = async () => { await dan.page.evaluate(() => { S.f.money = 'dash'; go('money') }); await dan.page.waitForTimeout(600) }
const mkt = async () => { await dan.page.evaluate(() => { S.f.mkt = 'cost'; go('marketing') }); await dan.page.waitForTimeout(600) }
const sig = () => dan.page.evaluate(() => JSON.stringify(['transactions', 'leads', 'clients', 'expenses', 'campaigns'].map((c) => live(S[c]).map((x) => x.id + ':' + (x.updatedAt || '') + ':' + (x.gross || x.net || x.amount || '')).sort().join('|'))))
try {
  dan = await open('dan', 'owner', 'דן')
  look0 = await dan.page.evaluate(() => S.settings.newLook || 'off')
  const s0 = await sig()
  await setLook('off'); await money()
  ok(await dan.page.evaluate(() => !document.querySelector('.nlmh') && !!document.querySelector('.sbl')), 'מתג כבוי: דשבורד הכספים כמו קודם (השורה התחתונה ראשונה)')
  await mkt()
  ok(await dan.page.evaluate(() => !document.querySelector('.nlmks')), 'מתג כבוי: שיווק כמו קודם')
  await setLook('dan'); await money()
  const H = await dan.page.evaluate(() => { const card = nissimCard(); if (!card.length) return null; const m = settleMonthOf(card), D = settleReport(m).D, C = settleCalc(D, m), el = document.querySelector('.nlmh')
    return { el: !!el, big: el?.querySelector('.nlmbig')?.textContent, want: plain(C.r.income), sub: el?.querySelector('.nlmh-l > .nlml:nth-of-type(2)')?.textContent || [...el.querySelectorAll('.nlml')][1]?.textContent, gap: C.B.zeroGap, zero: plain(C.B.zero),
      rows: [...el.querySelectorAll('.nlmr')].map((r) => r.textContent), left: plain(C.FL.left), debt: plain(C.B.debt), svg: !!el.querySelector('svg .zl'), first: document.querySelector('.nlmh').compareDocumentPosition(document.querySelector('.sbl')) & 4 } })
  ok(H && H.el && H.big === H.want, 'דשבורד כספים: "נכנס" גדול בראש = אותו מספר של ההתחשבנות (' + (H && H.want) + ')')
  ok(H && (H.gap >= 0 ? /עברנו את נקודת ה-0/.test(H.sub) : /חסרים .* לנקודת ה-0/.test(H.sub)), 'כמה חסר / עברנו את נקודת ה-0')
  ok(H && H.rows.some((r) => r.includes(H.zero)) && H.rows.some((r) => r.includes(H.left)) && H.rows.some((r) => r.includes(H.debt)), 'נקודת ה-0 · עוד יצא · מקדמות ניסים — אותם מספרים')
  ok(H && H.svg && H.first, 'קו מצטבר מול קו נקודת ה-0 · כל הריבועים הקיימים נשארו מתחת')
  await dan.page.click('.nlmh'); await dan.page.waitForTimeout(700)
  ok(await dan.page.evaluate(() => S.f.money === 'settle' && (S.f.settleDrill || 'income') === 'income'), 'לחיצה → ההתחשבנות, רשימת התקבולים')
  await mkt()
  const K = await dan.page.evaluate(() => { const m = S.f.convMonth || today().slice(0, 7), A = convMonth(m, today()); let sp = 0, cl = 0; Object.values(A).forEach((g) => { sp += n(g.tot.spendC || g.tot.spendL); cl += g.tot.closed })
    const el = document.querySelector('.nlmk.lead'); return { el: !!el, v: el?.querySelector('b')?.textContent, want: sp && cl ? plain(Math.round(sp / cl)) : '—', s: el?.querySelector('span')?.textContent, table: !!document.querySelector('[data-convdrill]') } })
  ok(K.el && K.v === K.want, 'שיווק: "עלות ללקוח שחתם" = הוצאה ÷ סגירות מאותה טבלה (' + K.want + ')')
  ok(K.table, 'טבלת יחס ההמרה וכל הטבלאות נשארו מתחת')
  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await dan.page.setViewportSize({ width: w, height: h }); await money(); const a = await dan.page.evaluate((w) => document.documentElement.scrollWidth <= w + 2 && !!document.querySelector('.nlmh'), w)
    if (SHOTS) await dan.page.screenshot({ path: SHOTS + '/nlc-money-' + w + '.png' })
    await mkt(); const b2 = await dan.page.evaluate((w) => document.documentElement.scrollWidth <= w + 2 && !!document.querySelector('.nlmks'), w)
    if (SHOTS) await dan.page.screenshot({ path: SHOTS + '/nlc-mkt-' + w + '.png' })
    ok(a && b2, w + 'px — כספים ושיווק בלי גלילה לרוחב')
  }
  ok(s0 === await sig(), 'הצפייה והלחיצות לא שינו תקבול, ליד, לקוח, הוצאה או קמפיין')
  await setLook('off'); await money()
  ok(await dan.page.evaluate(() => !document.querySelector('.nlmh')), 'כבוי → כמו קודם')
  ok(!dan.errs.length, 'בלי שגיאות ' + dan.errs.join(' | '))
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  if (dan) await dan.page.evaluate((look0) => write('settings/main', { newLook: look0 }, 'update').catch(() => {}), look0).catch(() => {})
  await b.close()
}
console.log(process.exitCode ? '\nנכשל' : '\n✓ הכל עבר')
