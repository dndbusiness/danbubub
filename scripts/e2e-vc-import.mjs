/**
 * דן 24/12: "אלה של המרכזייה — אולי אפשר לטפל בזה" — 📥 ייבוא שיחות מקובץ של וויאסנטר (Calls.csv מהפורטל).
 *   הגדרות ← מרכזייה (וויאסנטר) ← 📥 בחר קובץ → כל שיחה בכרטיס הליד לפי הטלפון (המספר שחויג — משם קובץ ההקלטה),
 *   הנציג לפי השם בסוגריים · לא נענתה בלי הקלטה = "בלי מספר" · ריצה שנייה = 0 חדשות · מנהל אחר = 403 · 390px.
 *   נתונים סינתטיים בלבד.  BASE_URL=http://localhost:3000 node scripts/e2e-vc-import.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), LID = 'e2evci-' + RUN
const tail = String(Date.now()).slice(-7), PHONE = '058' + tail, INTL = '97258' + tail
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const dir = mkdtempSync(join(tmpdir(), 'vci-')), csv = join(dir, 'Calls.csv')
const ivr = '20261224121419' + RUN.padEnd(12, '0').slice(0, 12)
writeFileSync(csv, '\uFEFF' + ['מועד השיחה,לתשלום ₪,סוג,קו,מזהה מתקשר,יעד,קידומת,הקלטה,משך שיחה,',
  `24/12/2026 12:14:20,0,Extension Outgoing,${RUN}1,0500000099 (נציג בדיקה),0500000099,IL,https://example-recs.invalid/Records/vc1/${ivr}-vc1-AbC-${INTL}.mp3.1.enc,00:02:41,`,
  `24/12/2026 12:08:02,0,Extension Outgoing,${RUN}2,0500000099 (נציג בדיקה),0500000099,IL,,00:00:00,`].join('\r\n') + '\r\n')

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const upload = async () => {
  await page.evaluate(() => { S.vcImport = null })
  await page.setInputFiles('input[data-vcimport]', csv)
  await page.waitForFunction(() => S.vcImport && !/^מייבא/.test(S.vcImport), null, { timeout: 30000 })
  return page.evaluate(() => S.vcImport)
}
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async ([id, ph]) => { await write('leads/' + id, { id, name: 'ליד Test מרכזייה', phone: ph, stage: 'followup', resp: 'dan', division: 'finance', createdAt: stamp(), updatedAt: stamp() }) }, [LID, PHONE])
  await page.waitForFunction((x) => S.leads.has(x), LID)
  await page.evaluate(() => go('settings')); await page.waitForSelector('#vcStatusCard input[data-vcimport]', { state: 'attached', timeout: 20000 })
  const r1 = await upload()
  assert(/2 שורות · 2 חדשות · 0 כבר היו/.test(r1), 'ייבוא ראשון: 2 שורות, 2 חדשות (' + r1 + ')')
  assert(/1 נרשמו בליד/.test(r1), 'השיחה שנענתה נרשמה בליד לפי המספר מההקלטה')
  assert(/1 בלי מספר/.test(r1), 'לא נענתה ובלי הקלטה — "בלי מספר" (לא נרשמת בליד של העובד)')
  assert(/נציג לא מזוהה: נציג בדיקה/.test(r1), 'נציג שאינו משתמש — מסומן "לא מזוהה"')
  await page.waitForFunction((x) => { const l = S.leads.get(x); return l && Array.isArray(l.calls) && l.calls.length === 1 }, LID, { timeout: 20000 })
  const call = await page.evaluate((x) => S.leads.get(x).calls[0], LID)
  assert(call && /2026-12-24T10:14/.test(call.at || ''), 'השעה — 12:14 שעון ישראל (' + (call && call.at) + ')')
  const r2 = await upload()
  assert(/2 שורות · 0 חדשות · 2 כבר היו/.test(r2), 'אותו קובץ שוב — 0 חדשות (' + r2 + ')')
  assert(await page.evaluate((x) => S.leads.get(x).calls.length, LID) === 1, 'בכרטיס עדיין שיחה אחת')
  const bad = await page.evaluate(async () => { const r = await fetch('/api/voicenter/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'משתמש,מחלקה\nא,ב' }) }); return [r.status, (await r.json()).message] })
  assert(bad[0] === 422 && /לא קובץ השיחות/.test(bad[1]), 'קובץ אחר (דוח נציגים) — הסבר, לא ייבוא')
  const ctxA = await b.newContext(); await ctxA.addCookies([{ name: 'harel_crm_user', value: cookie('e2e-admin-' + RUN, 'admin', 'מנהל'), url: BASE }])
  const pA = await ctxA.newPage(); await pA.goto(BASE + '/crm/login').catch(() => {})
  const stA = await pA.evaluate(async () => (await fetch('/api/voicenter/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"text":"x"}' })).status)
  assert(stA === 403, 'מנהל שאינו דן = 403'); await ctxA.close()
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
} finally {
  await page.evaluate(async (id) => { await write('leads/' + id, { deletedAt: stamp(), deletedReason: 'בדיקה אוטומטית' }, 'update') }, LID).catch(() => {})
  await b.close()
}
