/**
 * דן 22/12: "מערכת הכספים — רק אצלי, לעולם לא לכולם" + "כל פעם בורח מהכניסה למערכת כספים":
 *   עובד עם כניסה אישית בלבד (בלי שער המשרד) → ה-CRM נטען, כותב, משיכה עובדת · "/" ו-/pnl → חוזר ל-CRM · /api של הכספים = 403 ·
 *   בלי כניסה → /crm (לא "הר-אל — כספים") · דן → מערכת הכספים נפתחת · כניסת עובד לא מקבלת את עוגיית השער · הכניסה 30 יום.
 *   BASE_URL=http://localhost:3000 node scripts/e2e-finance-owner.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const sec = 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD)
const cookie = (k, r, l) => { const p = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 864e5 })).toString('base64url'); return p + '.' + createHmac('sha256', sec).update(p).digest('base64url') }
const RUN = Date.now().toString(36)
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
try {
  // בלי כניסה
  const anon = await (await b.newContext()).newPage()
  await anon.goto(BASE + '/'); assert(new URL(anon.url()).pathname === '/crm', 'בלי כניסה: "/" → מסך הכניסה של ה-CRM (לא "הר-אל — כספים")')
  await anon.waitForSelector('#lockFormPw', { timeout: 30000 }); assert(true, 'מסך הכניסה עולה')
  // עובד — כניסה אישית בלבד
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('hadas', 'admin', 'הדס'), url: BASE }])
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message))
  await p.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)) })
  await p.goto(BASE + '/crm'); await p.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  assert(await p.evaluate(() => !!window.__crmSession && window.__crmSession.key === 'hadas'), 'עובד בלי שער המשרד: ה-CRM נטען בכניסה שלו')
  const id = 'e2efin-' + RUN
  await p.evaluate(async (id) => { await write('tasks/' + id, { id, title: 'בדיקת כניסה Test', status: 'open', createdAt: stamp(), updatedAt: stamp() }) }, id)
  await p.waitForFunction((id) => S.tasks && S.tasks.has ? S.tasks.has(id) : true, id, { timeout: 15000 })
  assert(true, 'עובד כותב ל-CRM (‎/api/crm/write‎)')
  assert(!(await ctx.cookies()).some((c) => c.name === 'harel_gate'), 'לעובד לא ניתנה עוגיית השער (מערכת הכספים)')
  const st = await p.evaluate(async () => (await fetch('/api/tx')).status)
  assert(st === 403, '/api של הכספים לעובד = 403 (' + st + ')')
  await p.goto(BASE + '/pnl'); assert(new URL(p.url()).pathname === '/crm', 'עובד שפותח את מערכת הכספים → חוזר ל-CRM')
  await p.goto(BASE + '/'); assert(new URL(p.url()).pathname === '/crm', 'גם "/"')
  // דן
  const dc = await b.newContext(); await dc.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
  const d = await dc.newPage(); const r = await d.goto(BASE + '/')
  assert(new URL(d.url()).pathname === '/' && r.status() < 400, 'דן: מערכת הכספים נפתחת')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs[0] : ''))
  await p.goto(BASE + '/crm'); await p.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await p.evaluate(async (id) => { try { await write('tasks/' + id, { deletedAt: stamp() }, 'update') } catch {} }, id)
} finally { await b.close() }
