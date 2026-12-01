/**
 * כניסה בקוד ב-SMS (דן 1/12: "שישים שם משתמש וישלח לו SMS"). SLNG מדומה על 127.0.0.1:4599.
 * השרת בלי וואטסאפ (כמו מערכת השקעות), עם: SLNG_API_USER=e2e SLNG_API_PASSWORD=e2e SLNG_FROM=0500000000 SLNG_API_URL=http://127.0.0.1:4599/api GREEN_API_ID_INSTANCE= GREEN_API_TOKEN=
 * משתמש עם נייד → "שלחו לי קוד" → SMS עם הקוד (נוסח חופשי, לא קישור חתימה) → קוד שגוי נדחה → הקוד הנכון מכניס (עוגייה) → בלי נייד = הסבר.
 * משתמש סינתטי; מוסר בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import http from 'node:http'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const sms = []
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { sms.push(JSON.parse(b || '{}')); res.end(JSON.stringify({ Status: true, Description: 'ok', GeneralGUID: 'g' + sms.length })) }) })
await new Promise((ok) => mock.listen(4599, '127.0.0.1', ok))
const RUN = Date.now().toString(36), U = 'e2esms' + RUN, U2 = 'e2enophone' + RUN, PHONE = '0541239876'
const code = (action, username, c) => fetch(BASE + '/api/crm/login/code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, username, code: c }) }).then(async (r) => ({ st: r.status, j: await r.json(), ck: r.headers.get('set-cookie') || '' }))

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext()
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async ([U, U2, PHONE]) => { await write('settings/main', { users: [...(S.settings.users || []), { username: U, label: 'אביב בדיקה', role: 'admin_re', divisions: ['realestate'], phone: PHONE }, { username: U2, label: 'בלי נייד', role: 'admin_re', divisions: ['realestate'] }] }, 'update') }, [U, U2, PHONE])
  await page.waitForFunction((u) => (S.settings.users || []).some((x) => x.username === u), U)

  step('שם משתמש → "שלחו לי קוד" → SMS')
  const s1 = await code('send', U.toUpperCase())
  assert(s1.st === 200 && s1.j.to.some((t) => /^SMS /.test(t)), 'נשלח: ' + JSON.stringify(s1.j))
  const m = sms.at(-1), got = (m.MsgBody || '').match(/(\d{6})/)
  assert(m.Mobiles[0].Mobile === PHONE && /^קוד הכניסה ל.+: \d{6}\nבתוקף 10 דקות/.test(m.MsgBody) && /קוד כניסה/.test(m.MsgName) && !/http/.test(m.MsgBody), 'SMS: ' + m.MsgBody.replace(/\n/g, ' / '))
  const again = await code('send', U)
  assert(again.st === 412 && /פחות מדקה/.test(again.j.message), 'שוב תוך דקה — לא נשלח')

  step('קוד שגוי → נדחה · קוד נכון → נכנס')
  const bad = await code('verify', U, got[1] === '000000' ? '111111' : '000000')
  assert(bad.st === 401 && /שגוי/.test(bad.j.message), 'קוד שגוי נדחה')
  const ok = await code('verify', U, got[1])
  assert(ok.st === 200 && ok.j.role === 'admin_re' && /harel_crm_user=/.test(ok.ck), 'נכנס עם הקוד (עוגייה של 14 יום)')
  const twice = await code('verify', U, got[1])
  assert(twice.st === 401, 'אותו קוד פעם שנייה — לא')

  step('משתמש בלי נייד → הסבר')
  const np = await code('send', U2)
  assert(np.st === 412 && /אין נייד/.test(np.j.message), np.j.message)
  assert(!errs.length, 'אין שגיאות בדף')
  console.log('\nכניסה בקוד ב-SMS — הכל עבר ✓')
} finally {
  await page.evaluate(async ([U, U2]) => write('settings/main', { users: (S.settings.users || []).filter((x) => x.username !== U && x.username !== U2) }, 'update'), [U, U2]).catch((e) => console.error('ניקוי:', e.message))
  await b.close(); mock.close()
}
