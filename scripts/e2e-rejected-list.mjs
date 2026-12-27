/**
 * 🔁 נדחו — להציע הלוואה אחרת (דן 26/12, סעיף 4: "גם רכב"). נתונים סינתטיים.
 * לקוח private / car עם approval = rejected · ליד פרטית / רכב ב"נבדק — לא זכאי" (stage ineligible + sub fin_checked_inelig) · שורה אחת לאדם + ממה נדחה (מהירה / רכב)
 * רכב: שווה / חייב (car.lien) · נכס · סכום · לא נכנסים: אושר, משכנתא שנדחתה, "לא זכאי" רגיל, נכסים
 * רשימה מחושבת: הצפייה לא משנה אף רשומה (origin / משווק / אחראי / סטטוס) · דן והדס רואים, אחר לא · 390px
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const ok = (c, m) => { if (!c) { console.error('✗ ' + m); process.exitCode = 1 } else console.log('✓ ' + m) }
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const RUN = Date.now().toString(36), T = String(Date.now()).slice(-6)
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const open = async (k, r, l) => { const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' }); await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(k, r, l), url: BASE }])
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
  await page.addInitScript(([k, l]) => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: k, label: l })) }, [k, l])
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 }); return { page, errs } }
const ids = []
let dan
try {
  dan = await open('dan', 'owner', 'דן')
  const made = await dan.page.evaluate(async ([RUN, T]) => {
    const out = [], P = (i) => '0528' + T.slice(0, 4) + String(i).padStart(2, '0')
    const C = async (k, name, i, extra) => { const id = 'e2erj-c' + k + '-' + RUN; out.push('clients/' + id); await write('clients/' + id, { id, name, phone: P(i), division: 'finance', status: 'open', stage: 'submitted', resp: 'hadas', log: [], createdAt: stamp(), ...extra }, 'set') }
    const Ld = async (k, name, i, extra) => { const id = 'e2erj-l' + k + '-' + RUN; out.push('leads/' + id); await write('leads/' + id, { id, name, phone: P(i), division: 'finance', source: 'api', marketer: 'אפטר יו', resp: 'nissim', createdAt: stamp(), ...extra }, 'set') }
    await C('priv', 'בדיקה פרטית נדחה', 1, { proc: { type: 'private', step: 'decision' }, approval: 'rejected' })
    await C('car', 'בדיקה רכב נדחה', 2, { proc: { type: 'car', step: 'decision' }, approval: 'rejected' })
    await C('ok', 'בדיקה פרטית אושר', 3, { proc: { type: 'private' }, approval: 'approved' })
    await C('mort', 'בדיקה משכנתא נדחה', 4, { product: 'new_mortgage', approval: 'rejected' })
    await Ld('same', 'בדיקה פרטית נדחה', 1, { stage: 'ineligible', sub: 'fin_checked_inelig', ctype: 'פרטית' })
    await Ld('carcamp', 'בדיקה ליד רכב', 5, { stage: 'ineligible', sub: 'fin_checked_inelig', campaign: 'קמפיין רכב בדיקה' })
    await Ld('plain', 'בדיקה לא זכאי רגיל', 6, { stage: 'ineligible', ctype: 'פרטית' })
    await Ld('prop', 'בדיקה נכסים', 7, { stage: 'ineligible', sub: 'fin_checked_inelig', ctype: 'נכסים' })
    const lid = 'e2erj-lcarcamp-' + RUN; out.push('intakes/' + lid)
    await write('intakes/' + lid, { id: lid, clientId: lid, car: { has: 'yes', valueClient: 70000, lien: 40000, lienWho: 'חברת מימון בדיקה' }, property: { type: '', address: '' }, request: { amount: 60000 }, borrowers: [{}, {}] }, 'set')
    await new Promise((r) => setTimeout(r, 1500)); return out
  }, [RUN, T])
  ids.push(...made)
  const before = await dan.page.evaluate((ids) => JSON.stringify(ids.map((p) => { const [c, id] = p.split('/'); return S[c].get(id) })), ids)
  await dan.page.evaluate(() => { S.f.leadView = 'rej'; go('leads') }); await dan.page.waitForSelector('#rejList', { timeout: 15000 })
  ok(/🔁 נדחו/.test(await dan.page.textContent('.lseg')), 'דן: בלידים — לשונית "🔁 נדחו"')
  const rows = await dan.page.$$eval('#rejList tbody tr', (trs) => trs.map((tr) => tr.textContent.replace(/\s+/g, ' ')).filter((t) => /בדיקה/.test(t)))
  const mine = rows.filter((t) => new RegExp('בדיקה (פרטית נדחה|רכב נדחה|ליד רכב|פרטית אושר|משכנתא נדחה|לא זכאי רגיל|נכסים)').test(t))
  ok(mine.length === 3, 'שורה אחת לאדם: פרטית (לקוח + ליד באותו טלפון = אחת) · רכב (לקוח) · רכב (ליד לפי הקמפיין) — ' + mine.length)
  const r = (re) => mine.find((t) => re.test(t)) || ''
  ok(/💳 מהירה/.test(r(/פרטית נדחה/)) && /🚗 רכב/.test(r(/רכב נדחה/)) && /🚗 רכב/.test(r(/ליד רכב/)), 'בכל שורה ממה נדחה: 💳 מהירה / 🚗 רכב')
  ok(/שווה 70,000/.test(r(/ליד רכב/)) && /חייב 40,000/.test(r(/ליד רכב/)) && /חברת מימון בדיקה/.test(r(/ליד רכב/)) && /60,000/.test(r(/ליד רכב/)), 'רכב: שווה 70,000 · חייב 40,000 (car.lien) · למי · סכום מבוקש 60,000')
  ok(!rows.some((t) => /פרטית אושר|משכנתא נדחה|לא זכאי רגיל|בדיקה נכסים/.test(t)), 'לא נכנסים: אושר · משכנתא שנדחתה · "לא זכאי" רגיל · נכסים')
  await dan.page.click('#rejList button[data-leadopen]'); await dan.page.waitForTimeout(500)
  ok(await dan.page.evaluate(() => S.view.tab === 'lead'), '"הליד" פותח את כרטיס הליד')
  const after = await dan.page.evaluate((ids) => JSON.stringify(ids.map((p) => { const [c, id] = p.split('/'); return S[c].get(id) })), ids)
  ok(before === after, 'הצפייה לא שינתה אף רשומה (סטטוס / שיוך / אחראי / origin / משווק)')
  ok(await dan.page.evaluate(() => { const k = S.myKey, o = S.isOwner; S.myKey = 'rami'; S.isOwner = false; const r = rejCanSee(); S.myKey = k; S.isOwner = o; return r === false }), 'מי שאינו דן / ניסים / הדס — לא רואה')
  const had = await open('hadas', 'admin', 'הדס')
  await had.page.evaluate(() => { S.f.leadView = 'rej'; go('leads') }); await had.page.waitForSelector('#rejList', { timeout: 15000 }).catch(() => {})
  ok(!!(await had.page.$('#rejList')), 'הדס רואה את הרשימה')
  await dan.page.evaluate(() => { S.f.leadView = 'rej'; go('leads') }); await dan.page.setViewportSize({ width: 390, height: 844 }); await dan.page.waitForTimeout(400)
  ok(await dan.page.evaluate(() => document.documentElement.scrollWidth <= 392), '390px — בלי גלילה לרוחב')
  ok(!dan.errs.length && !had.errs.length, 'בלי שגיאות ' + [...dan.errs, ...had.errs].join(' | '))
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  if (dan) await dan.page.evaluate(async (ids) => { for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {}) }, ids).catch(() => {})
  await b.close()
}
console.log(process.exitCode ? '\nנכשל' : '\n✓ הכל עבר')
