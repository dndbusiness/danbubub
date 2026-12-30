/**
 * 🛡️ סנכרון טבלה לא דורס לידים (דן 30/12: "הסטטוסים של הלידים לא מדווחים כמו שצריך"):
 *   מסך שלא החזיק את כל הלידים הריץ סנכרון טבלה וכתב לידים קיימים מחדש כ"חדש" (עם האחראי של ברירת המחדל).
 *   ① "ליד חדש" מהטבלה (set עם resp) על ליד קיים → השרת רק משלים חסרים: סטטוס / אחראי / הערה נשארים
 *   ② מסך מוקד (רמי) — syncLeadSheet לא רץ
 *   ③ lead_revert_scan סופר בלי לכתוב → lead_revert מחזיר סטטוס / אחראי / הערה; מה ששונה אחר כך (ניסים סימן מחדש) — נשאר · ביומן הליד
 *   ④ ריצה חוזרת = 0
 * נתונים סינתטיים בלבד (e2e-lsg-*). מנקה אחריו.  BASE_URL=http://localhost:3000 node scripts/e2e-lead-sheet-guard.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import postgres from 'postgres'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const sql = postgres(process.env.DATABASE_URL || env.DATABASE_URL, { max: 1, onnotice: () => {} })
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), L1 = 'e2e-lsg-a-' + RUN, L2 = 'e2e-lsg-b-' + RUN, L3 = 'e2e-lsg-c-' + RUN
const job = async (name) => { const r = await fetch(BASE + '/api/jobs/' + name, { method: 'POST', headers: env.JOBS_SECRET ? { 'x-jobs-secret': env.JOBS_SECRET } : {} }); return r.json() }
const lead = async (id) => (await sql`select data from crm_docs where coll = 'leads' and doc_id = ${id}`)[0]?.data
const base = (id, extra) => ({ id, name: 'ליד בדיקה ' + RUN, phone: '0520000000', source: 'sheet', sheet: 'טבלת בדיקה', division: 'finance', createdAt: '2026-11-03T09:00:00.000Z', log: [{ at: '2026-12-01T10:00:00.000Z', who: 'ניסים', text: 'שיחה' }], ...extra })

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
try {
  await sql`insert into crm_docs (coll, doc_id, data) values ('leads', ${L1}, ${sql.json(base(L1, { stage: 'noanswer', resp: 'rami', note: 'הערה מקורית' }))})`
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })

  step('① "ליד חדש" מהטבלה על ליד קיים (מה שהמסך החלקי שלח)')
  const r1 = await page.evaluate(async (id) => (await fetch('/api/crm/write', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: 'leads/' + id, op: 'set',
    data: { id, name: 'שם מהטבלה', stage: 'new', resp: 'nissim', note: '', source: 'sheet', sheetRow: 7, createdAt: '2026-12-30T09:57:00.000Z', updatedAt: new Date().toISOString() } }) })).status, L1)
  const a = await lead(L1)
  assert(r1 === 200 && a.stage === 'noanswer' && a.resp === 'rami' && a.note === 'הערה מקורית' && a.createdAt === '2026-11-03T09:00:00.000Z' && a.name === 'ליד בדיקה ' + RUN, 'הסטטוס, האחראי, ההערה, התאריך והשם נשארו')
  assert(a.sheetRow === 7 && a.log.length === 1, 'מה שחסר (שורה בטבלה) נוסף · היומן לא נפגע')

  step('② מסך מוקד — הסנכרון לא רץ')
  const r2 = await page.evaluate(async () => { const was = S.isCenter; S.isCenter = true; try { return await syncLeadSheet({ key: 'x', fileId: 'x', label: 'בדיקה' }, true) } finally { S.isCenter = was } })
  assert(r2 === null, 'syncLeadSheet במסך מוקד = לא רץ')

  step('③ דריסה כמו ב-30/12 (ישירות במסד) → סריקה → שחזור')
  await sql`insert into crm_docs (coll, doc_id, data) values ('leads', ${L2}, ${sql.json(base(L2, { stage: 'won', resp: 'rami', note: 'X' }))}), ('leads', ${L3}, ${sql.json(base(L3, { stage: 'lost', resp: 'rami', note: 'Y' }))})`
  for (const id of [L2, L3]) await sql`update crm_docs set data = data || ${sql.json({ stage: 'new', resp: 'nissim', note: '', updatedAt: new Date().toISOString() })}, written_by = 'e2e', written_via = 'page' where coll = 'leads' and doc_id = ${id}`
  await sql`update crm_docs set data = data || ${sql.json({ stage: 'followup' })}, written_by = 'nissim', written_via = 'page' where coll = 'leads' and doc_id = ${L3}` /* ניסים סימן מחדש אחרי הדריסה */
  const s1 = await job('lead_revert_scan')
  const [run1] = await sql`select data from crm_docs where coll = 'runs' and doc_id = 'leadRevert'`
  const mine = (run1.data.items || []).filter((x) => x.path.includes('e2e-lsg-') && x.path.includes(RUN))
  assert(s1.ok !== false && mine.length === 2, 'סריקה: 2 לידים שלנו לשחזור (' + JSON.stringify(s1.detail || s1).slice(0, 140) + ')')
  assert((await lead(L2)).stage === 'new', 'הסריקה לא כתבה כלום')
  await job('lead_revert')
  const b2 = await lead(L2), c3 = await lead(L3)
  assert(b2.stage === 'won' && b2.resp === 'rami' && b2.note === 'X', 'ליד 2: "נחתם", רמי, ההערה — חזרו')
  assert(b2.log.some((e) => /↺ שוחזר אחרי סנכרון טבלה/.test(e.text)) && b2.log.length === 2, 'ביומן הליד: "↺ שוחזר…"')
  assert(c3.stage === 'followup' && c3.resp === 'rami' && c3.note === 'Y', 'ליד 3: הסטטוס שניסים סימן אחר כך נשאר; האחראי וההערה חזרו')

  step('④ ריצה חוזרת')
  await job('lead_revert_scan')
  const [run2] = await sql`select data from crm_docs where coll = 'runs' and doc_id = 'leadRevert'`
  assert(!(run2.data.items || []).some((x) => x.path.includes(RUN)), 'אין מה לשחזר שוב (0)')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n🛡️ סנכרון טבלה לא דורס לידים — הכל עבר')
} finally {
  await sql`update crm_docs set deleted_at = now() where coll = 'leads' and doc_id in (${L1}, ${L2}, ${L3})`.catch(() => {})
  await b.close(); await sql.end()
}
