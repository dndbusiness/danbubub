/**
 * 📊 דוח לידים ועסקאות (דן 5/12): דוחות ← "לידים ועסקאות" → יומי / שבועי / חודשי → לידים לפי פלטפורמה, יחס המרה, עלות לידים מתחילת החודש
 * (שולם / יתרה), עסקאות שנחתמו + שווי, לפי משווק (בוצעו / שולמו / נגבה מהשווי), המדף (בוצעו מול פוטנציאל), מאושרות → פירוט לכל מספר →
 * 💬 שלח לי בוואטסאפ → שליחה אוטומטית: פעם אחת לתקופה. Green מדומה על 127.0.0.1:4597 (השרת כמו ב-e2e-wa-green). נתונים סינתטיים; הכל חוזר בסוף.
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import http from 'node:http'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const got = [], RUN = Date.now().toString(36)
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  got.push({ u: req.url, body: b ? JSON.parse(b) : null }); res.setHeader('content-type', 'application/json')
  if (/sendMessage/.test(req.url)) return res.end(JSON.stringify({ idMessage: 'GLDR' + RUN + '-' + got.length }))
  if (/getStateInstance/.test(req.url)) return res.end(JSON.stringify({ stateInstance: 'authorized' }))
  if (/getWaSettings/.test(req.url)) return res.end(JSON.stringify({ phone: '972502258371' }))
  if (/getSettings/.test(req.url)) return res.end(JSON.stringify({ webhookUrl: '' }))
  if (/setSettings/.test(req.url)) return res.end(JSON.stringify({ saveSettings: true }))
  res.statusCode = 404; res.end('{}') }) })
await new Promise((ok) => mock.listen(4597, '127.0.0.1', ok))
const PLAT = 'פלטפורמת בדיקה ' + RUN, SUP = 'משווק בדיקה ' + RUN, PD = '05093' + String(Date.now()).slice(-5)
const toDan = () => got.filter((g) => /sendMessage/.test(g.u) && g.body.chatId === '972' + PD.slice(1) + '@c.us').map((g) => g.body.message)

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const ids = { leads: [], clients: [] }; let saved = null
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  saved = await page.evaluate(() => ({ ownerPhone: S.settings.ownerPhone || null, ldrAuto: S.settings.ldrAuto || null, ldrSent: S.settings.ldrSent || null }))
  const base = await page.evaluate(() => { S.division = 'finance'; const D = ldrData('month', today()); return { shelf: D.X.shelf.n, appr: D.X.approved.n, apprFee: D.X.approved.fee, pot: D.X.shelf.still.open } })

  step('נתונים סינתטיים: 4 לידים מפלטפורמה אחת (1 פסול, 1 חתם), 3 עסקאות של משווק אחד')
  await page.evaluate(async ([RUN, PLAT, SUP, PD]) => {
    const t = today(), at = t + 'T08:00:00.000Z', L = (id, stage, extra = {}) => write('leads/' + id, { id, name: 'ליד ' + id, phone: '05' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'), division: 'finance', stage, platform: PLAT, marketer: SUP, createdAt: at, updatedAt: at, log: [], ...extra })
    const C = (id, fee, stage, status, paid) => write('clients/' + id, { id, name: 'עסקה ' + id, division: 'finance', stage, status, fee, signDate: t, leadId: null, createdAt: at, updatedAt: at, log: [] })
      .then(() => paid ? write('transactions/tx-' + id, { id: 'tx-' + id, clientId: id, nature: 'income', net: paid, date: t, division: 'finance', createdAt: at }) : null)
    await C('e2eldr-c1-' + RUN, 10000, 'execution', 'open', 10000)
    await C('e2eldr-c2-' + RUN, 8000, 'approved_in_principle', 'open', 0)
    await C('e2eldr-c3-' + RUN, 6000, 'submitted', 'hold', 1000)
    await L('e2eldr-l1-' + RUN, 'won', { clientId: 'e2eldr-c1-' + RUN }); await L('e2eldr-l2-' + RUN, 'contacted'); await L('e2eldr-l3-' + RUN, 'invalid'); await L('e2eldr-l4-' + RUN, 'new')
    await L('e2eldr-l5-' + RUN, 'won', { clientId: 'e2eldr-c2-' + RUN, createdAt: '2025-01-01T08:00:00.000Z' }); await L('e2eldr-l6-' + RUN, 'won', { clientId: 'e2eldr-c3-' + RUN, createdAt: '2025-01-01T08:00:00.000Z' })
    await write('settings/main', { ownerPhone: PD, ldrAuto: {}, ldrSent: {} }, 'update')
  }, [RUN, PLAT, SUP, PD])
  ids.clients = ['c1', 'c2', 'c3'].map((x) => 'e2eldr-' + x + '-' + RUN); ids.leads = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6'].map((x) => 'e2eldr-' + x + '-' + RUN)
  await page.waitForFunction(([c, l]) => c.every((x) => S.clients.has(x)) && l.every((x) => S.leads.has(x)) && S.transactions.has('tx-' + c[0]), [ids.clients, ids.leads])

  step('דוחות ← לידים ועסקאות (ברירת המחדל), יומי')
  await page.evaluate(() => { S.f.rep = null; S.f.ldrKind = 'day'; S.f.ldrAnchor = null; go('reports') }); await page.waitForSelector('#ldrPlat')
  assert(await page.locator('[data-rep="leads"][aria-pressed="true"]').count() === 1, '"📊 לידים ועסקאות" נפתח ראשון בדוחות')
  const row = page.locator('#ldrPlat tr', { hasText: PLAT })
  const cells = (await row.locator('td').allInnerTexts()).map((x) => x.trim())
  assert(JSON.stringify(cells.slice(1)) === JSON.stringify(['4', '1', '1', '33.3%']), 'הפלטפורמה: 4 נכנסו · 1 פסול · 1 חתם · 33.3% (' + cells.join(' | ') + ')')
  await row.locator('[data-ldrdrill]').first().click(); await page.waitForSelector('.drawer .gsres')
  assert((await page.locator('.drawer .gsres button').count()) === 4 && (await page.textContent('.drawer')).includes('ליד e2eldr-l2-' + RUN), 'פירוט: 4 הלידים')
  await page.click('[data-gsclose]')

  step('עסקאות מתחילת החודש לפי משווק + המדף + מאושרות')
  const sup = (await page.locator('#ldrDeals tr', { hasText: SUP }).locator('td').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim())
  assert(sup[1] === '3' && /24,000/.test(sup[2]) && /^1\b/.test(sup[3]) && sup[4] === '1' && /11,000/.test(sup[5]) && sup[6] === '45.8%', 'המשווק: 3 נחתמו · 24,000 · 1 בוצעה · 1 שולמה · נגבה 11,000 = 45.8% (' + sup.join(' | ') + ')')
  const now = await page.evaluate(() => { const D = ldrData('month', today()); return { shelf: D.X.shelf.n, appr: D.X.approved.n, apprFee: D.X.approved.fee, pot: D.X.shelf.still.open } })
  assert(now.shelf - base.shelf === 1 && now.appr - base.appr === 1 && now.apprFee - base.apprFee === 8000 && now.pot - base.pot === 5000, 'המדף (מה שבהשעיה) +1 · בפוטנציאל +5,000 · מאושרות +1 בשווי 8,000')
  assert(/בוצעו בפועל/.test(await page.textContent('#ldrShelf')) && /כסף שנשאר בפוטנציאל/.test(await page.textContent('#ldrShelf')) && /עדיין במדף/.test(await page.textContent('#ldrShelf')), 'כרטיס המדף: בוצעו בפועל / עדיין במדף / פוטנציאל / חזרו לטיפול')
  assert(await page.isVisible('#ldrCost'), 'עלות הלידים מתחילת החודש (לבעלים): עלות · שולם · יתרה')

  step('לקוחות: "מדף" במקום "השעיה" — רק בלחיצה על "מדף (N)"')
  await page.evaluate(() => { S.f.clientView = 'table'; S.f.clientStatus = ''; go('clients') }); await page.waitForTimeout(400)
  const c3 = 'עסקה e2eldr-c3-' + RUN
  assert(await page.locator('#main', { hasText: c3 }).count() === 0, 'לפי שלב: התיק במדף לא מוצג — לא בשלב ולא מתחת (דן: "מדף רק בלחיצת כפתור")')
  assert(/תיקים במדף לא מוצגים כאן/.test(await page.textContent('#main')), 'רק שורה: "N תיקים במדף לא מוצגים כאן — מדף (N)"')
  await page.click('[data-cview="shelf"]'); await page.waitForSelector('#shelfSection')
  assert(/מדף \(\d+\)/.test(await page.textContent('[data-cview="shelf"]')) && (await page.textContent('#shelfSection')).includes(c3), 'לשונית "מדף (N)"')
  await page.evaluate((id) => go('client', id), 'e2eldr-c3-' + RUN); await page.waitForTimeout(400)
  assert(/במדף/.test(await page.textContent('#main')) && !/בהשהייה/.test(await page.textContent('#main')), 'בכרטיס: "במדף" (לא "בהשהייה")')
  await page.evaluate(() => { S.f.rep = null; S.f.ldrKind = 'day'; go('reports') }); await page.waitForSelector('#ldrPlat')

  step('שבועי / חודשי + ניווט')
  await page.click('[data-ldrkind="month"]'); await page.waitForTimeout(200)
  assert(/^\S+ \d{4}$|\d{2}\/\d{4}|2026|2027/.test(await page.locator('#main .row b.num').first().innerText()), 'חודשי: ' + await page.locator('#main .row b.num').first().innerText())
  await page.click('[data-ldrshift="-1"]'); await page.waitForTimeout(200)
  assert(await page.locator('#ldrPlat tr', { hasText: PLAT }).count() === 0, 'חודש קודם: הלידים של היום לא שם')
  await page.click('[data-ldrnow]'); await page.click('[data-ldrkind="week"]'); await page.waitForTimeout(200)
  assert(await page.locator('#ldrPlat tr', { hasText: PLAT }).count() === 1, 'השבוע: שוב שם')

  step('💬 שלח לי בוואטסאפ')
  await page.click('[data-act="ldrWa"]'); await page.waitForFunction((n) => true, null); await page.waitForTimeout(1500)
  const m1 = toDan().pop() || ''
  assert(/^📊 דוח שבועי — לידים ועסקאות/.test(m1) && m1.includes('• ' + PLAT + ': 4') && m1.includes(SUP + ': 3 נחתמו') && /\*המדף:\*/.test(m1), 'בוואטסאפ של דן: אותם מספרים')

  step('שליחה אוטומטית: סימון = מהתקופה הבאה; תקופה שנגמרה = פעם אחת')
  const n0 = toDan().length
  await page.check('[data-ldrauto="day"]'); await page.waitForFunction(() => S.settings.ldrAuto && S.settings.ldrAuto.day && S.settings.ldrSent && S.settings.ldrSent.day)
  await page.evaluate(async () => { _ldrAutoAt = 0; await ldrAutoTick() }); await page.waitForTimeout(800)
  assert(toDan().length === n0, 'מיד אחרי הסימון — לא נשלח דוח ישן')
  await page.evaluate(async () => { await write('settings/main', { ldrSent: { day: '2020-01-01' } }, 'update'); _ldrAutoAt = 0; await ldrAutoTick() }); await page.waitForTimeout(1500)
  const auto = toDan().slice(n0)
  assert(auto.length === 1 && /^📊 דוח יומי — לידים ועסקאות/.test(auto[0]), 'יום שנגמר → נשלח הדוח של אתמול, פעם אחת')
  await page.evaluate(async () => { _ldrAutoAt = 0; await ldrAutoTick() }); await page.waitForTimeout(800)
  assert(toDan().length === n0 + 1, 'פתיחה נוספת — לא נשלח שוב')

  step('נייד 390px')
  await page.setViewportSize({ width: 390, height: 860 }); await page.evaluate(() => render()); await page.waitForTimeout(300)
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(ov <= 1, 'ב-390px אין גלילה לרוחב (' + ov + ')')
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true })
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nדוח לידים ועסקאות — הכל עבר ✓')
} finally {
  await page.evaluate(async ([ids, saved]) => {
    for (const id of ids.clients) { await write('clients/' + id, { deletedAt: stamp() }, 'update').catch(() => {}); await write('transactions/tx-' + id, { deletedAt: stamp() }, 'update').catch(() => {}) }
    for (const id of ids.leads) await write('leads/' + id, { deletedAt: stamp() }, 'update').catch(() => {})
    if (saved) await write('settings/main', saved, 'update').catch(() => {})
  }, [ids, saved]).catch((e) => console.error('ניקוי:', e.message))
  await b.close(); mock.close()
}
