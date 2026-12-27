/**
 * הרשימה האדומה — ע28 (27/12, מאחורי המתג "🎨 מראה חדש"): בדיקת המסמכים — אישור אחד לכל המסמכים, כל מסמך נפתח וניתן להחזרה. נתונים סינתטיים.
 * כבוי — כמו קודם · דלוק — רשימה + "✓ אשר את כל המסמכים (N)" · ↩ החזר (סיבה) / בטל החזרה · "↩ החזר להדס (2)" → רק המסומנים חוזרים ל"חסר" עם הסיבה, התיק חוזר לאיסוף · אישור אחד → השלב הבא · 390 / 1280
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const ok = (c, m) => { if (!c) { console.error('✗ ' + m); process.exitCode = 1 } else console.log('✓ ' + m) }
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const RUN = Date.now().toString(36)
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const open = async (k, r, l) => { const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' }); await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(k, r, l), url: BASE }])
  const page = await ctx.newPage(), errs = [], prompts = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.type() === 'prompt' ? d.accept(prompts.shift() ?? '') : d.accept())
  await page.addInitScript(([k, l]) => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: k, label: l })) }, [k, l])
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 }); return { page, errs, prompts } }
const P = 'e2edok-' + RUN
let dan, look0
const mk = (id) => dan.page.evaluate(async (id) => { const now = stamp()
  await write('clients/' + id, { id, name: 'בדיקת אישור מסמכים ' + id.slice(-5), division: 'finance', status: 'open', stage: 'signed_collecting_docs', product: 'mortgage', resp: 'hadas',
    proc: { type: 'mortgage', step: 'docsReview', hist: { sale: { start: now, done: now }, docs: { start: now, done: now }, docsReview: { start: now } } },
    checklist: [{ label: 'תלוש שכר 1', status: 'done' }, { label: 'תלוש שכר 2', status: 'done' }, { label: 'דפי עו״ש', status: 'done' }, { label: 'צילום ת״ז', status: 'done' }], createdAt: now, log: [] }, 'set') }, id)
const view = async (id) => { await dan.page.evaluate((id) => { S.f.docRet = {}; S.f.procView = 'docsReview'; go('client', id) }, id); await dan.page.waitForTimeout(500) }
try {
  dan = await open('dan', 'owner', 'דן'); const pg = dan.page
  look0 = await pg.evaluate(() => S.settings.newLook || 'off')
  await mk(P); await mk(P + 'b'); await pg.waitForFunction((P) => S.clients.get(P) && S.clients.get(P + 'b'), P, { timeout: 15000 })
  await pg.evaluate(() => write('settings/main', { newLook: 'off' }, 'update')); await pg.waitForFunction(() => (S.settings.newLook || 'off') === 'off', null, { timeout: 15000 })
  await view(P)
  ok(!(await pg.$('#docsOk')) && !!(await pg.$('[data-act="procDocsBack"]')), 'מתג כבוי — כמו קודם (בלי "אשר את כל המסמכים")')
  await pg.evaluate(() => write('settings/main', { newLook: 'dan' }, 'update')); await pg.waitForFunction(() => S.settings.newLook === 'dan', null, { timeout: 15000 })
  await view(P)
  const t0 = await pg.evaluate(() => document.querySelector('#docsOk')?.textContent || '')
  ok(/4 מתוך 4/.test(t0) && /אשר את כל המסמכים \(4\)/.test(t0) && (await pg.$$('#docsOk [data-docret]')).length === 4, 'דלוק: 4 מסמכים, "✓ אשר את כל המסמכים (4)", ↩ לכל מסמך')
  dan.prompts.push('לא קריא'); await pg.click(`#docsOk [data-docret="${P}|1"]`); await pg.waitForTimeout(150)
  dan.prompts.push(''); await pg.click(`#docsOk [data-docret="${P}|2"]`); await pg.waitForTimeout(150)
  const t1 = await pg.evaluate(() => document.querySelector('#docsOk')?.textContent || '')
  ok(/להחזיר: לא קריא/.test(t1) && /החזר להדס \(2\)/.test(t1) && !/אשר את כל המסמכים/.test(t1), 'סומנו 2 להחזרה (עם סיבה) — "↩ החזר להדס (2)" במקום האישור')
  await pg.click(`#docsOk [data-docret="${P}|2"]`); await pg.waitForTimeout(150)
  ok(/החזר להדס \(1\)/.test(await pg.evaluate(() => document.querySelector('#docsOk')?.textContent || '')), '"בטל החזרה" — נשאר 1')
  ok(await pg.evaluate((P) => { const c = S.clients.get(P); return c.checklist.every((i) => i.status === 'done') && procCur(c) === 'docsReview' }, P), 'לפני הלחיצה — שום דבר לא נכתב')
  await pg.click('#docsOk [data-act="docsRetSend"]')
  await pg.waitForFunction((P) => procCur(S.clients.get(P)) === 'docs', P, { timeout: 15000 })
  const c1 = await pg.evaluate((P) => { const c = S.clients.get(P); return { st: c.checklist.map((i) => i.status), note: c.checklist[1].returnNote, log: (c.log || []).some((l) => /הוחזרו להדס 1 מסמכים: תלוש שכר 2 — לא קריא/.test(l.text || '')), labels: c.checklist.map((i) => i.label).join('|') } }, P)
  ok(c1.st.join() === 'done,pending,done,done' && c1.note === 'לא קריא', '"↩ החזר להדס" — רק המסומן חזר ל"חסר" עם הסיבה; השאר נשארו "התקבל"')
  ok(c1.log && c1.labels === 'תלוש שכר 1|תלוש שכר 2|דפי עו״ש|צילום ת״ז', 'התיק חזר לאיסוף מסמכים · ביומן · אף מסמך לא נמחק מהרשימה')
  await view(P + 'b')
  await pg.click('#docsOk [data-act="docsOkAll"]')
  await pg.waitForFunction((P) => procCur(S.clients.get(P + 'b')) !== 'docsReview', P, { timeout: 15000 })
  const c2 = await pg.evaluate((P) => { const c = S.clients.get(P + 'b'); return { cur: procCur(c), log: (c.log || []).some((l) => /אישר\/ה את כל 4 המסמכים/.test(l.text || '')), st: c.checklist.every((i) => i.status === 'done') } }, P)
  ok(c2.cur === 'analysis' && c2.log && c2.st, 'אישור אחד → "תוכנית ותמהיל" · ביומן · המסמכים נשארו "התקבל"')
  for (const w of [390, 1280]) { await pg.setViewportSize({ width: w, height: 900 }); await mk(P + 'c' + w); await pg.waitForFunction((id) => S.clients.get(id), P + 'c' + w); await view(P + 'c' + w); ok(!!(await pg.$('#docsOk')) && await pg.evaluate((w) => document.documentElement.scrollWidth <= w + 2, w), w + 'px — בלי גלילה לרוחב') }
  ok(!dan.errs.length, 'בלי שגיאות ' + dan.errs.join(' | '))
} finally {
  if (dan) await dan.page.evaluate(async ([P, l]) => { await write('settings/main', { newLook: l }, 'update').catch(() => {}); for (const id of [P, P + 'b', P + 'c390', P + 'c1280']) { if (S.clients.get(id)) await write('clients/' + id, { deletedAt: stamp() }, 'update').catch(() => {}) }
    for (const t of live(S.tasks).filter((t) => String(t.clientId || '').startsWith(P))) await write('tasks/' + t.id, { deletedAt: stamp(), status: 'done' }, 'update').catch(() => {}) }, [P, look0]).catch(() => {})
  await b.close()
}
