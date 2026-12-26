/**
 * 🧭 ההחלטות שלי (דן 17/12: "תכניס להחלטות שלי"): היום שלי ← מה שמחכה להכרעה בכספים, מחושב מהנתונים —
 *   הכנסה בלי כרטיס לקוח → "לא בחלוקה" · תקבול שלא אושר → פתח · צפי מקדמה שכבר חויב → מחק את הצפי · ההתחשבנות מ-24/11 → פתח ·
 *   מייל לדוחות / התאמה מול הבנק · "✓ הוחלט" → "הוחלטו" (נשמר) → "החזר לפתוח" · רק דן · 390px. נתונים סינתטיים.
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-decisions.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), ID = (k) => 'e2edc-' + k + '-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const C = ID('c'), T1 = ID('noclient'), T2 = ID('unconf'), A1 = ID('adv'), P1 = ID('plan')
const item = (key) => page.evaluate((key) => { const x = decisionItems().find((i) => i.key === key); return x ? { done: !!x.done, ids: (x.rows || []).map((r) => (r.t || r.p).id) } : null }, key)
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async ([C, T1, T2, A1, P1, RUN]) => {
    const D = { ...(S.settings.decisions || {}) }; delete D['bank-match']; await write('settings/main', { decisions: D }, 'update')
    await write('clients/' + C, { id: C, name: 'לקוח החלטות ' + RUN, division: 'finance', status: 'open', stage: 'execution', log: [], createdAt: stamp() })
    await write('transactions/' + T1, { id: T1, nature: 'income', division: 'finance', date: '2026-09-23', net: 44100, gross: 52038, description: 'הכנסה בלי כרטיס ' + RUN, createdAt: stamp() })
    await write('transactions/' + T2, { id: T2, nature: 'income', division: 'finance', clientId: C, date: '2026-08-10', net: 16949.15, gross: 20000, description: 'ממתין ' + RUN, createdAt: stamp() })
    await write('transactions/' + A1, { id: A1, nature: 'advance', division: 'finance', counterparty: 'ניסים', date: '2026-12-10', net: 25000, gross: 25000, description: 'מקדמה ' + RUN, createdAt: stamp() })
    await write('planned/' + P1, { id: P1, kind: 'advance', date: '2026-12-15', amount: 25000, label: 'כרטיס ניסים ' + RUN, createdAt: stamp() })
  }, [C, T1, T2, A1, P1, RUN])
  await page.waitForFunction((x) => S.planned.has(x), P1)
  await page.evaluate(() => go('decisions')); await page.waitForSelector('#decisions', { timeout: 20000 })
  const nc = await item('income-noclient'), uc = await item('income-unconfirmed'), ad = await item('adv-dup')
  assert(nc && nc.ids.includes(T1), 'הכנסה בלי כרטיס לקוח (44,100) — "לא נכנסות לחלוקה"')
  assert(uc && uc.ids.includes(T2), 'תקבול שלא אושר — "תקבולים שעוד לא אושרו"')
  assert(ad && ad.ids.includes(P1), 'צפי מקדמה 25,000 שכבר חויב — "גם כשולם וגם כעוד לא חויב"')
  const t = (await page.textContent('#decisions')).replace(/\s+/g, ' ')
  assert(/ההחלטות שלי/.test(t) && /24\/11/.test(t) && /מייל לדוחות/.test(t) && /התאמה מול הבנק/.test(t), 'במסך: ההתחשבנות מ-24/11 · מייל לדוחות · התאמה מול הבנק')
  await page.click(`#decisions [data-decnosplit="${T1}"]`)
  await page.waitForFunction((id) => S.transactions.get(id).splitDecided === 're', T1)
  assert(!((await item('income-noclient')) || { ids: [] }).ids.includes(T1), '"הר-אל נדל״ן" → יוצא מהרשימה (ונשמר בתנועה)')
  /* "7050" — כרטיס שהשם שלו מספר → התנועות עוברות לכרטיס הלקוח האמיתי · "כולן — הר-אל נדל״ן" */
  const NUM = String(Date.now()).slice(-6), NC = ID('num'), TX = ID('numtx'), T3 = ID('noclient2')
  await page.evaluate(async ([NUM, NC, TX, T3, RUN]) => {
    await write('clients/' + NC, { id: NC, name: NUM, division: 'finance', status: 'open', stage: 'execution', log: [], createdAt: stamp() })
    await write('transactions/' + TX, { id: TX, nature: 'expense', division: 'finance', clientId: NC, deductible: true, date: '2026-08-30', net: -5063.2, gross: -5974.58, description: 'שמאות ' + RUN, createdAt: stamp() })
    await write('transactions/' + T3, { id: T3, nature: 'income', division: 'finance', date: '2026-09-24', net: 1000, gross: 1180, description: 'נדלן ' + RUN, createdAt: stamp() })
  }, [NUM, NC, TX, T3, RUN])
  await page.waitForSelector(`#decisions [data-decmerge="${NC}"]`, { timeout: 15000 })
  await page.fill(`#decisions [data-decmergeto="${NC}"]`, 'לקוח החלטות ' + RUN); await page.click(`#decisions [data-decmerge="${NC}"]`)
  await page.waitForFunction(([TX, C]) => S.transactions.get(TX).clientId === C, [TX, C])
  await page.waitForFunction(([NC, C]) => S.clients.get(NC).mergedInto === C && (S.clients.get(C).log || []).some((x) => /הועברו 1 תנועות/.test(x.text)), [NC, C], { timeout: 15000 }).catch(() => {})
  assert(await page.evaluate(([NC, C]) => S.clients.get(NC).mergedInto === C && (S.clients.get(C).log || []).some((x) => /הועברו 1 תנועות/.test(x.text)), [NC, C]), 'כרטיס "' + NUM + '" → "העבר את התנועות" → ההוצאה בכרטיס הלקוח + ביומן, והכרטיס יורד מההחלטות')
  await page.click('#decisions [data-decreall="1"]')
  await page.waitForFunction((id) => S.transactions.get(id).splitDecided === 're', T3)
  assert(!(await item('income-noclient')), '"כולן — הר-אל נדל״ן" → אין יותר הכנסות בלי כרטיס בהחלטות')
  await page.click(`#decisions [data-decdelplan="${P1}"]`)
  await page.waitForFunction((id) => S.planned.get(id).deletedAt, P1)
  assert(!(await item('adv-dup')) || !(await item('adv-dup')).ids.includes(P1), '"מחק את הצפי" → הצפי הכפול נמחק (soft)')
  await page.click('#decisions [data-decdone="bank-match"]')
  await page.waitForFunction(() => (S.settings.decisions || {})['bank-match'])
  assert((await item('bank-match')).done, '"✓ הוחלט" → עובר ל"הוחלטו" ונשמר בהגדרות')
  await page.evaluate(() => go('settings')); await page.waitForSelector('#decisions [data-decundo="bank-match"]', { state: 'attached' })
  await page.evaluate(() => document.querySelectorAll('#decisions details').forEach((d) => { d.open = true }))
  await page.click('#decisions [data-decundo="bank-match"]')
  await page.waitForFunction(() => !(S.settings.decisions || {})['bank-match'])
  assert(!(await item('bank-match')).done, 'בהגדרות: "החזר לפתוח"')
  await page.evaluate(() => go('decisions')); await page.waitForSelector('#decisions')
  await page.click('#decisions [data-act="frOpen"]'); await page.waitForFunction(() => S.view.tab === 'settings' && S.frSt !== undefined, null, { timeout: 20000 })
  assert(true, '"בנה את ההתחשבנות" → הגדרות ← ההתחשבנות המתוקנת')
  const gate = (await ctx.cookies()).filter((k) => k.name !== 'harel_crm_user')
  const ctx2 = await b.newContext({ viewport: { width: 390, height: 844 } }); await ctx2.addCookies([...gate, { name: 'harel_crm_user', value: cookie('hadas', 'admin', 'הדס'), url: BASE }])
  const p2 = await ctx2.newPage(); await p2.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'hadas', label: 'הדס' })) })
  await p2.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await p2.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await p2.evaluate(() => go('day')); await p2.waitForTimeout(500)
  assert(!(await p2.$('#decisions')), 'עובדת אחרת לא רואה את ההחלטות של דן'); await ctx2.close()
  await page.evaluate(() => go('decisions')); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await page.evaluate(async ([tx, P1, C]) => { for (const id of tx) await write('transactions/' + id, { deletedAt: stamp() }, 'update').catch(() => {}); for (const id of ['numtx', 'noclient2']) await write('transactions/e2edc-' + id + '-' + C.split('-').pop(), { deletedAt: stamp() }, 'update').catch(() => {}); await write('planned/' + P1, { deletedAt: stamp() }, 'update').catch(() => {}); await write('clients/' + C, { deletedAt: stamp() }, 'update').catch(() => {}) }, [[T1, T2, A1], P1, C]).catch(() => {})
  await b.close()
}
