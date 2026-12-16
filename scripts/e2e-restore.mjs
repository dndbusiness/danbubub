/**
 * דן 17/12: "נראה לי שנמחק מידע — חוסר בכספים ובנתוני הלקוחות. איך משחזרים ומבינים איפה הפערים".
 * הגדרות ← 🛟 שחזור נתונים: לקוח שהתקצרו לו ההגשות וירד השכ״ט, ואחר כך נמחק → מופיע ברשימה עם מה שאבד → ↺ שחזר → חוזר עם הכל.
 *   נתונים סינתטיים.  BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-restore.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import { execSync } from 'node:child_process'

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

  /* 🛟 מה שהמערכת הורידה לבד (דן 17/12): עותק ישן דרס בעבר את היומן והוריד שדה — נכתב ישר למסד, כמו הקוד הישן (מקומי בלבד) */
  let sim = true
  try { execSync(`./scripts/dev-db.sh psql -c "insert into crm_docs (coll, doc_id, data) values ('clients','${CID}-s','{\\"name\\":\\"דריסה ${RUN}\\",\\"docReview\\":{\\"at\\":\\"x\\"},\\"log\\":[{\\"at\\":\\"2026-12-02\\",\\"by\\":\\"u\\",\\"text\\":\\"ב\\"},{\\"at\\":\\"2026-12-01\\",\\"by\\":\\"u\\",\\"text\\":\\"א\\"}]}'); update crm_docs set data = '{\\"name\\":\\"דריסה ${RUN}\\",\\"log\\":[{\\"at\\":\\"2026-12-03\\",\\"by\\":\\"u\\",\\"text\\":\\"ג\\"}]}' where id = 'clients/${CID}-s'"`, { stdio: 'ignore' }) } catch { sim = false }
  if (sim) {
    await page.waitForFunction((x) => S.clients.has(x), CID + '-s', { timeout: 15000 })
    await page.click('#auditCard [data-act="dataScan"]'); await page.waitForFunction(() => S.runs.get('dataRepair') && !S.runs.get('dataRepair').applied, null, { timeout: 60000 })
    await page.waitForFunction((n) => document.querySelector('#auditCard').textContent.includes(n), 'דריסה ' + RUN)
    assert(await page.evaluate((x) => (S.clients.get(x).log || []).length === 1, CID + '-s'), 'סריקה: נמצא — ולא שינתה כלום')
    await page.click('#auditCard [data-act="dataRepair"]')
    await page.waitForFunction((x) => { const c = S.clients.get(x); return c && c.docReview && (c.log || []).length >= 3 }, CID + '-s', { timeout: 60000 })
    const s2 = await page.evaluate((x) => S.clients.get(x), CID + '-s')
    assert(s2.log.some((e) => e.text === 'א') && s2.log.some((e) => e.text === 'ב') && s2.log.some((e) => e.text === 'ג') && s2.log.some((e) => /שוחזר מה שהמערכת הורידה לבד/.test(e.text)), '🛟 שחזר הכל: היומן חזר (א, ב, ג) + שדה שנעלם (סקירת מסמכים) + רשומה ביומן')
    /* מכאן — כתיבה מעותק ישן לא מוחקת: */
    await page.evaluate(async (x) => { const c = S.clients.get(x); await write('clients/' + x, { name: c.name, log: [{ at: stamp(), by: 'u', text: 'ד' }] }) }, CID + '-s')
    await page.waitForFunction((x) => (S.clients.get(x).log || []).some((e) => e.text === 'ד'), CID + '-s')
    const s3 = await page.evaluate((x) => S.clients.get(x), CID + '-s')
    assert(s3.docReview && s3.log.some((e) => e.text === 'א') && s3.log.length >= 5, 'מעכשיו: כתיבה מלאה מעותק ישן לא מוחקת יומן ולא שדות של השרת')
  } else console.log('· דילוג על סימולציית הדריסה (אין גישה למסד המקומי)')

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
  await page.evaluate(async (id) => { for (const x of [id, id + '-s']) await write('clients/' + x, { deletedAt: stamp() }, 'update').catch(() => {}) }, CID).catch(() => {})
  await b.close()
}
