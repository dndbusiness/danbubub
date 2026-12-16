/**
 * וואטסאפ — מסך אחד (דן 5/12: "שיוך לידים, חימום, מסע לקוח, תפעול, ההתכתבויות, שמירת לקוח, שיוך לקוח · נעבוד עם הקרנות על אותו וואטסאפ").
 * Green-API מדומה על 127.0.0.1:4597; השרת כמו ב-e2e-wa-green. לידים ← 💬 וואטסאפ:
 * 🏦 גוף (איש קשר "גופי מימון") כותב עם שם לקוח → לא ליד, "🏦 עדכון מ… בוואטסאפ" בכרטיס הלקוח, בלשונית הגופים · מספר לא מוכר → "לא משויכות" → שייך ללקוח →
 * ההודעה הבאה ישר לכרטיס, בלי ליד חדש · מסע לקוח: תיק נכנס לאיסוף מסמכים → הודעה עם השם ורשימת המסמכים "לאישור" → עריכה → שלח → נשלחה מהמספר של העסק + ביומן ·
 * אין מצב אוטומטי (דן 14/12): הגשה → לאישור, לא נשלחת עד "שלח" · דלג. נתונים סינתטיים; הכל חוזר בסוף. CHROMIUM=<נתיב>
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
  got.push({ u: req.url, body: b ? JSON.parse(b) : null }); res.setHeader('content-type', 'application/json')
  if (/sendMessage/.test(req.url)) return res.end(JSON.stringify({ idMessage: 'GHUB' + RUN + '-' + got.length }))
  if (/getStateInstance/.test(req.url)) return res.end(JSON.stringify({ stateInstance: 'authorized' }))
  if (/getWaSettings/.test(req.url)) return res.end(JSON.stringify({ phone: '972502258371' }))
  if (/getSettings/.test(req.url)) return res.end(JSON.stringify({ webhookUrl: '' }))
  if (/setSettings/.test(req.url)) return res.end(JSON.stringify({ saveSettings: true }))
  res.statusCode = 404; res.end('{}') }) })
await new Promise((ok) => mock.listen(4597, '127.0.0.1', ok))
const hook = (body) => fetch(BASE + '/api/whatsapp/green?key=' + encodeURIComponent(KEY), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())
const say = (wa, name, t, id) => hook({ typeWebhook: 'incomingMessageReceived', instanceData: { idInstance: INST, wid: '972502258371@c.us' }, timestamp: Math.floor(Date.now() / 1000), idMessage: id + '-' + RUN,
  senderData: { chatId: wa + '@c.us', chatName: name, sender: wa + '@c.us', senderName: name }, messageData: { typeMessage: 'textMessage', textMessageData: { textMessage: t } } })
const sentTo = (wa) => got.filter((g) => /sendMessage/.test(g.u) && g.body && g.body.chatId === wa + '@c.us').map((g) => g.body.message)
const tail = String(Date.now()).slice(-5), PF = '05096' + tail, PU = '05095' + tail, PJ = '05094' + tail, W = (p) => '972' + p.slice(1)
const CX = 'e2ehub-x-' + RUN, CY = 'e2ehub-y-' + RUN, CJ = 'e2ehub-j-' + RUN, CT = 'e2ehub-ct-' + RUN

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let saved = null; const extraLeads = []
const hub = async (tab) => { await page.evaluate((t) => { S.division = 'finance'; S.f.leadView = 'wa'; S.f.waTab = t; go('leads') }, tab); await page.waitForTimeout(500) }
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  /* שעות השקט ללקוחות (דן 14/12) כבויות בבדיקה הזו — היא בודקת הודעות אוטומטיות בכל שעה; שעות השקט עצמן: e2e-wa-quiet.mjs */
  await page.evaluate(() => write('settings/main', { waQuiet: { from: '00:00', to: '00:00' }, waApproval: false /* דן 17/12: באישור — נבדק ב-e2e-wa-approve */ }, 'update'))
  saved = await page.evaluate(() => ({ waJourney: S.settings.waJourney || null }))
  await page.evaluate(async ([CX, CY, CJ, CT, PF, PJ]) => { const base = { createdAt: stamp(), updatedAt: stamp(), division: 'finance', status: 'open', stage: 'signed_collecting_docs', log: [] }
    await write('clients/' + CX, { id: CX, name: 'אבי בדיקתקרן', phone: '0543339901', ...base })
    await write('clients/' + CY, { id: CY, name: 'יעל בדיקתשיוך', phone: '0543339902', ...base })
    await write('clients/' + CJ, { id: CJ, name: 'נועה בדיקתמסע', phone: PJ, product: 'mortgage', proc: { type: 'mortgage', step: 'sale' }, checklist: [{ label: 'תלושי שכר 3 אחרונים', status: 'open' }, { label: 'דפי עו״ש 3 חודשים', status: 'open' }], ...base })
    await write('contacts/' + CT, { id: CT, name: 'רוני מנהלת תיקים', org: 'קרן בדיקה', cat: 'fund', email: 'roni-e2e@fund.example', phone: PF, createdAt: stamp() })
    await write('settings/main', { waJourney: { on: true, mode: 'approve', steps: {} } }, 'update') }, [CX, CY, CJ, CT, PF, PJ])
  await page.waitForFunction(([CX, CJ, CT]) => S.clients.has(CX) && S.clients.has(CJ) && S.contacts.has(CT), [CX, CJ, CT])

  step('🏦 גוף כותב בוואטסאפ על לקוח')
  const r1 = await say(W(PF), 'רוני', 'שלום, לגבי אבי בדיקתקרן — התיק אושר עקרונית, נשלח מכתב', 'f1')
  assert(r1.ok && !r1.leadId && !r1.createdLead && r1.clientId === CX, 'לא נפתח ליד; ההודעה שויכה ללקוח לפי השם')
  await page.waitForFunction((CX) => (S.clients.get(CX).log || []).some((x) => /🏦 עדכון מרוני מנהלת תיקים \(קרן בדיקה\) בוואטסאפ: שלום, לגבי אבי/.test(x.text)), CX, { timeout: 20000 })
  assert(true, 'ביומן הלקוח: "🏦 עדכון מרוני מנהלת תיקים (קרן בדיקה) בוואטסאפ"')
  assert(!sentTo(W(PF)).length, 'לגוף לא נשלח כלום (לא בוט, לא "קיבלנו")')
  await hub('party'); await page.waitForSelector('text=גופים ואנשי מקצוע בוואטסאפ')
  assert((await page.locator('section.card', { hasText: 'גופים ואנשי מקצוע' }).innerText()).includes('אבי בדיקתקרן'), 'בלשונית 🏦 גופים: ההודעה + הלקוח')

  step('מספר לא מוכר → "לא משויכות" → שייך ללקוח → ההודעה הבאה ישר לכרטיס')
  const r2 = await say(W(PU), 'יעל', 'היי, זה המספר החדש שלי', 'u1'); assert(r2.createdLead, 'נפתח ליד (כמו תמיד)'); extraLeads.push(r2.leadId)
  await page.waitForFunction((p) => S.waChats.has(p), PU, { timeout: 20000 })
  await hub('open'); await page.waitForSelector('[data-wachat="' + PU + '"]', { timeout: 20000 })
  await page.click('[data-wachat="' + PU + '"]'); await page.waitForSelector('[data-waassign="' + PU + '"]')
  await page.click('[data-waassign="' + PU + '"]'); await page.waitForSelector('#d_cid')
  await page.selectOption('#d_cid', CY); await page.click('#dsave')
  await page.waitForFunction(([p, CY]) => S.waChats.get(p).clientId === CY && !S.waChats.get(p).leadId, [PU, CY], { timeout: 20000 })
  const r3 = await say(W(PU), 'יעל', 'שלחתי את התלושים', 'u2')
  assert(r3.clientId === CY && !r3.createdLead && !r3.leadId, 'ההודעה הבאה — לכרטיס של הלקוחה, בלי ליד חדש')
  await hub('open'); assert(!(await page.locator('[data-wachat="' + PU + '"]').count()), 'יצאה מ"לא משויכות"')

  step('מסע לקוח: התיק נכנס לאיסוף מסמכים → הודעה לאישור עם השם והמסמכים')
  await page.evaluate(async (CJ) => { await procEnter(S.clients.get(CJ), 'docs') }, CJ)
  await page.waitForFunction((CJ) => S.waJourneyQ.has('jr-' + CJ + '-docs'), CJ, { timeout: 20000 })
  await hub('journey'); await page.waitForSelector('[data-jqsend="jr-' + CJ + '-docs"]')
  const ta = await page.locator('[data-jqtext="jr-' + CJ + '-docs"]').inputValue()
  assert(/^שלום נועה,/.test(ta) && ta.includes('תלושי שכר 3 אחרונים') && !sentTo(W(PJ)).length, 'לאישור: "שלום נועה" + רשימת המסמכים — עוד לא נשלח')
  await page.fill('[data-jqtext="jr-' + CJ + '-docs"]', ta + '\nתודה, דן')
  await page.click('[data-jqsend="jr-' + CJ + '-docs"]')
  await page.waitForFunction((CJ) => (S.waJourneyQ.get('jr-' + CJ + '-docs') || {}).status === 'sent', CJ, { timeout: 20000 })
  const sent = sentTo(W(PJ)); assert(sent.length === 1 && /^שלום נועה,/.test(sent[0]) && sent[0].endsWith('תודה, דן'), 'נשלח מהמספר של העסק — עם העריכה')
  await page.waitForFunction((CJ) => (S.clients.get(CJ).log || []).some((x) => /💬 מסע לקוח — אחרי החתימה/.test(x.text)), CJ, { timeout: 20000 }); assert(true, 'ביומן הלקוח')

  step('דן 14/12: אין מצב אוטומטי — הגשה → מוצעת לאישור, לא יוצאת עד שמאשרים')
  assert(!(await page.$('[data-jmode="auto"]')), 'אין כפתור "אוטומטי" — כל הודעה לאישור')
  await page.evaluate(async () => { await write('settings/main', { waJourney: { ...(S.settings.waJourney || {}), mode: 'auto' } }, 'update') }) /* גם הגדרה ישנה של "אוטומטי" — לא שולחת */
  await page.evaluate(async (CJ) => { await procEnter(S.clients.get(CJ), 'submit') }, CJ)
  await page.waitForFunction((CJ) => (S.waJourneyQ.get('jr-' + CJ + '-submit') || {}).status === 'pending', CJ, { timeout: 20000 }); await page.waitForTimeout(1500)
  assert(!sentTo(W(PJ)).some((m) => /הוגש לגופי המימון/.test(m)), 'ההודעה מחכה לאישור — לא נשלחה לבד (גם עם mode: auto ישן בהגדרות)')
  await page.waitForSelector('[data-jqsend="jr-' + CJ + '-submit"]', { timeout: 20000 }); await page.click('[data-jqsend="jr-' + CJ + '-submit"]')
  await page.waitForFunction((CJ) => (S.waJourneyQ.get('jr-' + CJ + '-submit') || {}).status === 'sent', CJ, { timeout: 20000 })
  assert(sentTo(W(PJ)).some((m) => /הוגש לגופי המימון/.test(m)), 'אחרי "שלח" — נשלחה')
  await page.evaluate(async (CJ) => { await procEnter(S.clients.get(CJ), 'conds') }, CJ)
  await page.waitForSelector('[data-jqskip="jr-' + CJ + '-conds"]', { timeout: 20000 }); await page.click('[data-jqskip="jr-' + CJ + '-conds"]')
  await page.waitForFunction((CJ) => S.waJourneyQ.get('jr-' + CJ + '-conds').status === 'skipped', CJ)
  assert(!sentTo(W(PJ)).some((m) => /אישור עקרוני/.test(m)), 'דולג — לא נשלח')
  await page.setViewportSize({ width: 390, height: 900 }); await hub('journey')
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(ov <= 1, 'ב-390px אין גלילה לרוחב (' + ov + ')')
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: false })
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nוואטסאפ — מסך אחד — הכל עבר ✓')
} finally {
  await page.evaluate(async ([ids, saved, phones]) => {
    for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const q of live(S.waJourneyQ).filter((q) => ids.includes('clients/' + q.clientId))) await write('waJourneyQ/' + q.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const t of live(S.tasks).filter((t) => ids.includes('clients/' + t.clientId))) await write('tasks/' + t.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const ph of phones) await write('waChats/' + ph, { deletedAt: stamp() }, 'update').catch(() => {})
    if (saved) await write('settings/main', saved, 'update').catch(() => {})
  }, [['clients/' + CX, 'clients/' + CY, 'clients/' + CJ, 'contacts/' + CT, ...extraLeads.map((l) => 'leads/' + l)], saved, [PF, PU, PJ]]).catch((e) => console.error('ניקוי:', e.message))
  await b.close(); mock.close()
}
