/**
 * 🔥 חימום לידים בוואטסאפ (דן 2/12). Green-API מדומה על 127.0.0.1:4597 (השרת כמו ב-e2e-wa-green).
 * לידים ← 🔥 חימום: הגדרות הרצף (הפעלה, אחראי) → מועמדים (בלי תזוזה 14 יום) → הכנס לחימום → הג'וב wa_warm שולח הודעה 1 (שם + "הסר") →
 * ריצה שנייה — לא שולח שוב · הליד עונה → נעצר + משימה לאחראי + "ענו — לחזור" · "הסר" → לא שולחים יותר.
 * מצב live זמני במסד המקומי (הג'וב לא רץ בשכפול). נתונים סינתטיים; נמחק בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import http from 'node:http'
import postgres from 'postgres'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000', KEY = 'e2e-green-key', INST = 7107665937
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const sql = postgres(process.env.DATABASE_URL || env.DATABASE_URL, { max: 1, onnotice: () => {} })
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const got = [], RUN = Date.now().toString(36)
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { got.push({ u: req.url, body: b ? JSON.parse(b) : null }); res.setHeader('content-type', 'application/json')
  if (/sendMessage/.test(req.url)) return res.end(JSON.stringify({ idMessage: 'GW' + RUN + '-' + got.length }))
  if (/getStateInstance/.test(req.url)) return res.end(JSON.stringify({ stateInstance: 'authorized' }))
  if (/getSettings|getWaSettings/.test(req.url)) return res.end('{}')
  res.end('{}') }) })
await new Promise((ok) => mock.listen(4597, '127.0.0.1', ok))
const T = String(Date.now()).slice(-6), L1 = 'e2ewarm1-' + RUN, L2 = 'e2ewarm2-' + RUN, P1 = '0538' + T, P2 = '0539' + T
const sentTo = (p) => got.filter((g) => /sendMessage/.test(g.u) && g.body.chatId === '972' + p.slice(1) + '@c.us').map((g) => g.body.message)
const job = () => fetch(BASE + '/api/jobs/wa_warm', { method: 'POST', headers: { 'x-jobs-secret': env.JOBS_SECRET || '' } }).then((r) => r.json())
const hook = (p, name, text) => fetch(BASE + '/api/whatsapp/green?key=' + KEY, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ typeWebhook: 'incomingMessageReceived', instanceData: { idInstance: INST, wid: '972502258371@c.us' },
  timestamp: Math.floor(Date.now() / 1000), idMessage: 'WIN' + p + RUN, senderData: { chatId: '972' + p.slice(1) + '@c.us', chatName: name, sender: '972' + p.slice(1) + '@c.us', senderName: name }, messageData: { typeMessage: 'textMessage', textMessageData: { textMessage: text } } }) }).then((r) => r.json())

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const [mode0] = await sql`select value from settings where key = 'crm_mode'`
let saved = null, OWN = null
try {
  await sql`insert into settings (key, value, description) values ('crm_mode', ${sql.json('live')}, 'e2e') on conflict (key) do update set value = excluded.value`
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  /* שעות השקט ללקוחות (דן 14/12) כבויות בבדיקה הזו — היא בודקת הודעות אוטומטיות בכל שעה; שעות השקט עצמן: e2e-wa-quiet.mjs */
  await page.evaluate(() => write('settings/main', { waQuiet: { from: '00:00', to: '00:00' }, waApproval: false /* דן 17/12: באישור — נבדק ב-e2e-wa-approve */ }, 'update'))
  saved = await page.evaluate(() => ({ waRamp: S.settings.waRamp || null, warm: S.settings.warm || null, waBot: S.settings.waBot || null }))
  await page.evaluate(async ([L1, L2, P1, P2]) => {
    const old = new Date(Date.now() - 20 * 864e5).toISOString()
    await write('settings/main', { waRamp: { on: false }, warm: null, waBot: { docType: false, ack: false, leadBot: false, cmds: true, hours: { days: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, ['00:00', '23:59']])) } } }, 'update')
    await write('leads/' + L1, { id: L1, name: 'מיכאל חימום', phone: P1, division: 'finance', stage: 'noanswer', tries: 3, createdAt: old, updatedAt: old, log: [] })
    await write('leads/' + L2, { id: L2, name: 'רינה חימום', phone: P2, division: 'finance', stage: 'thinking', createdAt: old, updatedAt: old, log: [] })
    S.division = 'finance' }, [L1, L2, P1, P2])
  await page.waitForFunction(([a, c]) => S.leads.has(a) && S.leads.has(c), [L1, L2])

  step('לידים ← 🔥 חימום: הגדרות הרצף')
  await page.evaluate(() => { S.f.leadView = 'warm'; go('leads') }); await page.waitForSelector('#warmCfg')
  await page.click('#warmCfg summary'); await page.check('[data-warmon]'); await page.waitForFunction(() => S.settings.warm && S.settings.warm.on === true, null, { timeout: 10000 })
  OWN = await page.evaluate(() => [...document.querySelectorAll('[data-warmowner] option')].map((o) => o.value).filter(Boolean).find((v) => v === 'nissim') || [...document.querySelectorAll('[data-warmowner] option')].map((o) => o.value).filter(Boolean)[0])
  await page.selectOption('[data-warmowner]', OWN); await page.waitForFunction((o) => S.settings.warm.owner === o, OWN, { timeout: 10000 })
  assert(await page.evaluate(() => S.settings.warm.steps.length === 4), 'הרצף פעיל · אחראי ' + OWN + ' · 4 הודעות ברירת מחדל')

  step('מועמדים → הכנס לחימום')
  await page.waitForSelector('[data-warmsel="' + L1 + '"]'); await page.check('[data-warmsel="' + L1 + '"]'); await page.check('[data-warmsel="' + L2 + '"]'); await page.click('[data-warmgo]')
  await page.waitForFunction(([a, c]) => S.leads.get(a).warm && S.leads.get(a).warm.on && S.leads.get(c).warm && S.leads.get(c).warm.on, [L1, L2], { timeout: 10000 })
  assert(await page.evaluate(([a, o]) => S.leads.get(a).resp === o, [L1, OWN]), 'נכנסו לחימום · הליד בלי אחראי → האחראי על החימום')

  step('הג׳וב: הודעה 1 לכל אחד, פעם אחת')
  const j1 = await job(); assert(j1.rowsTouched >= 2 || (j1.detail && j1.detail.sent >= 2), 'הג׳וב רץ: ' + JSON.stringify(j1.detail || j1))
  const m1 = sentTo(P1)
  assert(m1.length === 1 && /^היי מיכאל 👋 כאן הר-אל פתרונות מימון/.test(m1[0]) && /להסרה השב\/י "הסר"$/.test(m1[0]), 'נשלח: ' + (m1[0] || '').replace(/\n/g, ' / '))
  await page.waitForFunction((a) => S.leads.get(a).warm.step === 1 && S.leads.get(a).warm.nextAt > today(), L1, { timeout: 10000 }); assert(true, 'הבאה בעוד 3 ימים')
  await job(); assert(sentTo(P1).length === 1 && sentTo(P2).length === 1, 'ריצה שנייה — לא שולח שוב')

  step('הליד עונה → נעצר + משימה לניסים · "הסר" → הסרה')
  await new Promise((r) => setTimeout(r, 1100))
  await hook(P1, 'מיכאל', 'כן, עדיין מעוניין')
  await page.waitForFunction((a) => S.leads.get(a).warm.on === false && S.leads.get(a).warm.stopWhy === 'replied', L1, { timeout: 15000 })
  const t = await page.evaluate((a) => { const x = live(S.tasks).find((k) => k.leadId === a && k.ruleKey === 'warm-reply:' + a); return x && { resp: x.resp, title: x.title, pr: x.priority } }, L1)
  assert(t && t.resp === OWN && /ענה "כן" — ליד A שעבר חימום/.test(t.title) && await page.evaluate((a) => S.leads.get(a).waCat === "hot", L1) && t.pr === 'high', 'משימה: ' + JSON.stringify(t))
  await hook(P2, 'רינה', 'הסר'); await page.waitForFunction((c) => S.leads.get(c).waOptOut === true && S.leads.get(c).warm.stopWhy === 'optout', L2, { timeout: 15000 }); assert(true, '"הסר" → לא שולחים יותר')
  await page.evaluate(() => render()); await page.waitForFunction((n) => document.querySelector('main').textContent.includes('ענו — לחזור אליהם') && document.querySelector('main').textContent.includes(n), 'מיכאל חימום')
  assert(true, 'במסך: "ענו — לחזור אליהם"')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nחימום לידים בוואטסאפ — הכל עבר ✓')
} finally {
  await page.evaluate(async ([L1, L2, saved, phones]) => {
    for (const l of [L1, L2]) await write('leads/' + l, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const t of live(S.tasks).filter((t) => [L1, L2].includes(t.leadId))) await write('tasks/' + t.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const m of live(S.waMsgs).filter((m) => phones.includes(m.phone))) await write('waMsgs/' + m.id, { deletedAt: stamp() }, 'update').catch(() => {})
    if (saved) await write('settings/main', saved, 'update').catch(() => {}) }, [L1, L2, saved, [P1, P2]]).catch((e) => console.error('ניקוי:', e.message))
  await sql`update settings set value = ${sql.json(mode0 ? mode0.value : 'mirror')} where key = 'crm_mode'`.catch((e) => console.error('crm_mode:', e.message))
  await sql.end(); await b.close(); mock.close()
}
