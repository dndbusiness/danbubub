/**
 * 📊 כמה כל ספק שווה לעסק (דן 27/12: "כמה עולה ליד, כמה עולה לקוח שחתם / משלם, יחס מענה, המרה, היקף שנחתם מול שנגבה, קטנות / נכס,
 * העמלות של רמי · כל ספק לידים נשמרים על לידים ממנו"). שיווק ← חשבון לידים ← 📊 → השוואה → פירוט ספק (קטנות / נכס, חודש אחרי חודש).
 * נתונים סינתטיים (ספק "E2E ספק שווי"); הכל חוזר בסוף. תצוגה בלבד.
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const SUP = 'E2E ספק שווי', SHEET = 'E2E טבלת שווי', M = new Date().toISOString().slice(0, 7), prevM = (() => { const d = new Date(M + '-01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7) })()
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let saved = null; const IDS = []
const txt = (sel) => page.evaluate((s) => (document.querySelector(s)?.textContent || '').replace(/\s+/g, ' '), sel)
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.waitForTimeout(1500); await page.evaluate(() => { const l = document.getElementById('layer'); if (l) l.innerHTML = ''; document.getElementById('callpop')?.remove() })
  saved = await page.evaluate(() => JSON.parse(JSON.stringify({ sheets: S.settings.leadSheets || null, terms: S.settings.leadTerms || null })))
  /* ספק בדיקה, 100 לליד: חודש קודם — 5 לידים (1 לזיכוי, 3 נענו), 2 נחתמו: פרטית (שכ״ט 4,000, נגבה 4,000) ונכס (שכ״ט 20,000, לא נגבה).
     ליד שישי נכנס מהספק (origin) והטבלה שלו שויכה היום לספק אחר — נשאר על הספק בשווי */
  await page.evaluate(async ({ SUP, SHEET, prevM, ids }) => {
    const terms = { ...(S.settings.leadTerms || {}) }; terms[SUP] = [{ from: '2020-01', price: 100 }]
    await write('settings/main', { leadSheets: [...(S.settings.leadSheets || []), { key: 'e2esw', fileId: 'e2esw000000000', label: SHEET, marketer: SUP }, { key: 'e2esw2', fileId: 'e2esw200000000', label: SHEET + ' 2', marketer: 'E2E ספק אחר' }], leadTerms: terms }, 'update')
    const mk = async (id, day, extra = {}) => { ids.push('leads/' + id); await write('leads/' + id, { id, name: 'ליד שווי ' + id, phone: '05000' + String(ids.length).padStart(5, '8'), source: 'sheet', srcKey: 'e2esw', sheet: SHEET, marketer: SUP, division: 'finance', stage: 'new', createdAt: day + 'T10:00:00', log: [], ...extra }, 'set') }
    await mk('e2esw-1', prevM + '-03', { stage: 'won', clientId: 'e2esw-c1', ctype: 'פרטית' })
    await mk('e2esw-2', prevM + '-04', { stage: 'won', clientId: 'e2esw-c2', ctype: 'נכסים' })
    await mk('e2esw-3', prevM + '-05', { stage: 'followup' }); await mk('e2esw-4', prevM + '-06', { stage: 'noanswer' }); await mk('e2esw-5', prevM + '-07', { stage: 'credit', creditState: 'approved' })
    await mk('e2esw-6', prevM + '-08', { stage: 'followup', srcKey: 'e2esw2', sheet: SHEET + ' 2', marketer: 'E2E ספק אחר', origin: { sup: SUP, how: 'e2e' } })
    ids.push('clients/e2esw-c1', 'clients/e2esw-c2', 'transactions/e2esw-t1')
    await write('clients/e2esw-c1', { id: 'e2esw-c1', name: 'לקוח שווי Test א', division: 'finance', product: 'private_loan', status: 'open', stage: 'signed_collecting_docs', leadId: 'e2esw-1', fee: 4000, signDate: prevM + '-10', createdAt: prevM + '-10T10:00:00', log: [] }, 'set')
    await write('clients/e2esw-c2', { id: 'e2esw-c2', name: 'לקוח שווי Test ב', division: 'finance', status: 'open', stage: 'signed_collecting_docs', leadId: 'e2esw-2', fee: 20000, signDate: prevM + '-12', createdAt: prevM + '-12T10:00:00', log: [] }, 'set')
    await write('transactions/e2esw-t1', { id: 'e2esw-t1', nature: 'income', clientId: 'e2esw-c1', amount: 4000, net: 4000, date: prevM + '-25', division: 'finance', createdAt: prevM + '-25T10:00:00' }, 'set')
    await new Promise((r) => setTimeout(r, 1500))
  }, { SUP, SHEET, prevM, ids: IDS })
  await page.waitForFunction(() => S.leads.has('e2esw-6') && S.clients.has('e2esw-c2') && S.transactions.has('e2esw-t1'), null, { timeout: 20000 })
  const snap = () => page.evaluate((ids) => JSON.stringify(ids.map((p) => { const [c, i] = p.split('/'); return S[c].get(i) })), IDS)
  const snap0 = await snap()

  step('שיווק ← חשבון לידים ← 📊 כמה כל ספק שווה')
  await page.evaluate(() => { S.f.mkt = 'bill'; S.f.supStmt = null; S.f.supWorth = null; S.f.swSup = null; S.f.swP = 'prev'; go('marketing') }); await page.waitForSelector('[data-supworth="1"]')
  await page.click('[data-supworth="1"]'); await page.waitForSelector(`[data-swsup="${SUP}"]`)
  const R = await page.evaluate((SUP) => { const cur = today().slice(0, 7), [f, t] = swPeriod('prev', cur), X = supWorthData('finance', f, t), r = X.rows.find((x) => x.k === SUP); return JSON.parse(JSON.stringify({ r: { ...r, ids: null, months: r.months.map((m) => [m.k, m.leads, m.cost]), kinds: r.kinds.map((k) => [k.k, k.leads, k.signed, k.fee]) } })) }, SUP)
  const r = R.r
  assert(r.leads === 6 && r.credit === 1 && r.valid === 5, '6 לידים מהספק (כולל הליד שהטבלה שלו שויכה לספק אחר) · 1 לזיכוי · 5 תקינים')
  assert(r.answered === 4 && r.answerRate === 80, 'יחס מענה: 4 מתוך 5 = 80% (2 נחתמו + 2 "פולו אפ"; "אין מענה" — לא)')
  assert(r.signed === 2 && r.signRate === 40 && r.paying === 1 && r.payRate === 20, 'נחתמו 2 (40%) · שילמו 1 (20%)')
  assert(r.fee === 24000 && r.collected === 4000 && r.open === 20000, 'שווי שנחתם 24,000 · נגבה 4,000 · פתוח 20,000')
  assert(r.cost === 500 && r.perLead === 83.33 && r.perSigned === 250 && r.perPaying === 500, 'עלות 500 (5 × 100, לזיכוי לא) · לליד 83.33 · ללקוח שחתם 250 · ללקוח משלם 500')
  assert(r.all === r2n(500 + r.comm + r.hours) && r.net === r2n(4000 - r.all) && r.netPot === r2n(24000 - r.all), 'הוצאה כוללת = לידים + עמלות + שעות · נטו בפועל = נגבה − הוצאה · נטו פוטנציאל = שווי − הוצאה')
  assert(r.leadMultiple === 8, 'מכפיל על עלות הלידים בלבד ×8 (4,000 ÷ 500)')
  const ks = Object.fromEntries(r.kinds.map((k) => [k[0], k]))
  assert(ks.small && ks.small[2] === 1 && ks.small[3] === 4000 && ks.prop && ks.prop[2] === 1 && ks.prop[3] === 20000, 'קטנות / נכס: פרטית 4,000 · נכס 20,000 (הסוג מהתיק)')
  const main = await txt('main')
  assert(/השוואה בין הספקים/.test(main) && main.includes(SUP), 'טבלת ההשוואה עם הספק')
  await page.click(`[data-billdrill="${SUP}|s"]`); await page.waitForTimeout(300)
  assert(/לקוח שווי Test א/.test(await txt('#layer')) && /לקוח שווי Test ב/.test(await txt('#layer')), 'לחיצה על "נחתמו" = הלקוחות'); await page.evaluate(() => { $('layer').innerHTML = '' })
  await page.click(`[data-billdrill="${SUP}|l"]`); await page.waitForTimeout(300)
  assert(/ליד שווי e2esw-6/.test(await txt('#layer')), 'לחיצה על "לידים" = הלידים, כולל זה ששויך לספק אחר'); await page.evaluate(() => { $('layer').innerHTML = '' })

  step('פירוט הספק: קטנות / נכס, חודש אחרי חודש')
  await page.click(`[data-swsup="${SUP}"]`); await page.waitForTimeout(400)
  const det = await txt('main')
  assert(/קטנות \/ נכס/.test(det) && /עסקאות קטנות — פרטית \/ רכב/.test(det) && /כנגד נכס/.test(det), 'פירוט: קטנות / נכס')
  assert(/חודש אחרי חודש — המגמה/.test(det) && /יחס מענה/.test(det) && /ללקוח משלם/.test(det), 'פירוט: מגמה, יחס מענה, עלות ללקוח משלם')
  await page.click(`[data-supstmt="${SUP}"]`); await page.waitForTimeout(400)
  assert(await page.evaluate((SUP) => S.f.supStmt === SUP && !S.f.supWorth && /דוח מרוכז/.test(document.querySelector('main').textContent), SUP), '"📄 דוח מרוכז — כמה לשלם" פותח את הדוח של הספק')
  await page.click(`[data-swsupgo="${SUP}"]`); await page.waitForTimeout(400)
  assert(await page.evaluate((SUP) => S.f.supWorth && S.f.swSup === SUP, SUP), 'ומהדוח המרוכז — "📊 כמה הספק שווה" חוזר לפירוט')

  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await page.setViewportSize({ width: w, height: h })
    for (const sup of [null, SUP]) { await page.evaluate((s) => { S.f.swSup = s; render() }, sup); await page.waitForTimeout(300)
      assert(await page.evaluate((w) => document.documentElement.scrollWidth <= w + 2, w), w + 'px ' + (sup ? 'פירוט' : 'השוואה') + ' — בלי גלילה לרוחב')
      if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/worth-' + (sup ? 'd' : 't') + '-' + w + '.png', fullPage: true }) }
  }
  step('הספק של טבלה — רק דן והדס (דן 27/12: "הדס כן, רמי לא")')
  const gate = await page.evaluate(() => { const o = { isDan: S.isDan, role: S.role }, r = {}; for (const [d, role] of [[false, 'center'], [false, 'admin'], [false, 'partner'], [true, 'owner']]) { S.isDan = d; S.role = role; r[role] = canSetSrcSup() } S.isDan = o.isDan; S.role = o.role; return r })
  assert(gate.owner && gate.admin && !gate.center && !gate.partner, 'דן והדס — כן · רמי (מוקד) וניסים — לא')
  assert(await page.evaluate(() => { const o = { isDan: S.isDan, role: S.role }, run = () => { try { return leadSheetCard() } catch (e) { return 'ERR ' + e.message } }; const dan = run(); S.isDan = false; S.role = 'center'; const rami = run(); S.isDan = o.isDan; S.role = o.role; return /data-srcsup/.test(dan) && !/data-srcsup/.test(rami) }), 'בורר "הספק של כל טבלה" — אצל דן כן, אצל רמי לא')
  assert(await snap() === snap0, 'הצפייה לא שינתה אף רשומה')
  await page.click('[data-swsup=""]'); await page.waitForTimeout(200); await page.click('[data-supworth=""]'); await page.waitForTimeout(300)
  assert(await page.evaluate(() => !S.f.supWorth && !!document.querySelector('[data-supworth="1"]')), '"← חשבון לידים" חוזר')
  assert(!errs.length, 'בלי שגיאות ' + errs.join(' | '))
  console.log('\n✓ הכל עבר')
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  await page.evaluate(async ({ saved, ids }) => {
    await write('settings/main', { leadSheets: saved.sheets || [], leadTerms: saved.terms || {} }, 'update').catch(() => {})
    for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {})
  }, { saved, ids: IDS }).catch(() => {})
  await b.close()
}
function r2n(v) { return Math.round(v * 100) / 100 }
