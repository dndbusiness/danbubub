/**
 * 📋 "העתק כתובת CDR" + "העתק כתובת חלון קופץ" (31/12) (דן 26/12: המפתח מסומן Sensitive ב-Vercel ואי אפשר לקרוא אותו שם).
 * השרת עם קוד בדיקה ומפתח בדיקה (לא האמיתיים):
 *   CRM_GUARD_HASH=scrypt:e2e0e2e0e2e0e2e0e2e0e2e0e2e0e2e0:a003607e6ef510cad55d69fc2ae5aa6b3f8f0ad6ad20b5abf9ccc7f673172f6c (הקוד 13572468) VOICENTER_WEBHOOK_SECRET=e2e-vc-key-0123456789
 * בשרת: בלי כניסה / עובד = 403 · דן בלי קוד = נדרש קוד · קוד שגוי = נדחה · קוד נכון = הכתובת המלאה
 * בדף: הגדרות ← מרכזייה ← 📋 → חלון קוד → ביטול = לא הועתק · קוד נכון → בלוח הכתובת עם המפתח, והמפתח לא על המסך · 390px
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000', CODE = process.env.GUARD_TEST_CODE ?? '13572468', KEY = process.env.VC_TEST_KEY ?? 'e2e-vc-key-0123456789'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const ok = (c, m) => { if (!c) { console.error('✗ ' + m); process.exitCode = 1 } else console.log('✓ ' + m) }
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const post = (c, code, q = '') => fetch(BASE + '/api/voicenter/cdr-url' + q, { method: 'POST', headers: { ...(c ? { cookie: 'harel_crm_user=' + c } : {}), ...(code ? { 'x-crm-approve-code': code } : {}) } }).then(async (r) => ({ st: r.status, j: await r.json().catch(() => ({})) }))

const a0 = await post(null, CODE); ok(a0.st === 401 || a0.st === 403, 'בלי כניסה — נדחה (' + a0.st + ')')
const a1 = await post(cookie('hadas', 'admin', 'הדס'), CODE); ok(a1.st === 403 && !a1.j.url, 'עובדת (לא דן) — 403, בלי כתובת')
const dan = cookie('dan', 'owner', 'דן')
const a2 = await post(dan, null); ok(a2.st === 403 && a2.j.code === 'approval_required' && !a2.j.url, 'דן בלי קוד — "נדרש קוד אישור"')
const a3 = await post(dan, '11112222'); ok(a3.st === 403 && a3.j.code === 'approval_denied' && !a3.j.url, 'קוד שגוי — נדחה, בלי כתובת')
const a4 = await post(dan, CODE); ok(a4.st === 200 && a4.j.url && a4.j.url.endsWith('/api/voicenter/cdr?key=' + KEY), 'קוד נכון — הכתובת המלאה עם המפתח')
const a5 = await post(dan, CODE, '?kind=popup'); ok(a5.st === 200 && a5.j.url && a5.j.url.endsWith('/api/voicenter/popup?key=' + KEY), 'חלון קופץ (31/12): קוד נכון — כתובת ה-popup עם המפתח')
const a6 = await post(cookie('hadas', 'admin', 'הדס'), CODE, '?kind=popup'); ok(a6.st === 403 && !a6.j.url, 'חלון קופץ — עובדת = 403')

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem', permissions: ['clipboard-read', 'clipboard-write'] })
await ctx.addCookies([{ name: 'harel_crm_user', value: dan, url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 })
  await page.evaluate(() => navigator.clipboard.writeText('לפני'))
  await page.evaluate(() => go('settings')); await page.waitForSelector('#vcStatusCard [data-act="vcCopyCdr"]', { timeout: 20000 })
  await page.click('#vcStatusCard [data-act="vcCopyCdr"]'); await page.waitForSelector('#approveGate')
  ok(/נדרש קוד אישור/.test(await page.textContent('#approveGate')) && /מרכזייה/.test(await page.textContent('#approveGate')), 'לחיצה → חלון קוד האישור ("מרכזייה")')
  await page.click('#approveNo'); await page.waitForSelector('#approveGate', { state: 'detached' }); await page.waitForTimeout(300)
  ok(await page.evaluate(() => navigator.clipboard.readText()) === 'לפני', 'ביטול — לא הועתק')
  await page.click('#vcStatusCard [data-act="vcCopyCdr"]'); await page.waitForSelector('#approveCode')
  await page.fill('#approveCode', CODE); await page.click('#approveOk')
  let clip = ''
  for (let i = 0; i < 40 && !clip.includes(KEY); i++) { await page.waitForTimeout(250); clip = await page.evaluate(() => navigator.clipboard.readText()) }
  ok(clip.endsWith('/api/voicenter/cdr?key=' + KEY), 'קוד נכון → בלוח הכתובת המלאה עם המפתח')
  ok(!(await page.content()).includes(KEY), 'המפתח לא מוצג על המסך / לא בדף')
  await page.evaluate(() => navigator.clipboard.writeText('לפני'))
  await page.click('#vcStatusCard [data-act="vcCopyPopup"]'); await page.waitForSelector('#approveCode')
  await page.fill('#approveCode', CODE); await page.click('#approveOk'); clip = ''
  for (let i = 0; i < 40 && !clip.includes(KEY); i++) { await page.waitForTimeout(250); clip = await page.evaluate(() => navigator.clipboard.readText()) }
  ok(clip.endsWith('/api/voicenter/popup?key=' + KEY), '📋 העתק כתובת חלון קופץ → בלוח כתובת ה-popup עם המפתח')
  ok(!(await page.content()).includes(KEY), 'גם אחרי החלון הקופץ — המפתח לא בדף')
  await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(300)
  ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, '390px בלי גלילה לרוחב')
  ok(!errs.length, 'בלי שגיאות ' + errs.join(' | '))
} finally { await b.close() }
console.log(process.exitCode ? '\nנכשל' : '\n✓ הכל עבר')
