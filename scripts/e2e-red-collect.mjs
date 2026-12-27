/**
 * הרשימה האדומה — ע21 (27/12): שלב "גבייה" במשכנתא — רק כשדן מפעיל (הגדרות ← ציר התיק ← "הפעל מהיום"). נתונים סינתטיים בלבד.
 * כבוי — הציר כמו קודם (16 שלבים) · הפעלה → תיק פתוח ב"פעימות והתניות" → "סיים שלב" → "גבייה" (נגבה / פתוח) + משימה לאחראי → "סיים שלב" → "התיק הסתיים"
 * תיק שהסתיים לפני ההפעלה — לא משתנה (בלי "גבייה" בציר, שלב ומספר שלבים זהים) · האחראי על "גבייה" ניתן לשינוי בהגדרות · כיבוי חוזר למה שהיה · 390 / 768 / 1280
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const ok = (c, m) => { if (!c) { console.error('✗ ' + m); process.exitCode = 1 } else console.log('✓ ' + m) }
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const RUN = Date.now().toString(36)
const SHOTS = process.env.SHOTS || ''
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const open = async (k, r, l) => { const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' }); await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(k, r, l), url: BASE }])
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.addInitScript(([k, l]) => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: k, label: l })) }, [k, l])
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 }); return { page, errs } }
const P = 'e2emc-' + RUN
let dan, mc0
try {
  dan = await open('dan', 'owner', 'דן'); const pg = dan.page
  mc0 = await pg.evaluate(() => S.settings.mortCollect || null)
  await pg.evaluate(() => write('settings/main', { mortCollect: null }, 'update')); await pg.waitForFunction(() => !S.settings.mortCollect, null, { timeout: 15000 })
  await pg.evaluate(async (P) => {
    const h = (k) => ({ [k]: { start: '2026-11-01T10:00:00Z' } })
    await write('clients/' + P + 'a', { id: P + 'a', name: 'בדיקת גבייה פתוח ' + P.slice(-4), division: 'finance', status: 'open', stage: 'post_execution', product: 'mortgage', resp: 'hadas', fee: 9000, proc: { type: 'mortgage', step: 'tranches', hist: h('tranches') }, createdAt: stamp(), log: [] }, 'set')
    await write('clients/' + P + 'b', { id: P + 'b', name: 'בדיקת גבייה סגור ' + P.slice(-4), division: 'finance', status: 'won', stage: 'completed', product: 'mortgage', resp: 'hadas', fee: 7000, proc: { type: 'mortgage', step: 'done', hist: h('done') }, createdAt: stamp(), log: [] }, 'set')
  }, P)
  await pg.waitForFunction((P) => S.clients.get(P + 'a') && S.clients.get(P + 'b'), P, { timeout: 15000 })
  const off = await pg.evaluate((P) => [procSteps(S.clients.get(P + 'a')).length, procSteps(S.clients.get(P + 'b')).length, procSteps(S.clients.get(P + 'a')).some((s) => s[0] === 'collect')], P)
  ok(off[0] === 16 && off[1] === 16 && !off[2], 'כבוי — הציר כמו קודם: 16 שלבים, בלי "גבייה"')
  const b0 = await pg.evaluate((P) => { const c = S.clients.get(P + 'b'); return JSON.stringify([procCur(c), procIdx(c, procCur(c)), c.stage, c.status]) }, P)
  await pg.evaluate(() => { S.f.set = 'general'; go('settings') }); await pg.waitForTimeout(700)
  const btn = await pg.$('#mortCollectRow [data-act="mortCollectOn"]')
  if (btn) await btn.click(); else await pg.evaluate(() => write('settings/main', { mortCollect: today() }, 'update'))
  await pg.waitForFunction(() => S.settings.mortCollect === today(), null, { timeout: 15000 })
  ok(!!btn, 'הגדרות ← ציר התיק ← "הפעל מהיום"')
  const on = await pg.evaluate((P) => { const a = S.clients.get(P + 'a'), st = procSteps(a), i = st.findIndex((s) => s[0] === 'collect'); return [st.length, st[i - 1][0], st[i + 1][0]] }, P)
  ok(on[0] === 17 && on[1] === 'tranches' && on[2] === 'done', 'מופעל — בתיק פתוח: "פעימות והתניות" → "גבייה" → "התיק הסתיים"')
  const b1 = await pg.evaluate((P) => { const c = S.clients.get(P + 'b'); return JSON.stringify([procCur(c), procIdx(c, procCur(c)), c.stage, c.status]) }, P)
  ok(b1 === b0 && await pg.evaluate((P) => procSteps(S.clients.get(P + 'b')).length === 16, P), 'תיק שהסתיים לפני ההפעלה — לא משתנה (בלי "גבייה", אותו שלב)')
  await pg.evaluate((P) => procAdvance(S.clients.get(P + 'a')), P)
  await pg.waitForFunction((P) => (S.clients.get(P + 'a').proc || {}).step === 'collect', P, { timeout: 15000 })
  ok(await pg.evaluate((P) => S.clients.get(P + 'a').stage === 'post_execution', P), '"סיים שלב" → "גבייה" (שלב התיק נשאר "לאחר ביצוע")')
  await pg.evaluate((P) => { S.f.procView = null; go('client', P + 'a') }, P); await pg.waitForTimeout(600)
  ok(await pg.evaluate(() => /פתוח לגבייה/.test(document.querySelector('#cProc')?.textContent || '')), 'בכרטיס: נגבה / פתוח לגבייה')
  await pg.waitForTimeout(800)
  ok(await pg.evaluate((P) => live(S.tasks).some((t) => t.clientId === P + 'a' && t.procKey === P + 'a:collect' && t.status !== 'done'), P), 'משימה לאחראי על "גבייה"')
  await pg.evaluate((P) => procAdvance(S.clients.get(P + 'a')), P)
  await pg.waitForFunction((P) => (S.clients.get(P + 'a').proc || {}).step === 'done', P, { timeout: 15000 })
  ok(await pg.evaluate((P) => { const c = S.clients.get(P + 'a'); return c.stage === 'completed' && !!c.proc.hist.collect.done && procSteps(c).some((s) => s[0] === 'collect') }, P), '"סיים שלב" → "התיק הסתיים"; "גבייה" נשאר בציר עם התאריכים')
  await pg.evaluate(() => { S.f.set = 'general'; go('settings') }); await pg.waitForTimeout(600)
  ok(await pg.evaluate(() => [...document.querySelectorAll('[data-procowner="mortgage:collect"]')].length === 1), 'האחראי על "גבייה" — ניתן לשינוי בהגדרות')
  await pg.evaluate(() => write('settings/main', { mortCollect: null }, 'update')); await pg.waitForFunction(() => !S.settings.mortCollect, null, { timeout: 15000 })
  ok(await pg.evaluate((P) => procSteps(S.clients.get(P + 'b')).length === 16, P), 'כיבוי — חוזר למה שהיה')
  await pg.evaluate(() => write('settings/main', { mortCollect: today() }, 'update')); await pg.waitForFunction(() => !!S.settings.mortCollect, null, { timeout: 15000 })
  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await pg.setViewportSize({ width: w, height: h }); await pg.evaluate((P) => go('client', P + 'a'), P); await pg.waitForTimeout(400)
    ok(await pg.evaluate((w) => document.documentElement.scrollWidth <= w + 2, w), w + 'px — בלי גלילה לרוחב')
    if (SHOTS) await pg.screenshot({ path: SHOTS + '/red-collect-' + w + '.png' })
  }
  ok(!dan.errs.length, 'בלי שגיאות ' + dan.errs.join(' | '))
} finally {
  if (dan) await dan.page.evaluate(async ([P, v]) => { await write('settings/main', { mortCollect: v }, 'update').catch(() => {}); for (const s of ['a', 'b']) { for (const t of live(S.tasks).filter((t) => t.clientId === P + s)) await write('tasks/' + t.id, { deletedAt: stamp() }, 'update').catch(() => {}); await write('clients/' + P + s, { deletedAt: stamp() }, 'update').catch(() => {}) } }, [P, mc0]).catch(() => {})
  await b.close()
}
