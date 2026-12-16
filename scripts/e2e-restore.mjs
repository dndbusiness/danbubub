/**
 * דן 17/12: "נראה לי שנמחק מידע — חוסר בכספים ובנתוני הלקוחות. איך משחזרים ומבינים איפה הפערים".
 * הגדרות ← 🛟 שחזור נתונים: לקוח שהתקצרו לו ההגשות וירד השכ״ט, ואחר כך נמחק → מופיע ברשימה עם מה שאבד → ↺ שחזר → חוזר עם הכל.
 *   נתונים סינתטיים.  BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-restore.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), CID = 'e2ers-' + RUN, NAME = 'שחזור בדיקה ' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  /* לקוח עם 3 הגשות ושכ״ט 18,000 → נשארה הגשה אחת והשכ״ט 9,000 → נמחק */
  await page.evaluate(async (R) => {
    await write('clients/' + R.id, { id: R.id, name: R.name, division: 'finance', product: 'nonbank_mortgage', status: 'open', stage: 'submitted', approval: 'pending', fee: 18000, phone: '0500000000', submissions: [{ bank: 'א' }, { bank: 'ב' }, { bank: 'ג' }], tags: [], log: [], createdAt: stamp(), updatedAt: stamp() })
    await write('clients/' + R.id, { fee: 9000, submissions: [{ bank: 'א' }], updatedAt: stamp() }, 'update')
    await write('clients/' + R.id, { deletedAt: stamp() }, 'update')
  }, { id: CID, name: NAME })
  await page.waitForFunction((x) => { const c = S.clients.get(x); return !c || c.deletedAt }, CID)

  const api = await page.evaluate(async () => (await fetch('/api/crm/audit?days=1', { cache: 'no-store' })).json())
  const mine = api.items.filter((x) => x.path === 'clients/' + CID)
  assert(mine.some((x) => x.losses.some((l) => l.kind === 'deleted')), 'השרת: המחיקה מופיעה')
  const shrink = mine.find((x) => x.losses.some((l) => l.key === 'submissions' && l.kind === 'shrunk'))
  assert(shrink && shrink.losses.some((l) => l.key === 'fee' && l.kind === 'money' && l.from === '18000' && l.to === '9000'), 'השרת: הגשות 3 ← 1 + שכ״ט 18,000 ← 9,000')
  assert(typeof api.mode === 'string' && Array.isArray(api.byDay), 'השרת: מצב המערכת + כתיבות לפי יום')

  await page.evaluate(() => go('settings')); await page.waitForSelector('#auditCard [data-act="auditLoad"]')
  await page.click('#auditCard [data-act="auditLoad"]'); await page.waitForSelector('#auditCard [data-auditkind]')
  await page.click('#auditCard [data-auditkind="clients"]')
  await page.waitForFunction((n) => document.querySelector('#auditCard').textContent.includes(n), NAME)
  const t = (await page.textContent('#auditCard')).replace(/\s+/g, ' ')
  assert(/הגשות התקצר: 3 פריטים ← 1 פריטים/.test(t) && /שכ״ט ירד: 18000 ← 9000/.test(t) && /נמחק/.test(t), 'במסך: "הגשות התקצר 3 ← 1" · "שכ״ט ירד 18000 ← 9000" · "נמחק"')
  assert(api.mode === 'live' ? /עובדים מהשרת/.test(t) : /מצב "שכפול"/.test(t), 'במסך: מצב המערכת (שכפול / עובדים מכאן)')

  /* ↺ שחזר — את השינוי שהקטין (הגרסה שלפניו = 3 הגשות, 18,000) */
  await page.click('#auditCard [data-auditrestore="' + shrink.auditId + '"]')
  await page.waitForFunction((x) => { const c = S.clients.get(x); return c && !c.deletedAt && (c.submissions || []).length === 3 }, CID, { timeout: 20000 })
  const c = await page.evaluate((x) => S.clients.get(x), CID)
  assert(c.fee === 18000 && c.submissions.length === 3 && c.phone === '0500000000' && !c.deletedAt, 'שוחזר: הלקוח חזר, 3 הגשות, שכ״ט 18,000')

  /* לא בעלים — אין גישה */
  const gate = (await ctx.cookies()).filter((k) => k.name !== 'harel_crm_user').map((k) => k.name + '=' + k.value).join('; ')
  const st = []
  for (const m of ['GET', 'POST']) { const r = await fetch(BASE + '/api/crm/audit', { method: m, redirect: 'manual', headers: { cookie: (gate ? gate + '; ' : '') + 'harel_crm_user=' + cookie('hadas', 'admin', 'הדס'), 'content-type': 'application/json' }, body: m === 'POST' ? '{"auditId":"1"}' : undefined }); st.push(r.status) }
  assert(st[0] === 403 && st[1] === 403, 'עובד אחר: אין גישה (403)')

  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  const wide = await page.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().left < -2).slice(0, 4).map((e) => e.tagName + '.' + e.className + ' ' + (e.textContent || '').slice(0, 40)))
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב' + (wide.length ? ' — ' + wide.join(' | ') : ''))
  assert(!errs.length, 'בלי שגיאות' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await page.evaluate(async (id) => { await write('clients/' + id, { deletedAt: stamp() }, 'update').catch(() => {}) }, CID).catch(() => {})
  await b.close()
}
