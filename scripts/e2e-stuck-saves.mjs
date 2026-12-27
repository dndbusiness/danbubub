/**
 * 27/12 "שמירות שנתקעות" (ביומן של Vercel: 14 בקשות write / sync שחיכו 300 שנ׳; במסד: 3 טרנזקציות פתוחות 5 דקות, BEGIN כפול, alter table בנתיב השמירה).
 * נתונים מומצאים בלבד (לידים e2estuck-*). אחרי הבדיקה הלידים מסומנים deletedAt (soft delete).
 * 1. 40 שמירות במקביל — כולן נשמרות, מהר · 2. רשומה נעולה בטרנזקציה אחרת → השמירה נכשלת תוך ~10 שנ׳ (lock_timeout) ולא תלויה 5 דקות;
 *    אחרי שחרור — נשמרת · 3. השמירה לא מריצה alter table · 4. שרת שלא עונה → הדף מציג "השמירה נכשלה — נסה שוב" (לא מחכה 5 דקות) ·
 * 5. טבלת לידים: 4 שמירות במקביל לכל היותר
 */
import { chromium } from 'playwright'
import postgres from 'postgres'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const ok = (c, m) => { if (!c) { console.error('✗ ' + m); process.exitCode = 1 } else console.log('✓ ' + m) }
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
const cookie = encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url'))
const db = postgres(process.env.DATABASE_URL || env.DATABASE_URL, { max: 2, onnotice: () => {} })
const T = 'e2estuck' + Date.now().toString(36)
const post = (path, op, data) => fetch(BASE + '/api/crm/write', { method: 'POST', headers: { 'content-type': 'application/json', cookie: 'harel_crm_user=' + cookie }, body: JSON.stringify({ path, op, data }) })
const ids = []
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
try {
  /* 1 — פרץ של שמירות במקביל */
  let t = Date.now()
  const rs = await Promise.all(Array.from({ length: 40 }, (_, i) => { const id = T + '-' + i; ids.push(id); return post('leads/' + id, 'set', { id, name: 'ליד בדיקה ' + i, phone: '05000' + String(10000 + i), division: 'finance', stage: 'new', createdAt: new Date().toISOString() }) }))
  const n = Number((await db`select count(*)::int as n from crm_docs where coll = 'leads' and doc_id like ${T + '-%'} and deleted_at is null`)[0].n)
  ok(rs.every((r) => r.ok) && n === 40, `40 שמירות במקביל — כולן נשמרו (${n}/40, ${Date.now() - t}ms)`)
  ok(Date.now() - t < 30000, 'תוך פחות מ-30 שנ׳')

  /* 2 — רשומה נעולה בטרנזקציה פתוחה של מישהו אחר: השמירה לא תלויה */
  const lockId = ids[0]
  let release; const held = new Promise((r) => { release = r })
  const holder = db.begin(async (tx) => { await tx`select 1 from crm_docs where coll = 'leads' and doc_id = ${lockId} for update`; await held })
  await new Promise((r) => setTimeout(r, 300))
  t = Date.now()
  const r2 = await post('leads/' + lockId, 'update', { note: 'בזמן נעילה' })
  const took = Date.now() - t
  ok(!r2.ok && took < 25000, `רשומה נעולה — השמירה נכשלה תוך ${Math.round(took / 1000)} שנ׳ (lock_timeout), לא 5 דקות`)
  release(); await holder
  const r3 = await post('leads/' + lockId, 'update', { note: 'אחרי שחרור' })
  const note = (await db`select data->>'note' as note from crm_docs where coll = 'leads' and doc_id = ${lockId}`)[0]?.note
  ok(r3.ok && note === 'אחרי שחרור', 'אחרי שחרור הנעילה — נשמר')

  /* 3 — אין alter table בנתיב השמירה */
  const src = readFileSync('lib/crm/store.ts', 'utf8')
  ok(!/alter table/i.test(src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').split('export async function writeDoc')[0].split('export function ensureWriterCols')[1] || 'x'), 'ensureWriterCols — רק בדיקה, בלי alter table')

  /* 4 — הדף: שרת שלא עונה → הודעה, לא המתנה של 5 דקות */
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, timezoneId: 'Asia/Jerusalem' })
  await ctx.addCookies([{ name: 'harel_crm_user', value: cookie, url: BASE }])
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
  await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 })
  await page.route('**/api/crm/write', () => { /* לא עונה */ })
  await page.evaluate(() => { window.__crmApiTimeoutMs = 3000 })
  t = Date.now()
  const res = await page.evaluate(async (id) => { try { await write('leads/' + id, { note: 'שרת תקוע' }, 'update'); return 'saved' } catch (e) { return 'failed:' + (e.code || '') } }, ids[1])
  const toastTxt = await page.evaluate(() => document.body.innerText)
  ok(res === 'failed:unavailable' && Date.now() - t < 15000, `שרת לא עונה — השמירה נכשלה אחרי ${Math.round((Date.now() - t) / 1000)} שנ׳ (${res})`)
  ok(/השמירה נכשלה — נסה שוב/.test(toastTxt), 'הודעה במסך: "השמירה נכשלה — נסה שוב"')
  await page.unroute('**/api/crm/write'); await page.evaluate(() => { delete window.__crmApiTimeoutMs })
  const back = await page.evaluate(async (id) => { try { await write('leads/' + id, { note: 'אחרי' }, 'update'); return 'saved' } catch (e) { return 'failed:' + (e.code || '') } }, ids[1])
  ok(back === 'saved', 'השרת חזר — השמירה הבאה עוברת')

  /* 5 — טבלת לידים: לכל היותר 4 שמירות במקביל */
  const html = readFileSync('crm/harel-crm.html', 'utf8')
  ok(!/i \+= 20\) await Promise\.all/.test(html) && (html.match(/i \+= 4\) await Promise\.all/g) || []).length === 2, 'סנכרון טבלאות לידים — 4 במקביל (שני המקומות)')
  ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, '390px')
  ok(!errs.length, 'בלי שגיאות ' + errs.join(' | '))
} finally {
  await Promise.all(ids.map((id) => post('leads/' + id, 'update', { deletedAt: new Date().toISOString() }).catch(() => null)))
  await b.close(); await db.end()
}
console.log(process.exitCode ? '\nנכשל' : '\n✓ הכל עבר')
