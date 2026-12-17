/**
 * 📚 כל הלקוחות — שכ״ט, גבייה והוצאות (דן 17/12: "גם לקוחות שהסתיימו צריכים התייחסות לגבי השכ״ט שלהם והוצאות של כולם —
 *   תמיד במערכת הכספים אסופים כל ההוצאות וכל ההכנסות, שיהיה מדויק"): כספים ← התחשבנות → "כל הלקוחות":
 *   לקוח שהסתיים עם אותו תקבול פעמיים → ⚠ "נגבה יותר" + "אותו סכום פעמיים" · עסקה קודמת (היסטוריה) נספרת בנפרד, בלי ⚠ ·
 *   תקבול על כרטיס שנמחק → ⚠ · בדיקה לשקל: כל התקבולים = נגבה בטבלה + על כרטיס שנמחק · ההחלטות שלי ← "לקוחות לבדיקה" ·
 *   תשלום עבור ניסים שרשום כ"משיכה" → "הפוך למקדמה" → נספר כמקדמה · 390px. נתונים סינתטיים.
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-ledger.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), ID = (k) => 'e2elg-' + k + '-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const C = { dup: ID('dup'), hist: ID('hist'), gone: ID('gone') }, T = { a: ID('a'), b: ID('b'), h: ID('h'), o: ID('o'), d: ID('d') }
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async ([C, T, RUN]) => {
    const cl = (id, x) => write('clients/' + id, { id, division: 'finance', product: 'nonbank_mortgage', log: [], createdAt: stamp(), ...x })
    await cl(C.dup, { name: 'מלכה בדיקה ' + RUN, status: 'won', stage: 'completed', approval: 'finished', fee: 25000 })
    await cl(C.hist, { name: 'עמית בדיקה ' + RUN, status: 'open', stage: 'submitted', fee: 0, caseNo: 2, history: [{ no: 1, fee: 51250, status: 'won', closedAt: '2026-11-20' }] })
    await cl(C.gone, { name: 'נמחק בדיקה ' + RUN, status: 'open', stage: 'prospect', deletedAt: stamp() })
    const t = (id, x) => write('transactions/' + id, { id, division: 'finance', createdAt: stamp(), ...x })
    await t(T.a, { nature: 'income', clientId: C.dup, date: '2026-08-31', net: 25000, gross: 29500, confirmed: true })
    await t(T.b, { nature: 'income', clientId: C.dup, date: '2026-09-20', net: 25000, gross: 29500, confirmed: true })
    await t(T.h, { nature: 'income', clientId: C.hist, caseNo: 1, date: '2026-11-16', net: 51250, gross: 60475, confirmed: true })
    await t(T.o, { nature: 'income', clientId: C.gone, date: '2026-10-05', net: 1234, gross: 1456.12, confirmed: true })
    await t(T.d, { nature: 'draw', category: 'רכב ניסים', counterparty: 'רכב', date: '2026-12-10', net: -4359.32, gross: -5144 })
  }, [C, T, RUN])
  await page.waitForFunction((id) => S.transactions.has(id), T.d)
  const L = await page.evaluate(([C, T]) => { const D = ledgerData(), r = (id, no) => D.rows.find((x) => x.c.id === id && (no == null || x.no === no))
    return { dup: r(C.dup), hist: r(C.hist, 1), orphan: D.orphan.some((t) => t.id === T.o), ok: D.ok } }, [C, T])
  assert(L.dup && L.dup.got === 50000 && L.dup.flags.some((f) => /יותר מהשכ״ט/.test(f)) && L.dup.flags.some((f) => /אותו סכום פעמיים/.test(f)), 'לקוח שהסתיים: שכ״ט 25,000, נגבה 50,000 → ⚠ "נגבה יותר" + "אותו סכום פעמיים"')
  assert(L.hist && L.hist.hist && L.hist.fee === 51250 && L.hist.got === 51250 && !L.hist.flags.length, 'עסקה קודמת (היסטוריה): שכ״ט 51,250, נגבה 51,250 — נספרת, בלי ⚠')
  assert(L.orphan, 'תקבול על כרטיס שנמחק → ברשימת "על כרטיס שנמחק"')
  assert(L.ok, 'בדיקה לשקל: כל התקבולים = נגבה בטבלה + על כרטיס שנמחק')
  await page.evaluate(() => { S.f.money = 'settle'; go('money') }); await page.waitForSelector('#ledgerCard', { timeout: 20000 })
  const t = (await page.textContent('#ledgerCard')).replace(/\s+/g, ' ')
  assert(/כל הלקוחות — שכ״ט, גבייה והוצאות/.test(t) && /מלכה בדיקה/.test(t) && /✓ מתאים לשקל/.test(t), 'במסך: "כל הלקוחות" · מה לבדוק · "✓ מתאים לשקל"')
  /* ההחלטות שלי: לקוחות לבדיקה + משיכה של ניסים → מקדמה */
  await page.evaluate(() => go('day')); await page.waitForSelector('#decisions')
  const dt = (await page.textContent('#decisions')).replace(/\s+/g, ' ')
  assert(/לקוחות לבדיקה בשכ״ט ובגבייה/.test(dt) && /רשום כ"משיכה"/.test(dt), 'ההחלטות שלי: "לקוחות לבדיקה" + "תשלום עבור ניסים שרשום כמשיכה"')
  await page.click(`#decisions [data-decadv="${T.d}"]`)
  await page.waitForFunction((id) => S.transactions.get(id).nature === 'advance', T.d, { timeout: 15000 })
  assert(await page.evaluate((id) => stmtData('all').adv.some((t) => t.id === id), T.d), '"הפוך למקדמה" → נספר במקדמות לניסים במצב החשבון')
  await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => { S.f.money = 'settle'; go('money') }); await page.waitForTimeout(400)
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await page.evaluate(async ([C, T]) => { for (const id of Object.values(T)) await write('transactions/' + id, { deletedAt: stamp() }, 'update').catch(() => {}); for (const id of Object.values(C)) await write('clients/' + id, { deletedAt: stamp() }, 'update').catch(() => {}) }, [C, T]).catch(() => {})
  await b.close()
}
