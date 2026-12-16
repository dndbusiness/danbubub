/**
 * בדיקת קצה-לקצה — דן 16/12: "לפתוח לרמי רק אפטר יו — כל מי שביקש 100K ומטה · שיראה בדשבורד שלו את החתימות והעמלות ·
 *   45 לשעה לפי שעון · מהירה / רכב 10% מהשכ״ט ללא מע״מ (רק כשנגבה), 20 עסקאות בחודש → 15% רטרו · ליד לנכס: נחתם 300, בוצע 1,500 כנגד גבייה ·
 *   שיראה את התהליכים שלו — סטטוס ואיפה הם נמצאים"
 *   נתונים סינתטיים, נמחקים בסוף; ההגדרות חוזרות.  BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-rami-pay.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), ID = (k) => 'e2erp-' + k + '-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const open = async (k, r, l, w = 1280) => { const ctx = await b.newContext({ viewport: { width: w, height: 900 }, timezoneId: 'Asia/Jerusalem' }); await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(k, r, l), url: BASE }])
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
  await page.addInitScript(([k, l]) => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: k, label: l })) }, [k, l])
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 }); return { page, errs, ctx } }
const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7)
let dan, saved = null
try {
  dan = await open('dan', 'owner', 'דן')
  saved = await dan.page.evaluate(() => ({ users: S.settings.users || [] }))
  step('רמי (מוקד, אפטר יו) · 3 לידים של אפטר יו: 80K · 150K · סכום לא ידוע')
  await dan.page.evaluate(async ([RUN, month]) => {
    const ID = (k) => 'e2erp-' + k + '-' + RUN
    const us = (S.settings.users || []).filter((u) => normUser(u.username) !== 'rami')
    await write('settings/main', { users: [...us, { username: 'rami', resp: 'rami', label: 'רמי', role: 'center', divisions: ['finance'], leadSup: 'אפטר יו' }] }, 'update')
    const L = (k, name, extra) => write('leads/' + ID(k), { id: ID(k), name, phone: '05' + String(Math.floor(Math.random() * 9e7) + 1e7).slice(0, 8), division: 'finance', stage: 'new', source: 'api', marketer: 'אפטר יו', channel: 'אפטר יו', createdAt: stamp(), updatedAt: stamp(), ...extra })
    await L('s80', 'קטן 80K', {}); await write('intakes/' + ID('s80'), { id: ID('s80'), clientId: ID('s80'), kind: 'property', request: { amount: 80000 }, updatedAt: stamp() })
    await L('b150', 'גדול 150K', {}); await write('intakes/' + ID('b150'), { id: ID('b150'), clientId: ID('b150'), kind: 'property', request: { amount: 150000 }, updatedAt: stamp() })
    await L('unk', 'בלי סכום', {})
    /* העסקאות של רמי: פרטית שהוא אימת והחתים (נגבו 3,000 לפני מע״מ) · ליד לנכס שהעביר לניסים (נחתם החודש) · שעתיים בשעון */
    await L('q', 'פרטית של רמי', { resp: 'rami', stage: 'won', verify: { by: 'rami', at: stamp() } })
    await write('clients/' + ID('q'), { id: ID('q'), name: 'פרטית של רמי', leadId: ID('q'), division: 'finance', product: 'private_loan', status: 'open', stage: 'execution', approval: 'approved', fee: 6000, createdAt: stamp(), updatedAt: stamp(), tags: [], log: [] })
    await write('transactions/' + ID('t1'), { id: ID('t1'), clientId: ID('q'), nature: 'income', date: month + '-10', net: 3000, amount: 3540, createdAt: stamp() })
    await L('h', 'נכס שהעביר', { resp: 'nissim', stage: 'won', hot: { by: 'rami', to: 'nissim', at: stamp() } })
    await write('clients/' + ID('h'), { id: ID('h'), name: 'נכס שהעביר', leadId: ID('h'), division: 'finance', product: 'nonbank_mortgage', status: 'open', stage: 'signed_collecting_docs', approval: 'pending', fee: 18000, createdAt: stamp(), updatedAt: stamp(), tags: [], log: [] })
    await write('attendance/' + ID('att'), { id: ID('att'), key: 'rami', label: 'רמי', date: month + '-02', in: { at: month + '-02T07:00:00.000Z' }, out: { at: month + '-02T09:00:00.000Z' } })
    /* דן 17/12: "תוריד לו את המשימות של הצוות — רק את שלו תשאיר" */
    await write('tasks/' + ID('tr'), { id: ID('tr'), title: 'משימה של רמי ' + RUN, resp: 'rami', status: 'open', priority: 'normal', division: 'finance', due: month + '-20', createdAt: stamp() })
    await write('tasks/' + ID('tn'), { id: ID('tn'), title: 'משימה של ניסים ' + RUN, resp: 'nissim', status: 'open', priority: 'normal', division: 'finance', due: month + '-20', createdAt: stamp() })
  }, [RUN, month])

  step('הגדרות ← הרשאות: לרמי "עד 100K"')
  await dan.page.evaluate(() => go('settings')); await dan.page.waitForSelector('[data-leadmax="rami"]', { timeout: 15000 })
  await dan.page.selectOption('[data-leadmax="rami"]', '100000')
  await dan.page.waitForFunction(() => ((S.settings.users || []).find((u) => u.username === 'rami') || {}).leadMax === 100000, null, { timeout: 10000 })
  assert(true, '"לידים של ספק: אפטר יו" + "עד 100K"')

  step('רמי: רואה רק את מי שביקש עד 100K')
  const rami = await open('rami', 'center', 'רמי')
  await rami.page.waitForFunction((id) => S.leads.has(id) && S.intakes.has(id), ID('s80'))
  const vis = await rami.page.evaluate((ids) => ids.map((id) => leadVisible(S.leads.get(id))), [ID('s80'), ID('b150'), ID('unk')])
  assert(vis.join(',') === 'true,false,false', '80K — כן · 150K — לא · סכום לא ידוע — לא (' + vis.join(',') + ')')

  step('רמי ← היום שלי: 💰 העמלות שלי')
  await rami.page.evaluate(() => go('day')); await rami.page.waitForSelector('#payCard .grid4', { timeout: 20000 })
  const txt = (await rami.page.textContent('#payCard')).replace(/\s+/g, ' ')
  assert(/שעות\s*90/.test(txt) && /2 שעות × 45/.test(txt), 'שעות: 2 × 45 = 90')
  assert(/מהירה \/ רכב — 10%\s*300/.test(txt) && /1 עסקאות נגבו · 3,000\s*₪?\s*לפני מע״מ/.test(txt), 'מהירה: 10% מ-3,000 שנגבו (לפני מע״מ) = 300')
  assert(/לידים לנכס\s*300/.test(txt) && /1 נחתמו × 300/.test(txt), 'ליד לנכס שנחתם: 300')
  assert(/סה״כ ל\d+\/\d+\s*690/.test(txt), 'סה״כ: 690')
  assert(/עוד 19 עסקאות החודש ל-15%/.test(txt), 'עוד 19 עסקאות ל-15% רטרו')
  assert(/החתימות שלי/.test(txt) && /פרטית של רמי/.test(txt) && /נכס שהעביר/.test(txt), 'החתימות שלי: שתיהן')
  assert(/התיקים שלי — איפה הם עומדים/.test(txt) && /העברה וביצוע/.test(txt) && /חתם \/ איסוף מסמכים/.test(txt), 'איפה הם עומדים: "העברה וביצוע" (פרטית) · "חתם / איסוף מסמכים" (נכס)')
  assert(!(await rami.page.evaluate(() => /פרטית של רמי/.test(JSON.stringify([...S.transactions.values()])))), 'רמי לא מקבל את התנועות עצמן — רק את החישוב מהשרת')
  await rami.page.waitForFunction((ids) => ids.every((id) => S.tasks.has(id)), [ID('tr'), ID('tn')], { timeout: 15000 })
  await rami.page.evaluate(() => { S.f.taskView = 'all'; go('tasks') }); await rami.page.waitForTimeout(400)
  const tt = await rami.page.textContent('main')
  assert(tt.includes('משימה של רמי ' + RUN) && !tt.includes('משימה של ניסים ' + RUN), 'משימות: רמי רואה רק את שלו — לא של הצוות (גם ב"הכל")')
  await rami.page.setViewportSize({ width: 390, height: 844 }); await rami.page.waitForTimeout(300)
  assert(await rami.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!rami.errs.length, 'בלי שגיאות בדף של רמי' + (rami.errs.length ? ': ' + rami.errs[0] : ''))

  step('רמי לא יכול לבקש את העמלות של מישהו אחר')
  const other = await rami.page.evaluate(async (m) => (await fetch('/api/crm/center-pay?month=' + m + '&user=dan')).json(), month)
  assert(other.user === 'rami', 'user=dan מרמי → עדיין של רמי')

  step('דן ← הגדרות ← עמלות נציגי מוקד: אותו חישוב')
  await dan.page.evaluate(() => { S.f.payUser = 'rami'; S.payData = {}; go('settings') }); await dan.page.waitForSelector('#payCard .grid4', { timeout: 20000 })
  assert(/סה״כ ל\d+\/\d+\s*690/.test((await dan.page.textContent('#payCard')).replace(/\s+/g, ' ')), 'דן רואה 690 לרמי')
  console.log('\n✓ הכל עבר')
} finally {
  if (dan) await dan.page.evaluate(async ([saved, RUN]) => { if (saved) await write('settings/main', saved, 'update').catch(() => {})
    const ID = (k) => 'e2erp-' + k + '-' + RUN
    for (const k of ['s80', 'b150', 'unk', 'q', 'h']) await write('leads/' + ID(k), { deletedAt: stamp() }, 'update').catch(() => {})
    for (const k of ['q', 'h']) await write('clients/' + ID(k), { deletedAt: stamp() }, 'update').catch(() => {})
    await write('transactions/' + ID('t1'), { deletedAt: stamp() }, 'update').catch(() => {}); await write('attendance/' + ID('att'), { deletedAt: stamp() }, 'update').catch(() => {})
    for (const k of ['tr', 'tn']) await write('tasks/' + ID(k), { deletedAt: stamp() }, 'update').catch(() => {}) }, [saved, RUN]).catch(() => {})
  await b.close()
}
