/**
 * 🔗 קישור הכנה (דן 17/12: "להוסיף לניסים לחשבון הפרטי … 1,529 ירד באשראי של נוב · צריך לקבל חשבוניות"):
 *   /crm#do=<base64url> → מגירה ממולאת (חיוב פרטי לניסים + 2 משימות) → "לא לשמור" על אחת → שמור → מקדמה לניסים + משימה אחת ·
 *   עובדת אחרת = לא נשמר כלום · קישור שבור = הודעה. נתונים סינתטיים.
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-do-link.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36)
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const payload = { a: [
  { t: 'adv', date: '2026-11-15', amount: 1529, desc: 'מחסן + גו טו בדיקה ' + RUN, via: 'אשראי נובמבר' },
  { t: 'task', title: 'לקבל חשבונית מגו טו בדיקה ' + RUN, due: '2026-12-20', resp: 'dan' },
  { t: 'task', title: 'לקבל חשבונית מהמחסן בדיקה ' + RUN, due: '2026-12-20', resp: 'dan' },
] }
const hash = '#do=' + Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const mk = async (who, role, label) => { const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Jerusalem' }); await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(who, role, label), url: BASE }])
  const page = await ctx.newPage(); await page.addInitScript(([who, label]) => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: who, label })) }, [who, label]); return { ctx, page } }
const { page } = await mk('dan', 'owner', 'דן'), errs = []; page.on('pageerror', (e) => errs.push(e.message))
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '') + hash); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.waitForSelector('#dform [name="amount_0"]', { timeout: 15000 })
  assert(await page.inputValue('#dform [name="amount_0"]') === '1529' && await page.inputValue('#dform [name="date_0"]') === '2026-11-15', 'הקישור פותח מגירה ממולאת: חיוב 1,529 · 15/11')
  assert(!(await page.evaluate((r) => live(S.transactions).some((t) => String(t.description || '').includes(r)), RUN)), 'לפני "שמור" — שום דבר לא נשמר')
  await page.check('#dform [name="skip_2"]'); await page.click('#dsave')
  await page.waitForFunction((r) => live(S.transactions).some((t) => String(t.description || '').includes(r)) && live(S.tasks).some((t) => String(t.title || '').includes('גו טו בדיקה ' + r)), RUN, { timeout: 15000 })
  const got = await page.evaluate((r) => { const t = live(S.transactions).find((x) => String(x.description || '').includes(r)); return { t: { nature: t.nature, net: t.net, cp: t.counterparty, via: t.paidVia, date: t.date }, tasks: live(S.tasks).filter((x) => String(x.title || '').includes(r)).map((x) => x.title), hash: location.hash } }, RUN)
  assert(got.t.nature === 'advance' && got.t.net === 1529 && got.t.cp === 'ניסים' && got.t.via === 'אשראי נובמבר' && got.t.date === '2026-11-15', 'נשמר: חיוב פרטי לניסים 1,529 (מקדמה) · אשראי נובמבר · 15/11')
  assert(got.tasks.length === 1 && /גו טו/.test(got.tasks[0]) && !/#do=/.test(got.hash), 'משימה אחת (גו טו) — זו שסומנה "לא לשמור" לא נשמרה · הקישור יורד מהכתובת')
  /* אותו קישור שוב — לא נפתח ולא נשמר פעמיים (דן 17/12: 1,529 נשמר פעמיים) */
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '') + hash); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 }); await page.waitForTimeout(1200)
  assert(!(await page.$('#dform [name="amount_0"]')) && (await page.evaluate((r) => live(S.transactions).filter((t) => String(t.description || '').includes(r)).length, RUN)) === 1, 'אותו קישור פעם שנייה — "כבר נשמר", לא נוצר חיוב כפול')
  const { page: p2, ctx: c2 } = await mk('hadas', 'admin', 'הדס')
  await p2.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '') + hash); await p2.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 }); await p2.waitForTimeout(1200)
  assert(!(await p2.$('#dform [name="amount_0"]')), 'עובדת אחרת — לא נפתח ולא נשמר'); await c2.close()
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '') + '#do=@@bad'); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 }); await page.waitForTimeout(800)
  assert(!(await page.$('#dform')), 'קישור שבור — לא נפתחת מגירה')
  assert(!errs.length, 'בלי שגיאות' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await page.evaluate(async (r) => { for (const t of live(S.transactions).filter((x) => String(x.description || '').includes(r))) await write('transactions/' + t.id, { deletedAt: stamp() }, 'update'); for (const t of live(S.tasks).filter((x) => String(x.title || '').includes(r))) await write('tasks/' + t.id, { deletedAt: stamp() }, 'update') }, RUN).catch(() => {})
  await b.close()
}
