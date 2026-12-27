/**
 * הרשימה האדומה — ע12 + ע16 (27/12): דוחות ← מדדי הצלחה לצוות ← "📞 הרמות, שיחות אפקטיביות והחתמות לכל עובד". נתונים סינתטיים.
 * לפני הפעלה — רק "הפעל מהיום" (דן) · אחרי — טבלה לכל עובד · ליד של רמי עם הרמה + אפקטיבית → "חתם" → wonResp = רמי → 1 / 1 / 1 → לחיצה = הליד
 * ליד שנחתם לפני ההפעלה / בלי wonResp — לא נספר · ספירה בלבד · 390 / 768 / 1280. ההגדרה teamMetricsFrom חוזרת למה שהיה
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
const P = 'e2etm-' + RUN
let dan, from0
try {
  dan = await open('dan', 'owner', 'דן'); const pg = dan.page
  from0 = await pg.evaluate(() => S.settings.teamMetricsFrom || null)
  await pg.evaluate(() => write('settings/main', { teamMetricsFrom: null }, 'update')); await pg.waitForFunction(() => !S.settings.teamMetricsFrom, null, { timeout: 15000 })
  await pg.evaluate(() => { S.f.rep = 'team'; go('reports') }); await pg.waitForTimeout(600)
  ok(await pg.evaluate(() => !!document.querySelector('#tmCard [data-act="tmOn"]') && !document.querySelector('#tmCard table')), 'לפני הפעלה: רק "הפעל מהיום" — לא נמדד אחורה')
  await pg.click('#tmCard [data-act="tmOn"]'); await pg.waitForFunction(() => S.settings.teamMetricsFrom === today(), null, { timeout: 15000 })
  ok(true, 'הופעל מהיום')
  const C = (by, kind) => ({ id: uid(), at: stamp(), secs: kind === 'effective' ? 90 : 20, kind, by })
  await pg.evaluate(async ([P]) => {
    const c = (by, kind) => ({ id: uid(), at: stamp(), secs: kind === 'effective' ? 90 : 20, kind, by })
    await write('leads/' + P + 'a', { id: P + 'a', name: 'בדיקת מדדים א ' + P.slice(-4), phone: '0500000001', division: 'finance', stage: 'thinking', resp: 'rami', source: 'manual', marketer: 'ידני', createdAt: stamp(), calls: [c('rami', 'pickup'), c('rami', 'effective')], log: [] }, 'set')
    await write('leads/' + P + 'b', { id: P + 'b', name: 'בדיקת מדדים ב ' + P.slice(-4), phone: '0500000002', division: 'finance', stage: 'won', resp: 'rami', wonAt: '2026-01-05T10:00:00Z', source: 'manual', marketer: 'ידני', createdAt: '2026-01-01T10:00:00Z', log: [] }, 'set')
  }, [P])
  await pg.waitForFunction((P) => S.leads.get(P + 'a') && S.leads.get(P + 'b'), P, { timeout: 15000 })
  await pg.evaluate((P) => leadPatch(P + 'a', { stage: 'won' }, 'סטטוס: חתם', true), P)
  await pg.waitForFunction((P) => S.leads.get(P + 'a').stage === 'won', P, { timeout: 15000 })
  const l = await pg.evaluate((P) => S.leads.get(P + 'a'), P)
  ok(l.wonResp === 'rami' && !!l.wonAt, 'ע16: מעבר ל"חתם" → נספר לאחראי על הליד (רמי)')
  ok(await pg.evaluate((P) => !S.leads.get(P + 'b').wonResp, P), 'ליד שנחתם קודם — לא נגעו בו (אין wonResp)')
  await pg.evaluate(() => { S.f.rep = 'team'; go('reports') }); await pg.waitForTimeout(600)
  const row = await pg.evaluate(() => { const tr = [...document.querySelectorAll('#tmCard tbody tr')].find((r) => r.querySelector('[data-tmdrill^="rami|"]')); return tr ? [...tr.cells].slice(1).map((c) => c.textContent.trim()) : null })
  const mine = await pg.evaluate((P) => { const r = teamMetricsCalc(live(S.leads), today(), null).find((x) => x.k === 'rami'); return r ? [r.pickup.includes(P + 'a'), r.effective.includes(P + 'a'), r.signed.includes(P + 'a'), r.signed.includes(P + 'b')] : null }, P)
  ok(!!row && JSON.stringify(mine) === '[true,true,true,false]', 'רמי: הרמה + אפקטיבית + החתמה של הליד נספרות · הליד מינואר לא (' + (row || []).join(' / ') + ')')
  await pg.click('#tmCard [data-tmdrill="rami|signed"]'); await pg.waitForTimeout(400)
  ok(await pg.evaluate((P) => /החתמות/.test(document.querySelector('#layer h2')?.textContent || '') && !!document.querySelector('#layer [data-lead="' + P + 'a"], #layer [data-leadid="' + P + 'a"], #layer [data-lid="' + P + 'a"]') || (document.querySelector('#layer')?.textContent || '').includes('בדיקת מדדים א'), P), 'לחיצה על "החתמות" = הלידים')
  await pg.evaluate(() => { $('layer').innerHTML = '' })
  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await pg.setViewportSize({ width: w, height: h }); await pg.evaluate(() => { S.f.rep = 'team'; go('reports') }); await pg.waitForTimeout(500)
    ok(await pg.evaluate((w) => document.documentElement.scrollWidth <= w + 2 && !!document.querySelector('#tmCard table'), w), w + 'px — בלי גלילה לרוחב')
    if (SHOTS) await pg.screenshot({ path: SHOTS + '/red-metrics-' + w + '.png' })
  }
  ok(!dan.errs.length, 'בלי שגיאות ' + dan.errs.join(' | '))
} finally {
  if (dan) await dan.page.evaluate(async ([P, f]) => { await write('settings/main', { teamMetricsFrom: f }, 'update').catch(() => {}); for (const s of ['a', 'b']) await write('leads/' + P + s, { deletedAt: stamp() }, 'update').catch(() => {}) }, [P, from0]).catch(() => {})
  await b.close()
}
