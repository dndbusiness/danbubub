/**
 * דן 22/12: "תוכנה לחשב שכר" — כלי עבודה פנימי. 🧾 כלי רו״ח ← 👥 שכר:
 *   מעסיק (תיק ניכויים) → 2 עובדים (רכיבים קבועים, קופה, יתרות פתיחה) → הרצה לינואר (בונוס + חופשה, עובד אחד מדלג)
 *   → תלושים + סיכום 102 → 👁 תלוש = PDF → אישור = נעול (הרצה חוזרת לא דורסת) → פברואר: מצטבר מינואר + יתרת חופשה
 *   → מנהל אחר = 403 · cpaPayroll לא בסנכרון · 390px. נתונים סינתטיים.  BASE_URL=http://localhost:3000 node scripts/e2e-client-payroll.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), CID = 'e2epay-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const main = async () => (await page.textContent('main')).replace(/\s+/g, ' ')
const msg = (re) => page.waitForFunction(([id, r]) => { const P = S.pay && S.pay[id]; return P && new RegExp(r).test(P.msg || '') }, [CID, re], { timeout: 20000 })
const P = () => page.evaluate((id) => S.pay[id], CID)
const fill = async (o) => { for (const [k, v] of Object.entries(o)) await page.fill('#' + k, String(v)) }
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async (id) => { await write('clients/' + id, { id, name: 'מעסיק Test שכר', division: 'finance', product: 'nonbank_mortgage', status: 'open', stage: 'prospect', tags: [], log: [], createdAt: stamp(), updatedAt: stamp() }) }, CID)
  await page.waitForFunction((x) => S.clients.has(x), CID)
  await page.evaluate((id) => go('client', id), CID)
  await page.click(`[data-acctgo="${CID}"]`); await page.click('[data-accttool="pay"]')
  await page.waitForSelector('#payErDed')
  await fill({ payErName: 'מעסיק Test בע"מ', payErCid: '510000000', payErDed: '12' }); await page.click('[data-act="paySaveEr"]'); await msg('תיק ניכויים')
  assert(true, 'תיק ניכויים שגוי נדחה')
  await page.fill('#payErDed', '910000000'); await page.click('[data-act="paySaveEr"]'); await msg('✓ נשמר')
  await page.click('[data-payedit="new"]')
  await fill({ payEName: 'עובדת א', payEId: '000000018', payEStart: '2024-03-01', payEFixed: '001 ; משכורת ; 12000', payEFunds: 'קרן פנסיה ; 720', payEErP: 780, payEVacA: 1.25, payEVacO: 6 })
  await page.click('[data-act="paySaveEmp"]'); await msg('✓ נשמר')
  await page.click('[data-payedit="new"]'); await fill({ payEName: 'עובד ב', payEId: '000000026', payEFixed: 'משכורת ; 8000' }); await page.click('[data-act="paySaveEmp"]'); await msg('✓ נשמר')
  await page.click('[data-payedit="new"]'); await fill({ payEName: 'כפול', payEId: '000000026', payEFixed: 'משכורת ; 1' }); await page.click('[data-act="paySaveEmp"]'); await msg('כבר יש עובד')
  assert(true, 'אותה ת״ז פעמיים נדחית'); await page.click('[data-act="payCancel"]')
  assert((await P()).data.employees.length === 2, '2 עובדים')
  const [a, bb] = (await P()).data.employees.map((e) => e.id)
  await page.fill('#payMonth', '01/2026'); await page.click('[data-act="payMonthGo"]'); await page.waitForSelector(`[data-payvar="${a}|extraTxt"]`)
  await page.fill(`[data-payvar="${a}|extraTxt"]`, '090 ; בונוס ; 3000'); await page.fill(`[data-payvar="${a}|vacationUsed"]`, '2'); await page.fill(`[data-payvar="${a}|workDays"]`, '21')
  await page.check(`[data-payvar="${bb}|skip"]`)
  await page.click('[data-act="payRun"]'); await msg('הורצו 1')
  await page.waitForFunction((id) => S.pay[id].run && S.pay[id].run.slips.length === 1, CID)
  let run = (await P()).run
  assert(run.slips[0].calc.gross === 15000 && /דולגו: עובד ב/.test((await P()).msg), 'ינואר: תלוש אחד, ברוטו 15,000 (משכורת + בונוס) · עובד ב דולג')
  assert(run.r102.incomeTax === run.slips[0].calc.incomeTax && run.r102.blTotal > 0 && /לדיווח 102/.test(await main()), 'סיכום 102: מס הכנסה + ב״ל ובריאות')
  const pdf = await page.evaluate(async ([id, s]) => { const r = await fetch('/api/crm/cpa-pnl', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'payslip', clientId: id, input: s.input, preview: true }) }); return [r.status, r.headers.get('content-type')] }, [CID, run.slips[0]])
  assert(pdf[0] === 200 ? /pdf/.test(pdf[1]) : pdf[0] === 422, '👁 תלוש מההרצה — PDF (או 422 בלי פרטי רואה חשבון: ' + pdf[0] + ')')
  page.on('dialog', (d) => d.accept())
  await page.click('[data-act="payApprove"]'); await msg('אושר')
  await page.click('[data-act="payMonthGo"]').catch(() => {}); await page.waitForFunction((id) => S.pay[id].run, CID)
  assert(/מאושר/.test(await main()), 'ינואר אושר ונעול')
  const st = await page.evaluate(async (id) => (await fetch('/api/crm/cpa-payroll', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ clientId: id, action: 'run', month: '01/2026', vars: {} }) })).json(), CID)
  assert(st.made === 1 && st.locked === 1, 'הרצה חוזרת על ינואר: התלוש המאושר לא נדרס, עובד ב (שלא דולג הפעם) נוסף')
  await page.fill('#payMonth', '02/2026'); await page.click('[data-act="payMonthGo"]'); await page.waitForSelector('[data-act="payRun"]')
  await page.evaluate((id) => { S.pay[id].vars = {}; render() }, CID)
  await page.click('[data-act="payRun"]'); await msg('הורצו 2')
  await page.waitForFunction((id) => S.pay[id].run && S.pay[id].run.slips.length === 2, CID)
  run = (await P()).run; const fa = run.slips.find((s) => s.empId === a)
  assert(fa.input.ytdPrev && fa.input.ytdPrev.gross === 15000 && fa.calc.cumulative, 'פברואר: מצטבר מינואר (15,000) — מס בחישוב מצטבר')
  assert(fa.input.vacation.prev === 5.25 && fa.input.ytdPrev.funds['קרן פנסיה'] === 720, 'יתרת חופשה עברה (6 + 1.25 − 2) · מצטבר לכל קופה')
  assert(await page.evaluate(() => !(S.coll && (S.coll.cpaPayroll || S.coll.cpaPayslips))), 'השכר לא בסנכרון לדפדפן')
  const ctxA = await b.newContext(); await ctxA.addCookies([{ name: 'harel_crm_user', value: cookie('e2e-admin-' + RUN, 'admin', 'מנהל'), url: BASE }])
  const pA = await ctxA.newPage(); await pA.goto(BASE + '/crm/login').catch(() => {})
  assert(await pA.evaluate(async (id) => (await fetch('/api/crm/cpa-payroll?client=' + id)).status, CID) === 403, 'מנהל שאינו דן = 403'); await ctxA.close()
  if (process.env.SHOT) await page.locator('.card:has(h2:has-text("שכר"))').screenshot({ path: process.env.SHOT + '-1280.png' })
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
} finally {
  await page.evaluate(async (id) => { await write('clients/' + id, null, 'delete') }, CID).catch(() => {})
  await b.close()
}
