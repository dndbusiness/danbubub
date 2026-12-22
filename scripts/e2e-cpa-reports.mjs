/**
 * דן 22/12: 📊 דוחות רו״ח — כמה רואי חשבון (הגדרות ← רואי החשבון, רק דן) · לכל לקוח רואה חשבון בכרטיס · רווח והפסד / סיכום מע״מ / תלוש שכר
 *   במבנה המקובל → 👁 טיוטה (PDF) → ✍️ שלח לחתימת רו״ח: חתימה בקוד, על נייר המכתבים של רואה החשבון שנבחר → cpaReports עם החישוב · 390px.
 *   נתונים סינתטיים.  BASE_URL=http://localhost:3000 node scripts/e2e-cpa-reports.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), CID = 'e2ecpa-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const main = async () => (await page.textContent('main')).replace(/\s+/g, ' ')
const fill = async (k, v) => { await page.fill(`[data-cpa="${CID}|${k}"]`, String(v)) }
const api = (body) => page.evaluate(async (b) => { const r = await fetch('/api/crm/cpa-pnl', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, type: r.headers.get('content-type'), j: r.headers.get('content-type')?.includes('json') ? await r.json() : null } }, body)
let saved
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  saved = await page.evaluate(() => ({ cpa: S.settings.cpa ?? null, cpas: S.settings.cpas ?? null }))
  await page.evaluate(async () => { await write('settings/main', { cpas: [], cpa: null }, 'update') })
  await page.evaluate(async (id) => { await write('clients/' + id, { id, name: 'לקוח דוחות Test', idNumber: '000000018', division: 'finance', product: 'nonbank_mortgage', status: 'open', stage: 'prospect', tags: [], log: [], createdAt: stamp(), updatedAt: stamp() }) }, CID)
  await page.waitForFunction((x) => S.clients.has(x), CID)
  await page.evaluate((id) => go('client', id), CID)
  await page.click(`[data-ctool="${CID}|cpapnl"]`); await page.waitForSelector('[data-act="cpaSend"]')
  assert(await page.isDisabled('[data-act="cpaSend"]') && /אין רואי חשבון במערכת/.test(await main()), 'בלי רואי חשבון — אי אפשר לשלוח')
  // הגדרות: שני רואי חשבון
  await page.evaluate(() => go('settings')); await page.waitForSelector('[data-act="cpaAdd"]')
  const rows = page.locator('.cparow')
  await rows.nth(0).locator('[data-cpak="name"]').fill('יוסף לדוגמה'); await rows.nth(0).locator('[data-cpak="license"]').fill('11111'); await rows.nth(0).locator('[data-cpak="phone"]').fill('0500000001')
  await page.click('[data-act="cpaAdd"]'); await page.waitForFunction(() => document.querySelectorAll('.cparow').length === 2)
  await rows.nth(1).locator('[data-cpak="name"]').fill('שני לדוגמה'); await rows.nth(1).locator('[data-cpak="license"]').fill('22222'); await rows.nth(1).locator('[data-cpak="office"]').fill('משרד שני Test'); await rows.nth(1).locator('[data-cpak="phone"]').fill('0500000002')
  await page.click('[data-act="cpaSave"]'); await page.waitForFunction(() => (S.settings.cpas || []).length === 2)
  const ids = await page.evaluate(() => S.settings.cpas.map((x) => x.id))
  assert(ids.length === 2 && ids[0] !== ids[1], 'שני רואי חשבון נשמרו, מזהה לכל אחד')
  // הכרטיס: בחירת השני
  await page.evaluate((id) => go('client', id), CID); await page.waitForTimeout(300); if (!(await page.$(`[data-cpasel="${CID}"]`))) await page.click(`[data-ctool="${CID}|cpapnl"]`); await page.waitForSelector(`[data-cpasel="${CID}"]`)
  await page.selectOption(`[data-cpasel="${CID}"]`, ids[1]); await page.waitForFunction(([id, v]) => S.clients.get(id).cpaId === v, [CID, ids[1]])
  assert(true, 'רואה החשבון נשמר בכרטיס הלקוח')
  // רווח והפסד
  await fill('pnl.businessName', 'עסק לדוגמה Shop'); await fill('pnl.from', '2026-01-01'); await fill('pnl.to', '2026-12-31')
  await fill('pnl.revenue', 'הכנסות ; 374,050'); await fill('pnl.expenses', 'ביטוח ; 1865\nהנהלת חשבונות ; 3500')
  await page.click('[data-act="cpaKind"][data-t="vat"]'); await page.click('[data-act="cpaKind"][data-t="pnl"]')
  assert(/רווח נקי: 368,685/.test(await main()), 'רווח והפסד: 374,050 − 5,365 = 368,685')
  const input = (k) => page.evaluate(([id, k]) => cpaInput(S.clients.get(id), k), [CID, k])
  let r = await api({ kind: 'pnl', preview: true, clientId: CID, cpaId: ids[1], input: await input('pnl') })
  assert(r.status === 200 && r.type === 'application/pdf', 'טיוטת רווח והפסד = PDF')
  // מע״מ
  await page.click('[data-act="cpaKind"][data-t="vat"]'); await fill('vat.businessName', 'עסק לדוגמה'); await fill('vat.year', '2026')
  await fill('vat.r.02.taxable', 152352); await fill('vat.r.02.inputOther', 7483); await fill('vat.r.04.taxable', 162455); await fill('vat.r.04.inputOther', 6105)
  r = await api({ kind: 'vat', preview: true, clientId: CID, cpaId: ids[1], input: await input('vat') })
  assert(r.status === 200 && r.type === 'application/pdf', 'טיוטת סיכום מע״מ = PDF')
  r = await api({ kind: 'vat', clientId: CID, clientName: 'לקוח דוחות Test', cpaId: ids[1], input: await input('vat') })
  assert(r.status === 200 && r.j.ok && r.j.envelopeId, 'סיכום מע״מ נשלח לחתימה')
  // תלוש
  await page.click('[data-act="cpaKind"][data-t="payslip"]'); await page.waitForSelector(`[data-cpa="${CID}|ps.employer.name"]`)
  await fill('ps.employer.name', 'חברה לדוגמה בע"מ'); await fill('ps.employer.deductionsFile', '910000000'); await fill('ps.month', '08/2026')
  await fill('ps.payments', '001 ; משכורת ; 20000\n020 ; פרמיה ; 15177\n046 ; שווי רכב ; 0 ; 5510\n018 ; בונוס ; 20000'); await fill('ps.pensionFunds', 'קרן פנסיה ; 3300\nקרן השתלמות ; 392.80')
  r = await api({ kind: 'payslip', preview: true, clientId: CID, cpaId: ids[1], input: await input('payslip') })
  assert(r.status === 200 && r.type === 'application/pdf', 'טיוטת תלוש = PDF')
  r = await api({ kind: 'payslip', clientId: CID, clientName: 'לקוח דוחות Test', cpaId: ids[1], input: await input('payslip') })
  assert(r.status === 200 && r.j.ok, 'תלוש נשלח לחתימה')
  const env2 = await page.evaluate(async (id) => (await (await fetch('/api/sign?client=' + encodeURIComponent(id))).json()).envelopes, CID)
  const ps = env2.find((e) => /תלוש שכר 08\/2026/.test(e.title))
  const who = JSON.stringify(ps?.people || [])
  assert(ps && /0002/.test(who) && !/0001/.test(who), 'החותם = רואה החשבון שנבחר בכרטיס (הנייד שלו)')
  // מאזן + אישור רו״ח + בדיקה צולבת (22/12)
  await page.click('[data-act="cpaKind"][data-t="pnl"]'); await fill('pnl.from', '2026-01-01'); await fill('pnl.to', '2026-12-31')
  r = await api({ kind: 'pnl', clientId: CID, clientName: 'לקוח דוחות Test', cpaId: ids[1], input: await input('pnl') })
  assert(r.status === 200 && r.j.checks.length === 1 && /דיווחי המע"מ/.test(r.j.checks[0]), 'בדיקה צולבת: הכנסות ברווח והפסד ≠ דיווחי המע״מ → נכתב לרואה החשבון')
  await page.click('[data-act="cpaKind"][data-t="balance"]'); await page.waitForSelector(`[data-cpa="${CID}|bal.currentAssets"]`)
  await fill('bal.businessName', 'עסק לדוגמה'); await fill('bal.date', '2026-12-31')
  await fill('bal.currentAssets', 'מזומנים ; 120000\nלקוחות ; 85000'); await fill('bal.fixedAssets', 'ציוד, נטו ; 40000'); await fill('bal.currentLiabilities', 'ספקים ; 30000'); await fill('bal.equity', 'הון בעלים ; 200000')
  await page.click('[data-act="cpaKind"][data-t="letter"]'); await page.click('[data-act="cpaKind"][data-t="balance"]')
  assert(/הפרש: 15,000/.test(await main()), 'מאזן: הפרש מוצג במסך (245,000 מול 230,000)')
  r = await api({ kind: 'balance', preview: true, clientId: CID, cpaId: ids[1], input: await input('balance') })
  assert(r.status === 422 && /לא מאוזן/.test(r.j.message), 'מאזן לא מאוזן → לא יוצא')
  await fill('bal.equity', 'הון בעלים ; 215000'); await page.selectOption(`[data-cpa="${CID}|bal.audited"]`, 'yes')
  assert(/ביקר בפועל/.test(await main()), 'מבוקר → אזהרה במסך')
  r = await api({ kind: 'balance', clientId: CID, clientName: 'לקוח דוחות Test', cpaId: ids[1], input: await input('balance') })
  assert(r.status === 200 && r.j.ok, 'מאזן מבוקר נשלח לחתימה')
  await page.click('[data-act="cpaKind"][data-t="letter"]'); await page.waitForSelector(`[data-cpa="${CID}|let.to"]`)
  await fill('let.to', 'בנק לדוגמה'); await fill('let.businessName', 'עסק לדוגמה'); await fill('let.years', '2026 ; 374050 ; 368685')
  r = await api({ kind: 'letter', clientId: CID, clientName: 'לקוח דוחות Test', cpaId: ids[1], input: await input('letter') })
  assert(r.status === 200 && r.j.ok && r.j.checks.length === 1 && /דיווחי המע"מ/.test(r.j.checks[0]), 'אישור רו״ח נשלח; תואם לרווח והפסד, לא לדיווחי המע״מ → הערה')
  const env3 = await page.evaluate(async (id) => (await (await fetch('/api/sign?client=' + encodeURIComponent(id))).json()).envelopes, CID)
  assert(env3.some((e) => /מאזן מבוקר 2026/.test(e.title)) && env3.some((e) => /אישור רו״ח/.test(e.title)), 'מאזן ואישור בחתימות הכרטיס')
  // חסר שדה → הסבר
  r = await api({ kind: 'payslip', preview: true, clientId: CID, cpaId: ids[1], input: { ...(await input('payslip')), month: '13/2026' } })
  assert(r.status === 422 && /חודש לא תקין/.test(r.j.message), 'חודש שגוי → הסבר, לא נשלח')
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs[0] : ''))
} finally {
  await page.evaluate(async ([id, sv]) => { try { await write('clients/' + id, { deletedAt: stamp() }, 'update'); if (sv) await write('settings/main', { cpas: sv.cpas ?? [], cpa: sv.cpa }, 'update') } catch {} }, [CID, saved]).catch(() => {})
  await b.close()
}
