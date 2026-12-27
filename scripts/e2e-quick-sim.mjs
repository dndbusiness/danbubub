/**
 * 🧮 סימולטור הלוואה מהירה (דן 26/12, הדוגמה שלו; הקנבס PhoneSim) — מאחורי המתג "🎨 מראה חדש". נתונים סינתטיים בלבד.
 * כבוי = אין · כרטיס ליד "פרטית" → 50,000 · 96 חודשים · 9% · BTB 8% + מע״מ → 54,720 · 801.66 · שכ״ט 10% + מע״מ = 5,900 → ביד 44,100
 * שכ״ט לא משנה את ההחזר · עד 96 · אחוז מההסכם של הליד · הודעה ללקוח → העתקה בלבד (לא נשלח, לא נשמר) · 390 / 768 / 1280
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
const open = async (k, r, l) => { const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem', permissions: ['clipboard-read', 'clipboard-write'] }); await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(k, r, l), url: BASE }])
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.addInitScript(([k, l]) => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: k, label: l })) }, [k, l])
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 }); return { page, errs } }
const P = 'e2eqls-', ids = []
let dan, look0
const setLook = async (l) => { await dan.page.evaluate((l) => write('settings/main', { newLook: l }, 'update'), l); await dan.page.waitForFunction((l) => (S.settings.newLook || 'off') === l, l, { timeout: 15000 }) }
const lead = async (k, open = true) => { await dan.page.evaluate(([id, open]) => { S.f.ql = {}; S.f.qlOpen = open ? id : null; go('lead', id) }, [P + k + '-' + RUN, open]); await dan.page.waitForTimeout(700) }
const txt = (id) => dan.page.evaluate((id) => document.getElementById(id)?.textContent || '', id)
const type = async (k, v) => { await dan.page.fill('[data-qlsim="' + k + '"]', String(v)); await dan.page.waitForTimeout(200) }
try {
  dan = await open('dan', 'owner', 'דן')
  look0 = await dan.page.evaluate(() => S.settings.newLook || 'off')
  await dan.page.evaluate(async ([P, RUN]) => {
    const W = (k, x) => write('leads/' + P + k + '-' + RUN, { id: P + k + '-' + RUN, createdAt: stamp(), division: 'finance', source: 'manual', stage: 'followup', log: [], ...x }, 'set')
    await W('pv', { name: 'דורון בדיקה Test', phone: '0500000951', ctype: 'פרטית', amount: 50000 })
    await W('ag', { name: 'בדיקת הסכם', phone: '0500000952', ctype: 'פרטית', amount: 80000, signSnap: { env1: { amount: 80000, feeMode: 'pct', feePct: 12, at: '2026-12-20T10:00:00Z' } } })
    await W('car', { name: 'בדיקת רכב', phone: '0500000953', ctype: 'רכב', amount: 90000 })
    /* דן 27/12: גם בכרטיס לקוח — לקוח פרטית מליד עם הסכם, לקוח פרטית בלי ליד (הסכום מ"הכר את הלקוח"), לקוח משכנתא */
    const C = (k, x) => write('clients/' + P + k + '-' + RUN, { id: P + k + '-' + RUN, createdAt: stamp(), division: 'finance', status: 'open', stage: 'signed_collecting_docs', log: [], ...x }, 'set')
    await C('cl', { name: 'בדיקת לקוח מליד', proc: { type: 'private' }, leadId: P + 'ag-' + RUN })
    await C('cn', { name: 'בדיקת לקוח בלי ליד Test', proc: { type: 'private' } })
    await write('intakes/' + P + 'cn-' + RUN, { id: P + 'cn-' + RUN, clientId: P + 'cn-' + RUN, request: { amount: 50000 } }, 'set')
    await C('cm', { name: 'בדיקת לקוח משכנתא', product: 'mortgage' })
    await new Promise((r) => setTimeout(r, 1500))
  }, [P, RUN])
  ids.push(...['pv', 'ag', 'car'].map((k) => 'leads/' + P + k + '-' + RUN), ...['cl', 'cn', 'cm'].map((k) => 'clients/' + P + k + '-' + RUN), 'intakes/' + P + 'cn-' + RUN)
  ok(true, 'נתונים סינתטיים: ליד פרטית 50,000, ליד פרטית עם הסכם 12%, ליד רכב')
  const snapOf = () => Promise.all(ids.map((p) => dan.page.evaluate((p) => { const [c, i] = p.split('/'); return JSON.stringify(S[c].get(i)) }, p))).then(JSON.stringify)
  const snap0 = await snapOf()
  await setLook('off'); await lead('pv')
  ok(await dan.page.evaluate(() => !document.getElementById('qlSim')), 'מתג כבוי: אין סימולטור — כרטיס הליד כמו קודם')
  await setLook('dan'); await lead('car')
  ok(await dan.page.evaluate(() => !document.getElementById('qlSim')), 'ליד רכב — אין סימולטור (רק הלוואה מהירה)')
  await lead('pv', false)
  ok(await dan.page.evaluate(() => { const d = document.getElementById('qlSim'); return !!d && !d.open }), 'ליד פרטית — "🧮 סימולטור הלוואה מהירה", סגור עד שפותחים')
  await dan.page.click('#qlSim > summary'); await dan.page.waitForTimeout(300); await dan.page.evaluate(() => render()); await dan.page.waitForTimeout(400)
  ok(await dan.page.evaluate(() => document.getElementById('qlSim').open), 'לחיצה פותחת — ונשאר פתוח גם כשהמסך מתעדכן')
  await lead('pv')
  ok(await txt('qlHand') === '44,100 ₪' && await txt('qlMonthly') === '801.66 ₪' && await txt('qlGross') === '54,720 ₪', 'הדוגמה של דן: ביד 44,100 · החזר חודשי 801.66 · סכום מלא 54,720 (96 חודשים, 9%, BTB 8% + מע״מ, שכ״ט 10% + מע״מ)')
  await type('feePct', 15)
  ok(await txt('qlHand') === '41,150 ₪' && await txt('qlMonthly') === '801.66 ₪', 'שכ״ט 15% — רק "ביד" יורד (41,150); ההחזר לא משתנה')
  await type('feePct', 10); await dan.page.click('[data-act="qlStep"][data-qlstep="-12"]'); await dan.page.waitForTimeout(500)
  ok(await txt('qlMonthly') === '880.39 ₪' && await dan.page.evaluate(() => document.querySelector('.qltbl tr.on td')?.textContent === '84'), '"−" → 84 חודשים: 880.39, מסומן בטבלת הפריסה')
  await type('months', 200)
  ok(await dan.page.evaluate(() => /96 חודשים/.test(document.getElementById('qlOut').textContent)) && await txt('qlMonthly') === '801.66 ₪', 'עד 96 חודשים')
  await type('months', 96); await type('feePct', 90)
  ok(await dan.page.evaluate(() => /שכר הטרחה גבוה מסכום ההלוואה/.test(document.querySelector('.qlwarn')?.textContent || '')), 'שכ״ט מעל הסכום — אזהרה')
  await type('feePct', 10)
  const msg = await txt('qlMsg')
  ok(/^היי דורון,/.test(msg) && /תקופה: 8 שנים \(96 חודשים\)/.test(msg) && /ריבית קבועה: 9% לשנה/.test(msg) && /עמלת הקמה: 8% ומע״מ, 4,720 ₪/.test(msg) && /החזר חודשי, קרן וריבית: 801.66 ₪/.test(msg) && /אחריו נשאר לך ביד: 44,100 ₪/.test(msg), 'ההודעה ללקוח — לפי הדוגמה של דן')
  await dan.page.click('[data-act="qlCopy"]'); await dan.page.waitForTimeout(400)
  ok((await dan.page.evaluate(() => navigator.clipboard.readText())) === msg, '"העתקה" — ההודעה בלוח, לא נשלחה ולא נשמרה')
  await lead('ag')
  ok(await dan.page.evaluate(() => document.querySelector('[data-qlsim="feePct"]').value === '12' && /מההסכם של הליד/.test(document.getElementById('qlOut').textContent)) && await txt('qlHand') === '68,672 ₪', 'אחוז שכבר בהסכם של הליד — מופיע לבד (12% → ביד 68,672)')
  const client = async (k) => { await dan.page.evaluate((id) => { S.f.ql = {}; S.f.qlOpen = id; go('client', id.replace(/^c:/, '')) }, 'c:' + P + k + '-' + RUN); await dan.page.waitForTimeout(700) }
  await client('cm')
  ok(await dan.page.evaluate(() => !document.getElementById('qlSim')), 'כרטיס לקוח משכנתא — אין סימולטור')
  await dan.page.evaluate(([id, lid]) => { S.f.ql = {}; S.f.qlOpen = lid; go('client', id) }, [P + 'cl-' + RUN, P + 'ag-' + RUN]); await dan.page.waitForTimeout(700)
  ok(await dan.page.evaluate(() => !!document.getElementById('qlSim') && document.querySelector('[data-qlsim="feePct"]').value === '12') && await txt('qlHand') === '68,672 ₪', 'דן 27/12: כרטיס לקוח "פרטית" מליד — אותו סימולטור, הסכום והאחוז מהליד וההסכם')
  await client('cn')
  ok(await dan.page.evaluate(() => !!document.getElementById('qlSim') && document.querySelector('[data-qlsim="loan"]').value === '50000') && await txt('qlHand') === '44,100 ₪' && await txt('qlMonthly') === '801.66 ₪', 'כרטיס לקוח "פרטית" בלי ליד — הסכום מ"הכר את הלקוח", אותו חישוב (44,100 · 801.66)')
  await type('feePct', 15)
  ok(await txt('qlHand') === '41,150 ₪', 'בכרטיס הלקוח — שינוי שכ״ט מתעדכן מיד')
  await dan.page.click('[data-act="qlStep"][data-qlstep="-12"]'); await dan.page.waitForTimeout(400)
  ok(await txt('qlMonthly') === '880.39 ₪', 'בכרטיס הלקוח — "−" → 84 חודשים: 880.39')
  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await dan.page.setViewportSize({ width: w, height: h }); await lead('pv')
    ok(await dan.page.evaluate((w) => document.documentElement.scrollWidth <= w + 2 && !!document.getElementById('qlHand'), w), w + 'px — בלי גלילה לרוחב')
    if (SHOTS) { await dan.page.evaluate(() => document.getElementById('qlSim').scrollIntoView()); await dan.page.screenshot({ path: SHOTS + '/qlsim-' + w + '.png' }) }
  }
  ok(snap0 === await snapOf(), 'הסימולטור לא שינה אף ליד (לא נשמר כלום)')
  await setLook('off'); await lead('pv')
  ok(await dan.page.evaluate(() => !document.getElementById('qlSim')), 'כבוי → כמו קודם')
  ok(!dan.errs.length, 'בלי שגיאות ' + dan.errs.join(' | '))
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  if (dan) await dan.page.evaluate(async ([ids, look0]) => { await write('settings/main', { newLook: look0 }, 'update').catch(() => {}); for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {}) }, [ids, look0]).catch(() => {})
  await b.close()
}
console.log(process.exitCode ? '\nנכשל' : '\n✓ הכל עבר')
