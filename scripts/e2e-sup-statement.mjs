/**
 * 📄 דוח מרוכז לספק לידים (דן 27/12: "אבינועם — הלידים והעסקאות ממנו ודוח מרוכז, כולל כמה אני צריך לשלם לו").
 * שיווק ← חשבון לידים ← 📄 דוח מרוכז: כל החודשים (לידים / לזיכוי / לחיוב / חיוב / שולם / יתרה / מועד) = אותו חישוב של כל חודש בחשבון ·
 * נשאר לשלם + לתשלום עכשיו · ליד שנכנס מהספק ושויך היום לאחר — מסומן · עסקאות מהלידים (שכ״ט, נגבה) · לחיצה = השורות · 390 / 768 / 1280 · תצוגה בלבד.
 * נתונים סינתטיים (ספק "E2E ספק דוח"); הכל חוזר בסוף.
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const SUP = 'E2E ספק דוח', SHEET = 'E2E טבלת דוח', M = new Date().toISOString().slice(0, 7), prevM = (() => { const d = new Date(M + '-01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7) })()
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let saved = null; const IDS = [], OTH = []
const M2 = (() => { const d = new Date(prevM + '-01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7) })()
const txt = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent || '', sel)
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.waitForTimeout(1500); await page.evaluate(() => { const l = document.getElementById('layer'); if (l) l.innerHTML = ''; document.getElementById('callpop')?.remove() })
  saved = await page.evaluate(() => JSON.parse(JSON.stringify({ sheets: S.settings.leadSheets || null, terms: S.settings.leadTerms || null })))
  /* ספק בדיקה, 100 לליד. לפני חודשיים: 3 (אחד לזיכוי) · חודש קודם: 2 · החודש: 4. תשלום 200 על לפני חודשיים. לקוח אחד מליד של החודש הקודם (שכ״ט 5,000, נגבה 2,000). ליד אחד מטבלה אחרת שנכנס "מהספק" ושויך לספק אחר */
  await page.evaluate(async ({ SUP, SHEET, M, prevM, M2, ids, oth }) => {
    const terms = { ...(S.settings.leadTerms || {}) }; terms[SUP] = [{ from: '2020-01', price: 100 }]
    await write('settings/main', { leadSheets: [...(S.settings.leadSheets || []), { key: 'e2est', fileId: 'e2est000000000', label: SHEET, marketer: SUP }, { key: 'e2est2', fileId: 'e2est200000000', label: SHEET + ' 2', marketer: 'E2E ספק אחר' }], leadTerms: terms }, 'update')
    const mk = async (id, day, extra = {}) => { ids.push(id); await write('leads/' + id, { id, name: 'ליד בדיקה ' + id, phone: '05000' + String(ids.length).padStart(5, '7'), source: 'sheet', srcKey: 'e2est', sheet: SHEET, marketer: SUP, division: 'finance', stage: 'followup', createdAt: day + 'T10:00:00', log: [], ...extra }, 'set') }
    await mk('e2est-a1', M2 + '-05'); await mk('e2est-a2', M2 + '-06', { stage: 'credit', creditState: 'approved' }); await mk('e2est-a3', M2 + '-07')
    await mk('e2est-b1', prevM + '-05', { clientId: 'e2est-c1', stage: 'won' }); await mk('e2est-b2', prevM + '-06')
    for (const k of [1, 2, 3, 4]) await mk('e2est-n' + k, M + '-0' + k)
    oth.push('e2est-x1'); await write('leads/e2est-x1', { id: 'e2est-x1', name: 'ליד בדיקה שויך', phone: '0500077799', source: 'sheet', srcKey: 'e2est2', sheet: SHEET + ' 2', marketer: 'E2E ספק אחר', origin: { sup: SUP, how: 'e2e' }, division: 'finance', stage: 'followup', createdAt: M + '-02T10:00:00', log: [] }, 'set')
    await write('clients/e2est-c1', { id: 'e2est-c1', name: 'לקוח בדיקה דוח Test', division: 'finance', product: 'private', status: 'open', stage: 'signed_collecting_docs', leadId: 'e2est-b1', fee: 5000, signDate: prevM + '-10', createdAt: prevM + '-10T10:00:00', log: [] }, 'set')
    await write('transactions/e2est-t1', { id: 'e2est-t1', nature: 'income', clientId: 'e2est-c1', amount: 2000, net: 2000, date: prevM + '-20', division: 'finance', createdAt: prevM + '-20T10:00:00' }, 'set')
    await write('leadBills/e2est-p1', { id: 'e2est-p1', supplier: SUP, division: 'finance', month: M2, amount: 200, date: prevM + '-08', note: 'בדיקה', createdAt: stamp() }, 'set')
    await new Promise((r) => setTimeout(r, 1500))
  }, { SUP, SHEET, M, prevM, M2, ids: IDS, oth: OTH })
  await page.waitForFunction(() => S.leads.has('e2est-n4') && S.clients.has('e2est-c1') && S.leadBills.has('e2est-p1'), null, { timeout: 20000 })
  const snap0 = await page.evaluate((ids) => JSON.stringify(ids.map((p) => { const [c, i] = p.split('/'); return S[c].get(i) })), [...IDS.map((i) => 'leads/' + i), 'clients/e2est-c1', 'leadBills/e2est-p1'])
  step('שיווק ← חשבון לידים ← 📄 דוח מרוכז')
  await page.evaluate(() => { S.f.mkt = 'bill'; S.f.supStmt = null; S.f.billM = null; go('marketing') }); await page.waitForSelector(`[data-supstmt="${SUP}"]`)
  await page.click(`[data-supstmt="${SUP}"]`); await page.waitForTimeout(500)
  assert(/דוח מרוכז — E2E ספק דוח/.test(await txt('main')), 'נפתח "📄 דוח מרוכז — <הספק>"')
  const X = await page.evaluate((SUP) => { const x = supStmtData(SUP, 'finance', today()); return JSON.parse(JSON.stringify({ T: x.T, rows: x.rows.map((r) => [r.m, r.in, r.credit, r.billable, r.charge, r.paid, r.bal]) })) }, SUP)
  assert(X.rows.length === 3 && X.T.in === 9 && X.T.credit === 1 && X.T.billable === 8, 'שלושה חודשים: 9 לידים, 1 לזיכוי, 8 לחיוב (ליד שויך לספק אחר — לא כאן)')
  assert(X.T.charge === 800 && X.T.paid === 200 && X.T.bal === 600 && X.T.owe === 600, 'חויב 800 (8 × 100) · שולם 200 · נשאר לשלם 600')
  assert(X.T.dueNow === 200, 'לתשלום עכשיו = החודשים שהמועד שלהם (ה-10 בחודש שאחרי) עבר: 200 (לפני חודשיים שולם, החודש הקודם 200) · החודש הנוכחי עוד לא')
  const sumOk = await page.evaluate((SUP) => { const x = supStmtData(SUP, 'finance', today()); return x.rows.every((r) => { const S1 = leadBill(r.m, 'finance').sup.find((s) => s.name === SUP); return S1 && S1.charge === r.charge && S1.paid === r.paid }) }, SUP)
  assert(sumOk, 'כל חודש בדוח = אותו חודש בחשבון הלידים (אותו חישוב)')
  const main = await txt('main')
  assert(/נשאר לשלם — הכל/.test(main) && /600/.test(main) && /לתשלום עכשיו/.test(main), 'במסך: "נשאר לשלם — הכל" 600 + "לתשלום עכשיו"')
  assert(/1 לידים נכנסו מE2E ספק דוח ושויכו היום לE2E ספק אחר/.test(main.replace(/\s+/g, ' ')), '⚠ ליד שנכנס מהספק ושויך היום לספק אחר — מסומן עם מספר (לא נספר)')
  assert(/עסקאות מהלידים של E2E ספק דוח/.test(main) && /לקוח בדיקה דוח Test/.test(main) && /5,000/.test(main) && /2,000/.test(main), 'עסקאות מהלידים: הלקוח, שכ״ט 5,000, נגבה 2,000')
  await page.click('[data-billdrill="away"]'); await page.waitForTimeout(300)
  assert(/ליד בדיקה שויך/.test(await txt('#layer')), 'לחיצה על המספר = הליד עצמו'); await page.evaluate(() => { $('layer').innerHTML = '' })
  const firstM = X.rows[0][0]
  await page.click(`[data-supstmtm="${firstM}"]`); await page.waitForTimeout(400)
  assert(await page.evaluate((m) => !S.f.supStmt && S.f.billM === m && !!document.querySelector('[data-billm="' + m + '"][aria-pressed="true"]'), firstM), 'לחיצה על חודש = החשבון של אותו חודש (גם חודש ישן)')
  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await page.setViewportSize({ width: w, height: h }); await page.evaluate((SUP) => { S.f.supStmt = SUP; render() }, SUP); await page.waitForTimeout(300)
    assert(await page.evaluate((w) => document.documentElement.scrollWidth <= w + 2, w), w + 'px — בלי גלילה לרוחב')
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/supstmt-' + w + '.png', fullPage: true })
  }
  const snap1 = await page.evaluate((ids) => JSON.stringify(ids.map((p) => { const [c, i] = p.split('/'); return S[c].get(i) })), [...IDS.map((i) => 'leads/' + i), 'clients/e2est-c1', 'leadBills/e2est-p1'])
  assert(snap0 === snap1, 'הדוח לא שינה אף רשומה (תצוגה בלבד)')
  await page.click('[data-supstmt=""]'); await page.waitForTimeout(300)
  assert(await page.evaluate(() => !S.f.supStmt && !!document.querySelector('[data-supstmt]')), '"← חשבון לידים" חוזר')
  assert(!errs.length, 'בלי שגיאות ' + errs.join(' | '))
  console.log('\n✓ הכל עבר')
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  await page.evaluate(async ({ saved, ids }) => {
    await write('settings/main', { leadSheets: saved.sheets || [], leadTerms: saved.terms || {} }, 'update').catch(() => {})
    for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {})
  }, { saved, ids: [...IDS, ...OTH].map((i) => 'leads/' + i).concat(['clients/e2est-c1', 'transactions/e2est-t1', 'leadBills/e2est-p1']) }).catch(() => {})
  await b.close()
}
