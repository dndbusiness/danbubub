/**
 * 📵 "אין מענה" — הודעת וואטסאפ יומית (דן 8/12: "כל יום 50 וואצפים חימום ללידים הטובים ביותר של אין מענה, מהחדש לישן").
 * Green-API מדומה על 127.0.0.1:4597 (השרת כמו ב-e2e-wa-green). לידים ← 🔥 חימום ← 📵: הפעלה + כמה ביום (2 בבדיקה) → התור: ⭐ אבינועם (גם כשהוא ישן) →
 * ואז מהחדש לישן · רק "אין מענה" (לא "חושב על זה", לא נדל״ן) → "בחר עכשיו" → 2 נבחרו → הג'וב שולח את הנוסח של דן עם השם הפרטי + "הסר" → פעם אחת →
 * ענה → משימה · ריצה נוספת לא בוחרת שוב היום. מצב live זמני במסד המקומי. נתונים סינתטיים; נמחק בסוף. CHROMIUM=<נתיב>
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
const T = String(Date.now()).slice(-6), ID = (k) => 'e2ena' + k + '-' + RUN, PH = (k) => '05' + k + '0' + T.slice(-6)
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
/* A = אבינועם, ישן · B = חדש · C = ישן יותר · D = "חושב על זה" · E = נדל״ן */
const K = ['2', '3', '4', '5', '6'], [LA, LB, LC, LD, LE] = K.map(ID), [PA, PB, PC, PD, PE] = K.map(PH)
let saved = null, others = []
try {
  await sql`insert into settings (key, value, description) values ('crm_mode', ${sql.json('live')}, 'e2e') on conflict (key) do update set value = excluded.value`
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  /* שעות השקט ללקוחות (דן 14/12) כבויות בבדיקה הזו — היא בודקת הודעות אוטומטיות בכל שעה; שעות השקט עצמן: e2e-wa-quiet.mjs */
  await page.evaluate(() => write('settings/main', { waQuiet: { from: '00:00', to: '00:00' }, waApproval: false /* דן 17/12: באישור — נבדק ב-e2e-wa-approve */ }, 'update'))
  saved = await page.evaluate(() => ({ waRamp: S.settings.waRamp || null, warm: S.settings.warm || null, waBot: S.settings.waBot || null, waNa: S.settings.waNa || null }))
  /* לידים אחרים בסטטוס "אין מענה" במסד המקומי — נוציא אותם זמנית מהתור (מסמנים waOptOut) כדי שהבדיקה תהיה על החמישה שלנו */
  others = await page.evaluate(() => live(S.leads).filter((l) => naCand(l)).map((l) => l.id))
  await page.evaluate(async (ids) => { for (const id of ids) await write('leads/' + id, { waOptOut: true }, 'update') }, others)
  await page.evaluate(async ([I, P]) => {
    const d = (k) => new Date(Date.now() - k * 864e5).toISOString()
    await write('settings/main', { waRamp: { on: false }, warm: { on: false }, waNa: null, waBot: { docType: false, ack: false, leadBot: false, cmds: true, hours: { days: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((x) => [x, ['00:00', '23:59']])) } } }, 'update')
    const L = (i, name, extra) => write('leads/' + I[i], { id: I[i], name, phone: P[i], division: 'finance', stage: 'noanswer', tries: 2, log: [], ...extra })
    await L(0, 'אבי אבינועם', { marketer: 'אבינועם', createdAt: d(20), updatedAt: d(20) })
    await L(1, 'בתיה חדשה', { createdAt: d(1), updatedAt: d(1) })
    await L(2, 'גלעד ישן', { createdAt: d(9), updatedAt: d(9) })
    await L(3, 'דוד חושב', { stage: 'thinking', createdAt: d(0), updatedAt: d(0) })
    await L(4, 'הילה נדלן', { division: 'realestate', createdAt: d(0), updatedAt: d(0) })
    S.division = 'finance' }, [[LA, LB, LC, LD, LE], [PA, PB, PC, PD, PE]])
  await page.waitForFunction((I) => I.every((i) => S.leads.has(i)), [LA, LB, LC, LD, LE])

  step('לידים ← 🔥 חימום ← 📵 אין מענה: הפעלה, 2 ביום')
  await page.evaluate(() => { S.f.leadView = 'warm'; go('leads') }); await page.waitForSelector('#naCard')
  await page.fill('[data-dper="na"]', '2'); await page.dispatchEvent('[data-dper="na"]', 'change'); await page.waitForFunction(() => S.settings.waNa && S.settings.waNa.perDay === 2, null, { timeout: 10000 })
  const q = await page.evaluate(() => naQueue().map((l) => l.id))
  assert(q[0] === LA && q[1] === LB && q[2] === LC && !q.includes(LD) && !q.includes(LE), 'התור: ⭐ אבינועם (ישן) → החדש → הישן · בלי "חושב על זה" ובלי נדל״ן')
  const pv = await page.textContent('#naPreview')
  assert(/^היי אבי,\s*השארת אצלנו פנייה בנוגע להלוואה/.test(pv) && /הר-אל פתרונות מימון\s*להסרה השב\/י "הסר"$/.test(pv.trim()), 'תצוגה מקדימה: "היי אבי, השארת אצלנו פנייה…" + הר-אל פתרונות מימון + הסרה')
  await page.check('[data-don="na"]'); await page.waitForFunction(() => S.settings.waNa && S.settings.waNa.on === true, null, { timeout: 10000 })

  step('הבחירה של היום → 2 הראשונים בתור (אוטומטית כשהמנהל בתוך המערכת, או בכפתור)')
  await page.waitForFunction(([a, bb]) => [a, bb].every((i) => S.leads.get(i).warm && S.leads.get(i).warm.seq === 'na'), [LA, LB], { timeout: 15000 }).catch(() => page.click('[data-dgo="na"]'))
  await page.waitForFunction(([a, bb]) => [a, bb].every((i) => S.leads.get(i).warm && S.leads.get(i).warm.seq === 'na' && S.leads.get(i).warm.on), [LA, LB], { timeout: 15000 })
  await page.waitForFunction(() => S.settings.waNa && S.settings.waNa.lastDay === today(), null, { timeout: 15000 })
  assert(await page.evaluate(([c]) => !S.leads.get(c).warm && S.settings.waNa.lastDay === today(), [LC]), 'נבחרו אבינועם והחדש; הישן מחכה למחר · "נבחר היום" נשמר')
  assert(await page.evaluate(() => !document.querySelector('[data-dgo="na"]') || document.querySelector('[data-dgo="na"]').disabled), 'הכפתור כבוי — כבר נבחרו 2 של היום')

  step('הג׳וב שולח את הנוסח של דן — פעם אחת')
  const j1 = await job(); assert(j1.detail && j1.detail.sent >= 2, 'הג׳וב רץ: ' + JSON.stringify(j1.detail || j1))
  const mA = sentTo(PA), mB = sentTo(PB)
  assert(mA.length === 1 && mA[0] === 'היי אבי,\nהשארת אצלנו פנייה בנוגע להלוואה. ניסינו להשיג אותך, אך לא הצלחנו.\nמתי יהיה לך נוח שנחזור אליך לשיחה?\n\nהר-אל פתרונות מימון\n\nלהסרה השב/י "הסר"', 'נשלח לאבי: ' + (mA[0] || '').replace(/\n/g, ' / '))
  assert(mB.length === 1 && /^היי בתיה,/.test(mB[0]), 'נשלח לבתיה: "היי בתיה,…"')
  assert(!sentTo(PC).length && !sentTo(PD).length && !sentTo(PE).length, 'לא נשלח לגלעד (מחר), לא ל"חושב על זה", לא לנדל״ן')
  await job(); assert(sentTo(PA).length === 1 && sentTo(PB).length === 1, 'ריצה שנייה — לא שולח שוב')
  await page.waitForFunction((a) => S.leads.get(a).warm.on === false && S.leads.get(a).warm.stopWhy === 'done' && (S.leads.get(a).log || []).some((e) => /אין מענה" נשלחה/.test(e.text)), LA, { timeout: 15000 })
  assert(true, 'ביומן הליד: "📵 הודעת אין מענה נשלחה בוואטסאפ" · הסתיים (הודעה אחת)')

  step('בתיה עונה (אחרי שההודעה כבר "הסתיימה") → משימה לחזור אליה')
  await new Promise((r) => setTimeout(r, 1100))
  assert(await page.evaluate((bb) => S.leads.get(bb).warm.stopWhy === 'done', LB), 'אחרי השליחה: "נשלחו כל ההודעות" — ותשובה בשבוע הקרוב עדיין פותחת משימה')
  await hook(PB, 'בתיה', 'אפשר מחר ב-10')
  await page.waitForFunction((bb) => S.leads.get(bb).warm.stopWhy === 'replied', LB, { timeout: 15000 })
  const tk = await page.evaluate((bb) => { const x = live(S.tasks).find((k) => k.leadId === bb && k.ruleKey === 'warm-reply:' + bb); return x && x.title }, LB)
  assert(/ענה לחימום/.test(tk || ''), 'משימה: ' + tk)
  await page.evaluate(() => render()); await page.waitForSelector('[data-natoday]')
  assert(/ענה/.test(await page.textContent('#naCard')), 'בכרטיס 📵 — "היום": נשלח / ענה')
  await page.setViewportSize({ width: 390, height: 860 }); await page.evaluate(() => render()); await page.waitForTimeout(300)
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(ov <= 1, 'ב-390px אין גלילה לרוחב (' + ov + ')')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\n📵 אין מענה — הכל עבר ✓')
} finally {
  await page.evaluate(async ([ids, saved, phones, others]) => {
    for (const l of ids) await write('leads/' + l, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const l of others) await write('leads/' + l, { waOptOut: false }, 'update').catch(() => {})
    for (const t of live(S.tasks).filter((t) => ids.includes(t.leadId))) await write('tasks/' + t.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const m of live(S.waMsgs).filter((m) => phones.includes(m.phone))) await write('waMsgs/' + m.id, { deletedAt: stamp() }, 'update').catch(() => {})
    if (saved) await write('settings/main', saved, 'update').catch(() => {}) }, [[LA, LB, LC, LD, LE], saved, [PA, PB, PC, PD, PE], others]).catch((e) => console.error('ניקוי:', e.message))
  await sql`update settings set value = ${sql.json(mode0 ? mode0.value : 'mirror')} where key = 'crm_mode'`.catch((e) => console.error('crm_mode:', e.message))
  await sql.end(); await b.close(); mock.close()
}
