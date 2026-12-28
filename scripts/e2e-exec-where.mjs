/**
 * 🏦 הסתיימו — לא ידוע איפה בוצע (דן 28/12: "תשלח לי לאישור את כל הלקוחות שהתהליך הסתיים ולא יודעים איפה בוצע — שאבצע להם לאן"):
 *   היום שלי ← 🧭 ההחלטות שלי → "הסתיימו — לא ידוע איפה בוצע (N)": הסתיים בלי הגשה "בוצע" — כן · כבר יש "בוצע" / בוטל / נסגר — לא אושר / מדף / נדל״ן — לא ·
 *   "איפה בוצע" → הגוף שאישר ממולא → שמור = רק ההגשה "בוצע" + יומן; סטטוס / שלב / שכ״ט / גבייה בלי שינוי → יוצא מהרשימה · גוף אחר בשם · בלי גוף = הסבר ·
 *   עובד אחר לא רואה · 390 / 768 / 1280. נתונים סינתטיים.
 *   BASE_URL=http://localhost:3000 node scripts/e2e-exec-where.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), ID = (k) => 'e2exw-' + k + '-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const open = async (who, role, label, vp = { width: 1280, height: 900 }) => {
  const ctx = await b.newContext({ viewport: vp, timezoneId: 'Asia/Jerusalem' })
  await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(who, role, label), url: BASE }])
  const page = await ctx.newPage(); page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.addInitScript(([r, l]) => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: r, label: l })) }, [who, label])
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  return page
}
const A = ID('appr'), B = ID('nosub'), X = ID('exec'), Cn = ID('cancel'), Rj = ID('rej'), H = ID('hold'), R = ID('re'), O = ID('open')
const ids = [A, B, X, Cn, Rj, H, R, O]
const listed = (p) => p.evaluate(() => execUnknown().map((c) => c.id))
let page
try {
  page = await open('dan', 'owner', 'דן')
  await page.evaluate(async ([A, B, X, Cn, Rj, H, R, O, RUN]) => {
    const base = { division: 'finance', log: [], createdAt: stamp(), fee: 10000, baseAmount: 500000 }
    await write('clients/' + A, { id: A, name: 'לקוח אושר ' + RUN, ...base, status: 'won', stage: 'completed', approval: 'finished', signDate: '2026-10-01', submissions: [{ bank: 'גוף בדיקה א', status: 'declined' }, { bank: 'גוף בדיקה ב', status: 'approved', amount: 480000 }] })
    await write('clients/' + B, { id: B, name: 'לקוח בלי הגשות ' + RUN, ...base, status: 'won', stage: 'completed', approval: 'finished', submissions: [] })
    await write('clients/' + X, { id: X, name: 'לקוח בוצע ' + RUN, ...base, status: 'won', stage: 'completed', approval: 'finished', submissions: [{ bank: 'גוף בדיקה ב', status: 'executed' }] })
    await write('clients/' + Cn, { id: Cn, name: 'לקוח בוטל ' + RUN, ...base, status: 'cancelled', stage: 'completed', approval: 'cancelled', submissions: [] })
    await write('clients/' + Rj, { id: Rj, name: 'לקוח לא אושר ' + RUN, ...base, status: 'rejected', stage: 'completed', approval: 'rejected', submissions: [] })
    await write('clients/' + H, { id: H, name: 'לקוח מדף ' + RUN, ...base, status: 'hold', stage: 'approved_in_principle', approval: 'finished', submissions: [] })
    await write('clients/' + R, { id: R, name: 'לקוח נדלן ' + RUN, ...base, division: 'realestate', status: 'won', stage: 'completed', submissions: [] })
    await write('clients/' + O, { id: O, name: 'לקוח פתוח ' + RUN, ...base, status: 'open', stage: 'execution', approval: 'approved', submissions: [{ bank: 'גוף בדיקה ב', status: 'approved' }] })
  }, [...ids, RUN])
  await page.waitForFunction((ids) => ids.every((i) => S.clients.has(i)), ids)
  const L = await listed(page)
  assert(L.includes(A) && L.includes(B), 'הסתיים בלי "בוצע" — ברשימה (עם הגוף שאישר, ובלי הגשות בכלל)')
  assert(![X, Cn, Rj, H, R, O].some((i) => L.includes(i)), 'לא ברשימה: כבר "בוצע" · בוטל · נסגר — לא אושר · מדף · נדל״ן · תיק פתוח')
  const before = await page.evaluate((A) => { const c = S.clients.get(A), m = clientMoney(c); return JSON.stringify({ st: c.status, sg: c.stage, ap: c.approval, fee: c.fee, m: [m.fee, m.collected, m.open] }) }, A)
  await page.evaluate(() => go('decisions')); await page.waitForSelector('#decisions', { timeout: 20000 })
  await page.evaluate(() => { for (const x of decisionItems()) if (x.key.startsWith('exec-where')) S.f['decLim' + x.key] = 999; render() })
  await page.waitForSelector(`#decisions [data-execrow="${A}"]`, { timeout: 15000 })
  await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate((A) => document.querySelector('[data-execrow="' + A + '"]').scrollIntoView({ block: 'center' }), A); await page.waitForTimeout(300)
  await page.screenshot({ path: '/tmp/claude-0/s/533343951882/scratchpad/xw-390.png' }); await page.setViewportSize({ width: 1280, height: 900 })
  const t = (await page.textContent('#decisions')).replace(/\s+/g, ' ')
  assert(/הסתיימו — לא ידוע איפה בוצע \(\d+\)/.test(t) && t.includes('אושר ב: גוף בדיקה ב') && t.includes('אין הגשות בתיק'), 'בהחלטות שלי: "הסתיימו — לא ידוע איפה בוצע (N)" · "אושר ב: …" · "אין הגשות בתיק"')
  await page.click(`#decisions [data-execwhere="${A}"]`)
  await page.waitForSelector('#dform #d_sub')
  const pre = await page.$eval('#d_sub', (s) => s.options[s.selectedIndex].text)
  assert(pre.startsWith('גוף בדיקה ב'), 'החלון: הגוף שאישר מסומן מראש (' + pre + ')')
  await page.fill('#d_amount', '480000'); await page.fill('#d_date', '2026-11-15'); await page.click('#dsave')
  await page.waitForFunction((A) => (S.clients.get(A).submissions || []).some((s) => s.status === 'executed'), A)
  await page.waitForFunction((A) => (S.clients.get(A).log || []).some((x) => /ההחלטות שלי/.test(x.text)), A, { timeout: 15000 }).catch(() => {})
  const after = await page.evaluate((A) => { const c = S.clients.get(A), m = clientMoney(c); return { j: JSON.stringify({ st: c.status, sg: c.stage, ap: c.approval, fee: c.fee, m: [m.fee, m.collected, m.open] }), subs: c.submissions, log: (c.log || []).map((x) => x.text) } }, A)
  assert(after.subs.length === 2 && after.subs[1].status === 'executed' && after.subs[1].amount === 480000 && after.subs[1].transferredAt === '2026-11-15' && after.subs[0].status === 'declined', 'שמור → "גוף בדיקה ב" במצב בוצע (סכום ותאריך), ההגשה השנייה בלי שינוי')
  assert(after.j === before, 'סטטוס, שלב, אישור, שכ״ט, נגבה ופתוח — זהים לפני ואחרי')
  assert(after.log.some((x) => /גוף בדיקה ב: בוצע — הכסף הועבר .*ההחלטות שלי/.test(x)), 'נרשם ביומן הלקוח')
  assert(!(await listed(page)).includes(A), 'יוצא מהרשימה')
  await page.waitForSelector(`#decisions [data-execwhere="${B}"]`)
  await page.click(`#decisions [data-execwhere="${B}"]`); await page.waitForSelector('#dform #d_sub')
  await page.click('#dsave'); await page.waitForFunction(() => /לבחור גוף/.test(document.getElementById('derr')?.textContent || ''))
  assert(true, 'בלי גוף → "לבחור גוף או לכתוב שם", לא נשמר')
  await page.fill('#dform [name=bank]', 'קרן בדיקה חדשה'); await page.click('#dsave')
  await page.waitForFunction((B) => (S.clients.get(B).submissions || []).some((s) => s.bank === 'קרן בדיקה חדשה' && s.status === 'executed'), B)
  assert(await page.evaluate((B) => { const c = S.clients.get(B); return c.status === 'won' && c.stage === 'completed' && c.submissions.length === 1 }, B), 'גוף אחר בשם → הגשה חדשה "בוצע", הסטטוס והשלב בלי שינוי')
  for (const vp of [{ width: 390, height: 844 }, { width: 768, height: 1000 }, { width: 1280, height: 900 }]) {
    await page.setViewportSize(vp); await page.evaluate(() => render()); await page.waitForTimeout(300)
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert(ov <= 1, vp.width + 'px — בלי גלילה לרוחב')
  }
  const hadas = await open('hadas', 'admin', 'הדס')
  await hadas.evaluate(() => go('decisions')); await hadas.waitForTimeout(1500)
  assert(!(await hadas.$('[data-execwhere]')), 'עובדת אחרת לא רואה את הרשימה')
  assert(!page.errs.length && !hadas.errs.length, 'בלי שגיאות בדף')
  console.log('הכל עבר')
} finally {
  if (page) await page.evaluate(async (ids) => { for (const i of ids) await write('clients/' + i, { deletedAt: stamp(), deletedBy: 'e2e' }, 'update') }, ids).catch(() => {})
  await b.close()
}
