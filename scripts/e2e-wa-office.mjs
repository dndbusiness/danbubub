/**
 * וואטסאפ כמנהל המשרד (דן 5/12: "סוף יום וואטסאפ ישאל שאלות לגבי לקוחות, דברים שנשארו פתוחים, והתשובות יישמרו בכרטיס הלקוח —
 * למשל עדכון מניסים על השמאות · גבייה — שואל אותי יום–יומיים לפני / בתחילת שבוע אם יתבצע או לשנות תאריך").
 * Green-API מדומה על 127.0.0.1:4597; השרת כמו ב-e2e-wa-green (GREEN_API_ID_INSTANCE=7107665937 GREEN_API_TOKEN=e2e GREEN_API_HOST=http://127.0.0.1:4597 GREEN_API_WEBHOOK_SECRET=e2e-green-key WA_CLOUD_TOKEN=).
 * הגדרות ← "וואטסאפ — מנהל המשרד": מה יישאל → "שלח לו עכשיו" → איש הצוות מקבל רשימה ממוספרת → עונה "1 השמאות ביום חמישי 10:00 / 2 בוצע" →
 * בכרטיס: "עדכון אחרון מ… בוואטסאפ", המשימה הראשונה הועברה לחמישי, השנייה נסגרה, אישור חוזר · גבייה: "שלח לי עכשיו" → דן עונה תאריך → הצפי בכרטיס עודכן
 * · "תודה" אחר כך — לא נרשם. נתונים סינתטיים; הכל חוזר בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import http from 'node:http'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000', KEY = process.env.GREEN_KEY ?? 'e2e-green-key', INST = 7107665937
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const got = [], RUN = Date.now().toString(36)
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  got.push({ m: req.method, u: req.url, body: b ? JSON.parse(b) : null }); res.setHeader('content-type', 'application/json')
  if (/sendMessage/.test(req.url)) return res.end(JSON.stringify({ idMessage: 'GOFF' + RUN + '-' + got.length }))
  if (/getStateInstance/.test(req.url)) return res.end(JSON.stringify({ stateInstance: 'authorized' }))
  if (/getWaSettings/.test(req.url)) return res.end(JSON.stringify({ phone: '972502258371' }))
  if (/getSettings/.test(req.url)) return res.end(JSON.stringify({ webhookUrl: '' }))
  if (/setSettings/.test(req.url)) return res.end(JSON.stringify({ saveSettings: true }))
  res.statusCode = 404; res.end('{}') }) })
await new Promise((ok) => mock.listen(4597, '127.0.0.1', ok))
const T = () => Math.floor(Date.now() / 1000)
const hook = (body) => fetch(BASE + '/api/whatsapp/green?key=' + encodeURIComponent(KEY), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())
const say = (wa, t, id) => hook({ typeWebhook: 'incomingMessageReceived', instanceData: { idInstance: INST, wid: '972502258371@c.us' }, timestamp: T(), idMessage: id + '-' + RUN,
  senderData: { chatId: wa + '@c.us', chatName: 'צוות', sender: wa + '@c.us', senderName: 'צוות' }, messageData: { typeMessage: 'textMessage', textMessageData: { textMessage: t } } })
const sentTo = (wa) => got.filter((g) => /sendMessage/.test(g.u) && g.body && g.body.chatId === wa + '@c.us').map((g) => g.body.message)
const waitSent = async (wa, re, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const m = sentTo(wa).find((x) => re.test(x)); if (m) return m; await new Promise((r) => setTimeout(r, 300)) } return null }

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const SK = 'e2eo' + RUN, STAFF = '05098' + String(Date.now()).slice(-5), WSTAFF = '972' + STAFF.slice(1), OWNER = '05097' + String(Date.now() + 7).slice(-5), WOWNER = '972' + OWNER.slice(1)
const CA = 'e2eof-a-' + RUN, CB = 'e2eof-b-' + RUN, CC = 'e2eof-c-' + RUN, TA = 'e2eof-ta-' + RUN, TB = 'e2eof-tb-' + RUN
let saved = null
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  /* שעות השקט ללקוחות (דן 14/12) כבויות בבדיקה הזו — היא בודקת הודעות אוטומטיות בכל שעה; שעות השקט עצמן: e2e-wa-quiet.mjs */
  await page.evaluate(() => write('settings/main', { waQuiet: { from: '00:00', to: '00:00' }, waApproval: false /* דן 17/12: באישור — נבדק ב-e2e-wa-approve */ }, 'update'))
  saved = await page.evaluate(() => ({ notifyPhones: S.settings.notifyPhones || {}, ownerPhone: S.settings.ownerPhone || '', waOffice: S.settings.waOffice || null }))
  const D = await page.evaluate(() => ({ t: today(), y: addDays(today(), -1), tm: addDays(today(), 1) }))
  await page.evaluate(async ([SK, STAFF, OWNER, CA, CB, CC, TA, TB, D]) => {
    const base = { createdAt: stamp(), updatedAt: stamp(), division: 'finance', status: 'open', stage: 'submitted', tags: [], log: [] }
    await write('clients/' + CA, { id: CA, name: 'משה שמאותבדיקה', phone: '0543331101', fee: 8000, ...base })
    await write('clients/' + CB, { id: CB, name: 'רונית שליחהבדיקה', phone: '0543331102', fee: 6000, ...base })
    await write('clients/' + CC, { id: CC, name: 'אבי גבייהבדיקה', phone: '0543331103', fee: 10000, expectedPayDate: D.tm, ...base })
    await write('tasks/' + TA, { id: TA, title: 'תיאום שמאי — משה שמאותבדיקה', clientId: CA, resp: SK, due: D.t, status: 'open', priority: 'high', procKey: CA + ':apprPre', createdAt: stamp() })
    await write('tasks/' + TB, { id: TB, title: 'שליחת השמאי', clientId: CB, resp: SK, due: D.y, status: 'open', priority: 'normal', createdAt: stamp() })
    await write('settings/main', { notifyPhones: { ...(S.settings.notifyPhones || {}), [SK]: STAFF }, ownerPhone: OWNER, waOffice: { on: true, eodOn: true, collOn: true, eod: '17:00', coll: '08:30', weekDay: 0 } }, 'update')
  }, [SK, STAFF, OWNER, CA, CB, CC, TA, TB, D])
  await page.waitForFunction(([CC, TB]) => S.clients.has(CC) && S.tasks.has(TB), [CC, TB])

  step('הגדרות ← "וואטסאפ — מנהל המשרד": מה יישאל היום')
  await page.evaluate(() => { S.wo = undefined; go('settings') }); await page.waitForSelector('#waOfficeCard [data-only="' + SK + '"]', { timeout: 20000 })
  const card = await page.locator('#waOfficeCard').innerText()
  assert(card.includes('משה שמאותבדיקה') && card.includes('תיאום שמאי') && card.includes('רונית שליחהבדיקה') && card.includes('אבי גבייהבדיקה'), 'בכרטיס: 2 המשימות של איש הצוות + הגבייה של מחר')

  step('"שלח לו עכשיו" → רשימה ממוספרת בוואטסאפ')
  await page.click('#waOfficeCard [data-only="' + SK + '"]')
  const q = await waitSent(WSTAFF, /סיכום יום/)
  assert(q && /1\. רונית שליחהבדיקה — שליחת השמאי/.test(q) && /2\. משה שמאותבדיקה — תיאום שמאי/.test(q) && /בוצע/.test(q), 'נשלח: 1 — שליחת השמאי (באיחור קודם), 2 — תיאום שמאי')

  step('איש הצוות עונה: "1 בוצע / 2 השמאות ביום חמישי 10:00"')
  await say(WSTAFF, '1 בוצע\n2 השמאות ביום חמישי 10:00', 'r1')
  const ack = await waitSent(WSTAFF, /נשמר בכרטיס/)
  assert(ack && /1 → רונית שליחהבדיקה · המשימה נסגרה/.test(ack) && /2 → משה שמאותבדיקה · ביקור שמאי נקבע ל-\d\d\/\d\d 10:00/.test(ack), 'אישור חוזר: מה נסגר, ומתי השמאי')
  const thu = await page.evaluate(() => { const t = today(), d = new Date(t + 'T12:00:00Z').getUTCDay(); let k = (4 - d + 7) % 7; if (!k) k = 7; return addDays(t, k) })
  await page.waitForFunction(([TA, TB, CA]) => S.tasks.get(TB).status === 'done' && S.tasks.get(TA).status === 'done' && (S.clients.get(CA).log || []).length && live(S.tasks).some((t) => t.procKey === CA + ':apprVisit'), [TA, TB, CA], { timeout: 20000 })
  const st = await page.evaluate(([CA]) => { const v = live(S.tasks).find((t) => t.procKey === CA + ':apprVisit'), c = S.clients.get(CA); return { appr: (c.proc || {}).appr || {}, visit: { due: v.due, time: v.time, title: v.title }, log: c.log[0].text, wu: c.waUpdate } }, [CA])
  assert(st.appr.date === thu && st.appr.time === '10:00', 'בתיק: מועד ביקור השמאי ' + st.appr.date + ' ' + st.appr.time)
  assert(st.visit.due === thu && st.visit.time === '10:00' && /^ביקור שמאי — משה שמאותבדיקה/.test(st.visit.title), 'משימת תיאום השמאי נסגרה ונפתחה "ביקור שמאי" בחמישי 10:00')
  assert(/📲 עדכון אחרון מ.+ בוואטסאפ · \d\d\/\d\d — תיאום שמאי: השמאות ביום חמישי 10:00 \(ביקור שמאי נקבע/.test(st.log) && st.wu && st.wu.text === 'השמאות ביום חמישי 10:00', 'ביומן הלקוח: "' + st.log + '"')
  await page.evaluate((CA) => go('client', CA), CA); await page.waitForTimeout(500)
  assert(/📲 עדכון אחרון בוואטסאפ — .+: השמאות ביום חמישי 10:00/.test(await page.locator('.nexttile').innerText()), 'בכרטיס הלקוח, ליד הצעד הבא: העדכון האחרון בוואטסאפ')

  step('שמאות בכרטיס: שווי שהתקבל → הביקור נסגר + "לוודא שאושרה בקרן" · אושרה → נסגרת · מועד חדש → הביקור זז')
  await page.evaluate(async (CA) => { const c = S.clients.get(CA); await write('clients/' + CA, { proc: { ...(c.proc || {}), type: 'mortgage', step: 'appraisal' } }, 'update') }, CA)
  await page.waitForFunction((CA) => (S.clients.get(CA).proc || {}).step === 'appraisal', CA)
  await page.evaluate((CA) => { S.f.procView = 'appraisal'; go('client', CA) }, CA); await page.waitForSelector('[data-pf="appr.value"]', { timeout: 20000 })
  assert(/משימות שמאות פתוחות: ביקור שמאי אצל/.test(await page.locator('text=משימות שמאות פתוחות').first().innerText()), 'בשלב השמאות: רואים מה פתוח ואצל מי')
  const nd2 = await page.evaluate(() => addDays(today(), 12))
  await page.fill('[data-pf="appr.date"]', nd2); await page.dispatchEvent('[data-pf="appr.date"]', 'change')
  await page.waitForFunction(([CA, nd2]) => (live(S.tasks).find((t) => t.procKey === CA + ':apprVisit' && t.status !== 'done') || {}).due === nd2, [CA, nd2], { timeout: 20000 })
  assert(true, 'מועד חדש בכרטיס → משימת הביקור זזה ל-' + nd2)
  await page.fill('[data-pf="appr.value"]', '2150000'); await page.dispatchEvent('[data-pf="appr.value"]', 'change')
  await page.waitForFunction((CA) => !live(S.tasks).some((t) => t.procKey === CA + ':apprVisit' && t.status !== 'done') && live(S.tasks).some((t) => t.procKey === CA + ':apprFund' && t.status !== 'done'), CA, { timeout: 20000 })
  assert(true, 'שווי שהתקבל → הביקור נסגר, נפתחה "לוודא שהשמאות הגיעה ואושרה בקרן"')
  await page.check('[data-pf="appr.fundOk"]')
  await page.waitForFunction((CA) => !live(S.tasks).some((t) => t.procKey === CA + ':apprFund' && t.status !== 'done'), CA, { timeout: 20000 })
  assert(true, 'אושרה בקרן → המשימה נסגרה')

  step('"תודה" אחר כך — לא נרשם כתשובה')
  const n0 = await page.evaluate((CA) => S.clients.get(CA).log.length, CA)
  await say(WSTAFF, 'תודה', 'r2'); await page.waitForTimeout(2500)
  assert((await page.evaluate((CA) => S.clients.get(CA).log.length, CA)) === n0 && !sentTo(WSTAFF).some((m) => m !== ack && /נשמר בכרטיס/.test(m) && sentTo(WSTAFF).indexOf(m) > sentTo(WSTAFF).indexOf(ack)), 'לא נוסף ליומן, לא נשלח אישור')

  step('גבייה: "שלח לי עכשיו" (מחר–מחרתיים) → דן דוחה לתאריך חדש')
  await page.evaluate(() => { S.wo = undefined; go('settings') }); await page.waitForSelector('#waOfficeCard [data-what="soon"]', { timeout: 20000 })
  await page.click('#waOfficeCard [data-what="soon"]')
  const cq = await waitSent(WOWNER, /גבייה ביומיים הקרובים/)
  const line = cq && cq.split('\n').find((l) => l.includes('אבי גבייהבדיקה')), num = line && line.match(/^(\d+)\./)[1]
  assert(line && /11,800 ₪/.test(line), 'נשלח לדן: ' + line)
  const nd = await page.evaluate(() => addDays(today(), 9)), ndS = nd.slice(8, 10) + '/' + nd.slice(5, 7)
  await say(WOWNER, num + ' דחה ל-' + ndS, 'r3')
  await page.waitForFunction(([CC, nd]) => S.clients.get(CC).expectedPayDate === nd, [CC, nd], { timeout: 20000 })
  const cc = await page.evaluate((CC) => ({ log: S.clients.get(CC).log[0].text, ask: S.clients.get(CC).collAsk }), CC)
  assert(/💰 גבייה — עדכון מ.+ בוואטסאפ/.test(cc.log) && /הצפי עודכן ל-/.test(cc.log) && cc.ask.answered, 'הצפי בכרטיס עודכן ל-' + ndS + ' + ביומן')
  assert(await waitSent(WOWNER, /נשמר בכרטיס/), 'אישור חוזר לדן')
  await page.evaluate(() => { S.wo = undefined; go('settings') }); await page.waitForSelector('#waOfficeCard', { timeout: 20000 }); await page.waitForTimeout(800)
  assert(!(await page.locator('#waOfficeCard').innerText()).match(/מחר–מחרתיים[\s\S]*אבי גבייהבדיקה[\s\S]*נשלח לאחרונה/), 'אחרי הדחייה — לא ברשימת מחר–מחרתיים')
  await page.setViewportSize({ width: 390, height: 900 }); await page.waitForTimeout(300)
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(ov <= 1, 'ב-390px אין גלילה לרוחב (' + ov + ')')
  if (process.env.SHOT) await page.locator('#waOfficeCard').screenshot({ path: process.env.SHOT })
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nוואטסאפ כמנהל המשרד — הכל עבר ✓')
} finally {
  await page.evaluate(async ([ids, saved, phones]) => {
    for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const t of live(S.tasks).filter((t) => ids.some((p) => p.startsWith('clients/') && String(t.procKey || '').startsWith(p.slice(8) + ':')))) await write('tasks/' + t.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const m of live(S.waMsgs || new Map()).filter((m) => phones.includes(m.phone))) await write('waMsgs/' + m.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const ph of phones) await write('waChats/' + ph, { deletedAt: stamp() }, 'update').catch(() => {})
    if (saved) await write('settings/main', saved, 'update').catch(() => {})
  }, [['clients/' + CA, 'clients/' + CB, 'clients/' + CC, 'tasks/' + TA, 'tasks/' + TB], saved, [STAFF, OWNER]]).catch((e) => console.error('ניקוי:', e.message))
  await b.close(); mock.close()
}
