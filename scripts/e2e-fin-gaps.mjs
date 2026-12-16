/**
 * 📒 דן 17/12: "הדוח של היום חסר חלקים שהיו בדוח מ-24/11 — הכנסות, הוצאות ומקדמות לניסים".
 * הגדרות ← "כספים — מה היה בתאריך ואיננו היום": הכנסה ומקדמה שהיו ב-20/11 → אחת נמחקה, באחת שונה הסכום → בהשוואה ל-24/11: "נעלם" + "שונה" (סכום: לפני ← היום)
 *   → ↺ החזר → חוזרות בדיוק לגרסה מאותו יום · כרטיס לקוח ששמו הוחלף מאז → מופיע · עובד אחר = 403 · 390px
 * נתונים סינתטיים; זמני היומן מוזזים ל-20/11 במסד המקומי בלבד. BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-fin-gaps.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import postgres from 'postgres'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const sql = postgres(process.env.DATABASE_URL || env.DATABASE_URL, { max: 1, onnotice: () => {} })
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), C = 'e2efg-c-' + RUN, T1 = 'e2efg-inc-' + RUN, T2 = 'e2efg-adv-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async ([C, T1, T2, RUN]) => {
    await write('clients/' + C, { id: C, name: 'אלי בדיקתפער ' + RUN, division: 'finance', status: 'open', stage: 'execution', log: [], createdAt: stamp() })
    await write('transactions/' + T1, { id: T1, nature: 'income', division: 'finance', clientId: C, date: '2026-08-04', net: 96000, gross: 113280, description: 'שכ״ט בדיקה', createdAt: stamp() })
    await write('transactions/' + T2, { id: T2, nature: 'advance', division: 'finance', counterparty: 'ניסים', date: '2026-07-10', net: 11400, gross: 11400, description: 'מקדמה לניסים — מזומן בדיקה', createdAt: stamp() })
  }, [C, T1, T2, RUN])
  await page.waitForFunction((ids) => ids.every((id) => S.transactions.has(id)), [T1, T2])
  /* "כך זה היה ב-20/11": מזיזים את זמני היומן של מה שנכתב עכשיו */
  await sql`update audit_log set changed_at = '2026-11-20T10:00:00+02:00' where table_name = 'crm_docs' and row_id in (${'transactions/' + T1}, ${'transactions/' + T2}, ${'clients/' + C})`
  /* אחרי 24/11: ההכנסה נמחקה, במקדמה הסכום השתנה, ושם הכרטיס הוחלף */
  await page.evaluate(async ([C, T1, T2]) => {
    await write('transactions/' + T1, { deletedAt: stamp() }, 'update')
    await write('transactions/' + T2, { net: 1140, gross: 1140 }, 'update')
    await write('clients/' + C, { name: 'דן שם טוב בדיקה' }, 'update')
  }, [C, T1, T2])

  await page.evaluate(() => { S.f.fgAt = '2026-11-24'; go('settings') }); await page.waitForSelector('#finGapsCard [data-act="fgLoad"]')
  await page.click('#finGapsCard [data-act="fgLoad"]')
  await page.waitForFunction((r) => S.fgSt && S.fgSt.gaps && S.fgSt.gaps.some((g) => g.path.includes(r)), RUN, { timeout: 30000 })
  const gs = await page.evaluate((r) => S.fgSt.gaps.filter((g) => g.path.includes(r)), RUN)
  const g1 = gs.find((g) => g.path === 'transactions/' + T1), g2 = gs.find((g) => g.path === 'transactions/' + T2)
  assert(g1 && g1.kind === 'gone' && g1.then.net === 96000, 'ההכנסה שנמחקה: "נעלם" עם הסכום מאז (96,000)')
  assert(g2 && g2.kind === 'changed' && g2.keys.includes('net') && g2.then.net === 11400 && g2.now.net === 1140, 'המקדמה: "שונה" — נטו 11,400 ← 1,140')
  const ren = await page.evaluate((C) => (S.fgSt.renamed || []).find((r) => r.id === 'clients/' + C), C)
  assert(ren && /אלי בדיקתפער/.test(ren.then) && ren.now === 'דן שם טוב בדיקה', 'כרטיס לקוח ששמו הוחלף: "אלי…" ← "דן שם טוב…"')
  const t = (await page.textContent('#finGapsCard')).replace(/\s+/g, ' ')
  assert(/הכנסה שנמחקו|הכנסה שנעלמו/.test(t) && /מקדמה לניסים/.test(t) && /נטו: 11400 ← 1140/.test(t), 'במסך: סיכום לפי סוג + "נטו: 11400 ← 1140"')

  await page.click(`#finGapsCard [data-fgrestore="${g1.auditId}"]`)
  await page.waitForFunction((id) => { const x = S.transactions.get(id); return x && !x.deletedAt }, T1, { timeout: 15000 })
  await page.waitForSelector(`#finGapsCard [data-fgrestore="${g2.auditId}"]`, { timeout: 20000 }); await page.click(`#finGapsCard [data-fgrestore="${g2.auditId}"]`)
  await page.waitForFunction((id) => n(S.transactions.get(id).net) === 11400, T2, { timeout: 15000 })
  assert(true, '↺ החזר: ההכנסה חזרה, והמקדמה חזרה ל-11,400')

  const gate = (await ctx.cookies()).filter((k) => k.name !== 'harel_crm_user').map((k) => k.name + '=' + k.value).join('; ')
  const st = await fetch(BASE + '/api/crm/fin-gaps?at=2026-11-24', { redirect: 'manual', headers: { cookie: (gate ? gate + '; ' : '') + 'harel_crm_user=' + cookie('hadas', 'admin', 'הדס') } })
  assert(st.status === 403, 'עובד אחר: 403')
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await page.evaluate(async (ids) => { for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {}) }, ['transactions/' + T1, 'transactions/' + T2, 'clients/' + C]).catch(() => {})
  await b.close(); await sql.end()
}
