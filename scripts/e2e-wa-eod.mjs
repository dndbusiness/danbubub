/**
 * 🌙 סיכום סוף יום בוואטסאפ (דן 9/12). Green-API מדומה על 127.0.0.1:4597 (השרת כמו ב-e2e-wa-green; JOBS_SECRET; crm_mode=live זמני).
 * נתוני יום סינתטיים → wa_eod בשעה שנקבעה → חלק 1 לדן ולניסים · ריצה נוספת לפני 10 דק׳ — כלום · "המשך" → החלק הבא מיד · 10 דק׳ בלי תגובה → הבא לבד ·
 * החלקים: משימות (שלך + צוות) · בוצע · מכירות ושיווק (לידים, שיחות, קמפיין, נסגרו, גלגל, אישור עקרוני, משמרת עד 9 שעות) · כספים · תעדוף ·
 * תשובה "2 / 1: שלבים / + ניסים: משימה" → מחר, בסדר, הערה, משימה חדשה + אישור · "שלח לי עכשיו" מהמסך. נתונים סינתטיים; נמחק בסוף.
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
const T = String(Date.now()).slice(-6), PD = '0537' + T, PN = '0536' + T, PH = '0538' + T, X = (k) => 'e2eeod' + k + '-' + RUN
const sentTo = (p) => got.filter((g) => /sendMessage/.test(g.u) && g.body.chatId === '972' + p.slice(1) + '@c.us').map((g) => g.body.message)
let HN = 0
const job = () => fetch(BASE + '/api/jobs/wa_eod', { method: 'POST', headers: { 'x-jobs-secret': env.JOBS_SECRET || '' } }).then((r) => r.json())
const hook = (p, name, text) => fetch(BASE + '/api/whatsapp/green?key=' + KEY, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ typeWebhook: 'incomingMessageReceived', instanceData: { idInstance: INST, wid: '972502258371@c.us' },
  timestamp: Math.floor(Date.now() / 1000), idMessage: 'WIN' + p + RUN + '-' + (++HN), senderData: { chatId: '972' + p.slice(1) + '@c.us', chatName: name, sender: '972' + p.slice(1) + '@c.us', senderName: name }, messageData: { typeMessage: 'textMessage', textMessageData: { textMessage: text } } }) }).then((r) => r.json())

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const [mode0] = await sql`select value from settings where key = 'crm_mode'`
const parts = (p) => got.filter((g) => /sendMessage/.test(g.u) && g.body.chatId === '972' + p.slice(1) + '@c.us').map((g) => g.body.message).filter((m) => /\(\d\/5\)/.test(m))
const lastTo = (p) => got.filter((g) => /sendMessage/.test(g.u) && g.body.chatId === '972' + p.slice(1) + '@c.us').map((g) => g.body.message).pop() || ''
const IDS = { tasks: ['t1', 't2', 't3', 't4', 'tn', 'h1', 'h2', 'h3'].map(X), client: X('c'), client2: X('c2'), lead: X('l'), att: X('a') }
let saved = null
try {
  await sql`insert into settings (key, value, description) values ('crm_mode', ${sql.json('live')}, 'e2e') on conflict (key) do update set value = excluded.value`
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  saved = await page.evaluate(() => ({ waEod: S.settings.waEod || null, ownerPhone: S.settings.ownerPhone || null, notifyPhones: S.settings.notifyPhones || null, waOffice: S.settings.waOffice || null }))
  /* שאר המשימות הפתוחות של דן במסד המקומי — נשאיר; אנחנו בודקים את שלנו לפי השם */
  await page.evaluate(async ([I, PD, PN, PH]) => {
    const now = stamp(), td = today(), y = addDays(td, -1)
    await write('settings/main', { waEod: { on: true, time: '00:00', to: ['dan', 'nissim', 'hadas'], gapMin: 10, opsTo: [], opsTime: '00:00', opsLatest: '23:59' } /* דן 14/12: המקרה הגרוע — הדס סומנה בסיכום המלא ולא בתפעול; עדיין רק תפעולי */, ownerPhone: PD, notifyPhones: { ...(S.settings.notifyPhones || {}), nissim: PN, hadas: PH }, waOffice: { on: false } }, 'update')
    const T = (i, extra) => write('tasks/' + I.tasks[i], { id: I.tasks[i], status: 'open', priority: 'normal', createdAt: now, division: 'finance', ...extra })
    await T(0, { title: 'EOD להגיש את יוסי למכלול', resp: 'dan', due: y }); await T(1, { title: 'EOD לחזור לכהן', resp: 'dan', due: td }); await T(2, { title: 'EOD שמאות לוי', resp: 'dan' })
    await T(3, { title: 'EOD להתקשר לשמאי', resp: 'nissim', due: td }); await T(4, { title: 'EOD בוצעה היום', resp: 'nissim', status: 'done', doneAt: now, doneBy: 'nissim' })
    await T(5, { title: 'EOD הדס הגשה למכלול', resp: 'hadas', status: 'done', doneAt: now, doneBy: 'hadas' }); await T(6, { title: 'EOD הדס לשלוח תלושים', resp: 'hadas', due: td }); await T(7, { title: 'EOD הדס לבדוק שמאות', resp: 'hadas', due: addDays(td, 3) })
    await write('clients/' + I.client, { id: I.client, name: 'EOD כהן', division: 'finance', status: 'open', stage: 'plan', approval: 'approved', fee: 15000, signDate: td, createdAt: now, updatedAt: now,
      log: [{ at: now, by: 'dan', text: 'שלב: בדיקה ← תוכנית' }], submissions: [{ bank: 'מוריה', status: 'submitted', submittedAt: now }] })
    await write('leads/' + I.lead, { id: I.lead, name: 'EOD ליד', phone: '0535' + I.lead.slice(-6).replace(/\D/g, '1').padStart(6, '1').slice(-6), division: 'finance', stage: 'new', campaign: 'EOD קמפיין', channel: 'EOD ערוץ', createdAt: now, updatedAt: now, log: [],
      calls: [{ id: 'c1', at: now, secs: 90, kind: 'effective', dir: 'out' }, { id: 'c2', at: now, secs: 20, kind: 'pickup', dir: 'out' }] })
    const inAt = new Date(Date.now() - 10.5 * 3600e3).toISOString()
    await write('attendance/' + I.att, { id: I.att, key: 'hadas', label: 'EOD הדס', date: td, in: { at: inAt, place: 'office' }, out: null, lastActive: now })
  }, [IDS, PD, PN, PH])
  await page.waitForFunction((I) => S.clients.has(I.client) && S.leads.has(I.lead) && I.tasks.every((t) => S.tasks.has(t)), IDS, { timeout: 15000 }).catch(async (e) => { console.log(JSON.stringify(await page.evaluate((I) => ({ c: S.clients.has(I.client), l: S.leads.has(I.lead), t: I.tasks.map((t) => S.tasks.has(t)) }), IDS))); throw e })

  step('20:00 (בבדיקה 00:00) → חלק 1 לדן ולניסים')
  const j1 = await job(); assert(j1.detail && j1.detail.started.includes('dan') && j1.detail.started.includes('nissim'), 'הג׳וב: ' + JSON.stringify(j1.detail || j1))
  let pd = parts(PD), pn = parts(PN)
  assert(pd.length === 1 && pn.length === 1 && /^🌙 \*סיכום יום — /.test(pd[0]), 'חלק 1 יצא לשניהם')
  assert(/\*שלך\* — \d+ פתוחות · ⚠️ \d+ באיחור/.test(pd[0]) && /\*ניסים\* — \d+ פתוחות/.test(pd[0]) && pd[0].includes('EOD להתקשר לשמאי'), 'חלק 1: "שלך" + ניסים עם המשימה שלו')
  assert(/\*שלך\*/.test(pn[0]) && /\*דן\* — /.test(pn[0]), 'אצל ניסים: "שלך" = ניסים, ודן ברשימה')
  await job(); assert(parts(PD).length === 1, 'ריצה שנייה לפני 10 דקות — לא נשלח עוד חלק')

  step('"המשך" → חלק 2 מיד')
  await new Promise((r) => setTimeout(r, 1100)); await hook(PD, 'דן', 'המשך')
  await new Promise((r) => setTimeout(r, 800)); pd = parts(PD)
  assert(pd.length === 2 && /✅ \*מה בוצע היום\*/.test(pd[1]) && /• EOD כהן — בדיקה ← תוכנית/.test(pd[1]) && /• EOD כהן ← מוריה/.test(pd[1]) && /ניסים \d/.test(pd[1]), 'חלק 2: בוצעו (ניסים) · תיק שהתקדם · הוגש')
  assert(parts(PN).length === 1, 'ניסים לא ענה — עדיין חלק 1')

  step('10 דקות בלי תגובה → החלק הבא לבד')
  await sql`update crm_docs set data = jsonb_set(data, '{lastAt}', to_jsonb(${new Date(Date.now() - 11 * 60e3).toISOString()}::text)) where coll = 'waEod' and data->>'phone' in (${PD}, ${PN}) and deleted_at is null`
  await job(); pd = parts(PD); pn = parts(PN)
  assert(pd.length === 3 && pn.length === 2, 'אחרי 10 דקות: דן — 3, ניסים — 2')
  assert(/📣 \*מכירות ושיווק\*/.test(pd[2]) && /• \*EOD קמפיין\* — 1 לידים · 2 שיחות · 1 אפקטיביות/.test(pd[2]) && /• EOD כהן — 15,000 ₪/.test(pd[2]) && /• EOD הדס — \d\d:\d\d–עדיין במשמרת · 9:00 ש׳ \(מקסימום 9\)/.test(pd[2]), 'חלק 3: קמפיין עם שיחות ואפקטיביות · נסגר היום · משמרת 10.5 שעות → 9 (מקסימום)')
  await hook(PD, 'דן', 'המשך'); await new Promise((r) => setTimeout(r, 800)); pd = parts(PD)
  assert(pd.length === 4 && /💰 \*כספים\*/.test(pd[3]) && /\*נחתמו החודש:\* \d+ עסקאות/.test(pd[3]), 'חלק 4: כספים')
  await hook(PD, 'דן', 'הבא'); await new Promise((r) => setTimeout(r, 800)); pd = parts(PD)
  const p5 = pd[4] || ''
  assert(pd.length === 5 && /🗓 \*תעדוף למחר/.test(p5) && /\d+ - EOD להגיש את יוסי למכלול ⚠️/.test(p5) && /שלח את הסדר למחר/.test(p5), 'חלק 5: המשימות שלך ממוספרות ("N - כותרת")')

  step('התשובה: סדר + שלבי ביצוע + משימה חדשה לניסים')
  const num = (t) => Number((p5.match(new RegExp('(\\d+) - ' + t)) || [])[1])
  const a = num('EOD לחזור לכהן'), c = num('EOD להגיש את יוסי'), d = num('EOD שמאות לוי')
  await hook(PD, 'דן', a + '\n' + c + ': קודם לאסוף תלושים\n' + d + '\n+ ניסים: EOD להתקשר לכהן')
  await page.waitForFunction(([t0, t1]) => S.tasks.get(t0).dayOrder === 2 && S.tasks.get(t1).dayOrder === 1, [IDS.tasks[0], IDS.tasks[1]], { timeout: 15000 })
  const r = await page.evaluate((I) => { const g = (i) => S.tasks.get(I.tasks[i]); const nt = live(S.tasks).find((t) => t.title === 'EOD להתקשר לכהן');
    return { o: [g(1).dayOrder, g(0).dayOrder, g(2).dayOrder], due: g(0).due, od: g(0).orderDay, note: g(0).notes || '', nt: nt && { resp: nt.resp, due: nt.due, id: nt.id }, tm: addDays(today(), 1) } }, IDS)
  assert(r.o.join() === '1,2,3' && r.due === r.tm && r.od === r.tm, 'הסדר נשמר: 1 / 2 / 3 למחר')
  assert(/📝 קודם לאסוף תלושים/.test(r.note), 'שלבי ביצוע נוספו למשימה')
  assert(r.nt && r.nt.resp === 'nissim' && r.nt.due === r.tm, 'משימה חדשה לניסים למחר')
  IDS.tasks.push(r.nt.id)
  await new Promise((x) => setTimeout(x, 500))
  assert(/^✅ \*סדר העדיפויות למחר\*\n1\. EOD לחזור לכהן\n2\. EOD להגיש את יוסי למכלול/.test(lastTo(PD)) && /➕ \*משימות חדשות\*\n• ניסים: EOD להתקשר לכהן/.test(lastTo(PD)), 'אישור בוואטסאפ: הסדר + המשימה החדשה')

  step('🛠 הדס — סגירת יום תפעולית: "מתי נסכם?" → שעה → תזכורת → 2 חלקים → דיווח → עותק לדן')
  const toH = () => got.filter((g) => /sendMessage/.test(g.u) && g.body.chatId === '972' + PH.slice(1) + '@c.us').map((g) => g.body.message)
  assert(/מתי נסכם\?/.test(toH()[0] || '') && /עד 23:59 הכי מאוחר/.test(toH()[0]), 'ב-17:30 (בבדיקה 00:00): "מתי נסכם?" להדס')
  assert(!toH().some((m) => /מכירות ושיווק|כספים|יתרה בבנק|₪/.test(m)), 'דן 14/12: הדס סומנה גם בסיכום המלא — ולא קיבלה אותו (בלי שיווק, בלי כספים, בלי ₪)')
  await hook(PH, 'הדס', 'בעוד חצי שעה'); await new Promise((x) => setTimeout(x, 800))
  assert(/^👍 נסכם ב-\*\d\d:\d\d\*\. אזכיר לך 10 דקות לפני\.$/.test(toH().pop()), 'תשובה "בעוד חצי שעה" → "נסכם ב-…, אזכיר 10 דקות לפני"')
  const hhmm = (ms) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(Date.now() + ms))
  await sql`update crm_docs set data = jsonb_set(data, '{at}', to_jsonb(${hhmm(5 * 60e3)}::text)) where coll = 'waEod' and data->>'phone' = ${PH} and deleted_at is null`
  await job(); assert(/^⏰ \*תזכורת:\*/.test(toH().pop()), '10 דקות לפני השעה → תזכורת')
  await sql`update crm_docs set data = jsonb_set(data, '{at}', to_jsonb(${hhmm(-60e3)}::text)) where coll = 'waEod' and data->>'phone' = ${PH} and deleted_at is null`
  await job(); let h1 = toH().pop()
  assert(/סגירת יום — /.test(h1) && /\(1\/2\)/.test(h1) && /✅ \*מה בוצע היום\* \(1\)\n• EOD הדס הגשה למכלול/.test(h1) && /⏳ \*לא נעשה מהיום\* \(1\)\n• EOD הדס לשלוח תלושים/.test(h1), 'בשעה: חלק 1/2 — מה בוצע / לא נעשה')
  assert(!toH().some((m) => /לידים|קמפיין|💰|₪|מצב החשבון/.test(m)), 'בלי שיווק ובלי כספים')
  await hook(PH, 'הדס', 'המשך'); await new Promise((x) => setTimeout(x, 800)); const h2 = toH().pop()
  assert(/\(2\/2\)/.test(h2) && /`3 בוצע`/.test(h2), 'חלק 2/2: דיווח וסדר למחר')
  const hn = (t) => Number((h2.match(new RegExp('(\\d+) - ' + t)) || [])[1])
  await hook(PH, 'הדס', hn('EOD הדס לשלוח תלושים') + ' בוצע\n' + hn('EOD הדס לבדוק שמאות') + '\n+ ניסים: EOD לבדוק מול הבנק\n+ דן: EOD לאשר תוכנית')
  await page.waitForFunction(([a, c]) => S.tasks.get(a).status === 'done' && S.tasks.get(c).dayOrder === 1, [IDS.tasks[6], IDS.tasks[7]], { timeout: 15000 })
  assert(true, '"N בוצע" → המשימה נסגרה · השנייה — ראשונה למחר')
  await new Promise((x) => setTimeout(x, 500))
  assert(/^✔️ \*סומנו כבוצעו\*\n• EOD הדס לשלוח תלושים/.test(toH().pop()), 'אישור להדס')
  assert(/^📋 \*סגירת יום — .+\*\n\n✔️ \*סומנו כבוצעו\*/.test(lastTo(PD)), 'הדיווח של הדס — גם לדן')
  const nt = await page.evaluate(() => ({ n: live(S.tasks).find((t) => t.title === 'EOD לבדוק מול הבנק'), d: live(S.tasks).find((t) => t.title === 'EOD לאשר תוכנית') }))
  assert(nt.n && nt.n.resp === 'nissim' && nt.d && nt.d.resp === 'dan', 'הדס הכניסה משימות: לניסים ולדן'); IDS.tasks.push(nt.n.id, nt.d.id)
  assert(/^📌 \*משימה חדשה מ.+\* — למחר\nEOD לבדוק מול הבנק/.test(lastTo(PN)), 'ניסים קיבל הודעה על המשימה')
  assert(/• ניסים: EOD לבדוק מול הבנק/.test(lastTo(PD)) && /• דן: EOD לאשר תוכנית/.test(lastTo(PD)), 'בעותק לדן — שתי המשימות החדשות')

  step('אחרי השעה האחרונה — לא שואלים את הדס בלילה')
  const nH = toH().length
  await page.evaluate(async () => { await write('settings/main', { waEod: { ...S.settings.waEod, opsTime: '00:00', opsLatest: '00:01' } }, 'update') })
  await sql`update crm_docs set deleted_at = now() where coll = 'waEod' and data->>'phone' = ${PH} and deleted_at is null`
  const jl = await job(); assert(toH().length === nH && /מחר/.test(String((jl.detail.skipped || {}).hadas || '')), 'אחרי 00:01: לא נשלח ("' + (jl.detail.skipped || {}).hadas + '")')
  await page.evaluate(async () => { await write('settings/main', { waEod: { ...S.settings.waEod, opsLatest: '23:59' } }, 'update') })

  step('במערכת: הגדרות ← 🌙 · "שלח לי עכשיו"')
  await page.evaluate(() => { S.f.waTab = 'office'; go('wa') }); await page.waitForSelector('#eodCard')
  assert(/פעיל · כל יום ב-00:00/.test(await page.textContent('#eodCard')) && /סגירת יום תפעולית/.test(await page.textContent('#eodCard')), 'כרטיס 🌙 במסך מנהל המשרד + הגרסה התפעולית')
  assert(await page.inputValue('[data-eodphone="hadas"]') === PH, 'נייד לכל מקבל בכרטיס (הדס)')
  const PH2 = '0539' + T; await page.fill('[data-eodphone="hadas"]', PH2); await page.dispatchEvent('[data-eodphone="hadas"]', 'change')
  await page.waitForFunction((p) => (S.settings.notifyPhones || {}).hadas === p, PH2, { timeout: 10000 }); assert(true, 'שינוי הנייד נשמר בהגדרות')
  const api = await page.evaluate(() => fetch('/api/crm/whatsapp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'eodNow' }) }).then((x) => x.json()))
  assert(api.ok && api.started.join() === 'dan' && parts(PN).length === 2, '"שלח לי עכשיו" — רק לי (דן): ' + JSON.stringify(api))
  await page.click('[data-act="eodNow"]'); await page.waitForFunction(() => /חלק 1 נשלח אליך/.test(document.body.textContent), null, { timeout: 20000 })
  assert(true, 'הכפתור במסך: "חלק 1 נשלח אליך בוואטסאפ"')
  await page.setViewportSize({ width: 390, height: 860 }); await page.evaluate(() => render()); await page.waitForTimeout(300)
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(ov <= 1, 'ב-390px אין גלילה לרוחב (' + ov + ')')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\n🌙 סיכום סוף יום — הכל עבר ✓')
} finally {
  await page.evaluate(async ([I, saved, phones]) => {
    for (const t of I.tasks) await write('tasks/' + t, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const [c, id] of [['clients', I.client], ['leads', I.lead], ['attendance', I.att]]) await write(c + '/' + id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const m of live(S.waMsgs).filter((m) => phones.includes(m.phone))) await write('waMsgs/' + m.id, { deletedAt: stamp() }, 'update').catch(() => {})
    if (saved) await write('settings/main', saved, 'update').catch(() => {}) }, [IDS, saved, [PD, PN, PH]]).catch((e) => console.error('ניקוי:', e.message))
  await sql`update crm_docs set deleted_at = now() where coll in ('waEod', 'waChats') and (data->>'phone' in (${PD}, ${PN}, ${PH}) or doc_id in (${PD}, ${PN}, ${PH}))`.catch(() => {})
  await sql`update settings set value = ${sql.json(mode0 ? mode0.value : 'mirror')} where key = 'crm_mode'`.catch((e) => console.error('crm_mode:', e.message))
  await sql.end(); await b.close(); mock.close()
}
