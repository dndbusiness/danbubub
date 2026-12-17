/**
 * 🔐 קוד אישור + סנכרון מלא (דן 17/12: "מחיקת לקוח / ליד / כספים או שינוי מעבר להוספה — יידרש אישור וסיסמה ·
 *   המערכת לעולם לא תשכח לקוח / ליד / כסף · סנכרון מלא שכלום לא מתפספס"):
 *   הוספה — בלי קוד · שלב / סטטוס — בלי קוד · החלפת טלפון → חלון קוד → ביטול = לא השתנה · מחיקת לקוח → קוד שגוי = שוב → קוד נכון = נמחק (soft) ·
 *   אישור תקף 3 דק׳ לפעולה הבאה · שינוי סכום בתנועה → קוד · בלי קוד (גם עם כותרת "keeper") = 409 ·
 *   מסמך שהסנכרון פספס (seq ישן) → בדיקת הספירה → נטען לבד · 390px. נתונים סינתטיים.
 *   השרת עם קוד בדיקה (לא הקוד האמיתי): CRM_GUARD_HASH=scrypt:e2e0e2e0e2e0e2e0e2e0e2e0e2e0e2e0:a003607e6ef510cad55d69fc2ae5aa6b3f8f0ad6ad20b5abf9ccc7f673172f6c (הקוד 13572468)
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-guard.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import postgres from 'postgres'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000', CODE = process.env.GUARD_TEST_CODE ?? '13572468'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const sql = postgres(process.env.DATABASE_URL || env.DATABASE_URL, { max: 1, onnotice: () => {} })
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), C = 'e2egd-c-' + RUN, T = 'e2egd-t-' + RUN, M = 'e2egd-miss-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const srv = async (id) => (await sql`select data, deleted_at from crm_docs where id = ${id}`)[0]
/* כתיבה מהדף שלא מחכה לסיום (החלון נפתח באמצע) — התוצאה נשמרת ב-window.__w */
const startWrite = (path, data, how = 'update') => page.evaluate(([path, data, how]) => { window.__w = 'pending'; write(path, data, how).then(() => { window.__w = 'ok' }, (e) => { window.__w = (e && e.code) || 'err' }) }, [path, data, how])
const result = () => page.waitForFunction(() => window.__w !== 'pending', null, { timeout: 15000 }).then(() => page.evaluate(() => window.__w))
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await startWrite('clients/' + C, { id: C, name: 'לקוח שומר ' + RUN, phone: '0501112233', division: 'finance', status: 'open', stage: 'signed', log: [], createdAt: '2026-12-17T08:00:00Z' }, 'set')
  assert(await result() === 'ok' && !(await page.$('#approveGate')), 'לקוח חדש — נשמר בלי קוד (הוספה)')
  await startWrite('clients/' + C, { stage: 'submitted', status: 'open', resp: 'hadas', log: [{ at: 'x', text: 'הערה' }] })
  assert(await result() === 'ok' && (await srv('clients/' + C)).data.stage === 'submitted', 'שלב / אחראי / עוד שורה ביומן — בלי קוד')
  await startWrite('clients/' + C, { phone: '0529998877' })
  await page.waitForSelector('#approveGate', { timeout: 10000 })
  const gateTxt = (await page.textContent('#approveGate')).replace(/\s+/g, ' ')
  assert(/נדרש קוד אישור/.test(gateTxt) && /שינוי טלפון/.test(gateTxt) && /לקוח שומר/.test(gateTxt), 'החלפת טלפון → "נדרש קוד אישור" · מה משתנה ("שינוי טלפון") ואצל מי')
  await page.click('#approveNo')
  assert(await result() === 'approval_declined' && (await srv('clients/' + C)).data.phone === '0501112233', 'ביטול — הטלפון לא השתנה בשרת')
  await startWrite('clients/' + C, { deletedAt: '2026-12-17T09:00:00Z' })
  await page.waitForSelector('#approveGate'); assert(/מחיקת לקוח/.test(await page.textContent('#approveGate')), 'מחיקת לקוח → חלון קוד')
  await page.fill('#approveCode', '00000000'); await page.click('#approveOk')
  await page.waitForFunction(() => /קוד שגוי/.test((document.getElementById('approveGate') || {}).textContent || ''), null, { timeout: 10000 })
  assert(!(await srv('clients/' + C)).data.deletedAt, 'קוד שגוי — "קוד שגוי", הלקוח לא נמחק')
  await page.fill('#approveCode', CODE); await page.click('#approveOk')
  assert(await result() === 'ok' && (await srv('clients/' + C)).data.deletedAt, 'קוד נכון — נמחק (סימון מחיקה, הגרסה נשמרת ביומן)')
  const via = (await sql`select written_via from crm_docs where id = ${'clients/' + C}`)[0].written_via
  assert(via === 'page+approved', 'ביומן: "page+approved" — מי אישר נשמר')
  await startWrite('transactions/' + T, { id: T, nature: 'income', division: 'finance', date: '2026-12-01', net: 1000, gross: 1180, description: 'שומר ' + RUN }, 'set')
  assert(await result() === 'ok', 'תנועה חדשה — בלי קוד')
  await startWrite('transactions/' + T, { net: 1100, gross: 1298 })
  assert(await result() === 'ok' && !(await page.$('#approveGate')) && Number((await srv('transactions/' + T)).data.net) === 1100, 'שינוי סכום מיד אחרי האישור — האישור תקף 3 דק׳, בלי חלון')
  const gate = (await ctx.cookies()).filter((k) => k.name !== 'harel_crm_user').map((k) => k.name + '=' + k.value).join('; ')
  const r = await fetch(BASE + '/api/crm/write', { method: 'POST', headers: { 'content-type': 'application/json', cookie: (gate ? gate + '; ' : '') + 'harel_crm_user=' + cookie('hadas', 'admin', 'הדס'), 'x-crm-keeper': '1' }, body: JSON.stringify({ path: 'transactions/' + T, op: 'update', data: { net: 1 } }) })
  const j = await r.json()
  assert(r.status === 409 && j.code === 'approval_required' && j.reasons.includes('שינוי סכום') && Number((await srv('transactions/' + T)).data.net) === 1100, 'בלי קוד (גם עם כותרת "keeper") — 409 "שינוי סכום", הסכום לא השתנה')
  await sql`insert into crm_docs (coll, doc_id, data, seq, updated_at) values ('transactions', ${M}, ${sql.json({ id: M, nature: 'expense', division: 'finance', date: '2026-12-02', net: -10, description: 'פוספס ' + RUN })}, 1, now() - interval '1 hour')`
  await page.waitForTimeout(4000)
  assert(!(await page.evaluate((m) => S.transactions.has(m), M)), 'מסמך שהמשיכה הרגילה פספסה — עדיין לא בדף')
  await page.evaluate(() => window.__crmCheckSync())
  await page.waitForFunction((m) => S.transactions.has(m), M, { timeout: 30000 })
  assert(true, 'בדיקת הספירה מול השרת → טעינה מלאה → המסמך שפוספס בדף')
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await sql`update crm_docs set deleted_at = now() where id = any(${['clients/' + C, 'transactions/' + T, 'transactions/' + M]})`.catch(() => {})
  await b.close(); await sql.end()
}
