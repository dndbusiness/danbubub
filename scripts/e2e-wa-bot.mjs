/**
 * הבוט של הוואטסאפ (דן 30/11). Green-API + Claude מדומים על 127.0.0.1:4597.
 * השרת כמו ב-e2e-wa-green, ועוד: ANTHROPIC_API_KEY=e2e ANTHROPIC_BASE_URL=http://127.0.0.1:4597
 *   1. לקוח שולח תלוש → Claude מציע "תלוש שכר" + הפריט ברשימה → אישור קבלה ללקוח ("עדיין חסר: נסח טאבו", בלי התלוש) — פעם אחת לחצי שעה
 *      → בכרטיס הלקוח "✨ הגיע בוואטסאפ" → ✓ אשר → הפריט התקבל
 *   2. ליד חדש מחוץ לשעות → ברכה + שאלות → שם / צורך במספר / סכום במילים / נכס → כרטיס הליד מתמלא + משימה "לחזור" ליום הפתיחה
 *   3. איש צוות עונה בעצמו מהטלפון → הבוט מפסיק · בשעות הפעילות → אין בוט · כיבוי בהגדרות → אין בוט
 *   4. פקודות לצוות: עזרה / סטטוס / חסר / משימה
 * נתונים סינתטיים; נמחק ומוחזר בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import http from 'node:http'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000', KEY = process.env.GREEN_KEY ?? 'e2e-green-key', INST = 7107665937
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }

const got = [], claude = [], RUN = Date.now().toString(36), JPG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex')
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  if (req.url.startsWith('/media/')) { res.setHeader('content-type', 'image/jpeg'); return res.end(JPG) }
  res.setHeader('content-type', 'application/json')
  if (req.url.startsWith('/v1/messages')) { /* Claude מדומה: כל תמונה = תלוש שכר */
    const body = JSON.parse(b); claude.push(body)
    return res.end(JSON.stringify({ id: 'msg_e2e', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', stop_sequence: null,
      content: [{ type: 'text', text: JSON.stringify({ type: 'payslip', confidence: 0.92, note: 'תלוש שכר אוקטובר 2026' }) }], usage: { input_tokens: 900, output_tokens: 40 } })) }
  got.push({ m: req.method, u: req.url, body: b ? JSON.parse(b) : null })
  if (req.url === `/waInstance${INST}/sendMessage/e2e`) return res.end(JSON.stringify({ idMessage: 'GBOT' + RUN + '-' + got.length }))
  if (/getStateInstance/.test(req.url)) return res.end(JSON.stringify({ stateInstance: 'authorized' }))
  if (/getWaSettings/.test(req.url)) return res.end(JSON.stringify({ phone: '972502258371' }))
  if (/getSettings/.test(req.url)) return res.end(JSON.stringify({ webhookUrl: '' }))
  if (/setSettings/.test(req.url)) return res.end(JSON.stringify({ saveSettings: true }))
  res.statusCode = 404; res.end('{}') }) })
await new Promise((ok) => mock.listen(4597, '127.0.0.1', ok))

const T = () => Math.floor(Date.now() / 1000)
const hook = (body) => fetch(BASE + '/api/whatsapp/green?key=' + encodeURIComponent(KEY), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())
let seq = 0
const msg = (wa, name, messageData, type = 'incomingMessageReceived') => ({ typeWebhook: type, instanceData: { idInstance: INST, wid: '972502258371@c.us' }, timestamp: T(), idMessage: 'WB' + (++seq) + '-' + RUN,
  senderData: { chatId: wa + '@c.us', chatName: name, sender: wa + '@c.us', senderName: name }, messageData })
const img = (file, caption = '') => ({ typeMessage: 'imageMessage', fileMessageData: { downloadUrl: 'http://127.0.0.1:4597/media/' + file, caption, fileName: file, mimeType: 'image/jpeg' } })
const txt = (t) => ({ typeMessage: 'textMessage', textMessageData: { textMessage: t } })
const sentTo = (wa) => got.filter((g) => /sendMessage/.test(g.u) && g.body.chatId === wa + '@c.us').map((g) => g.body.message)
const wa = (p) => '972' + p.slice(1), tail = String(Date.now()).slice(-5)
const PC = '05433' + tail, STAFF = '05098' + tail, L1 = '05211' + tail, L2 = '05212' + tail, L3 = '05213' + tail, L4 = '05214' + tail, CID = 'e2ebot-' + RUN
const CLOSED = { days: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null } }

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let saved = null
const setBot = (cfg) => page.evaluate(async (cfg) => { await write('settings/main', { waBot: cfg }, 'update') }, cfg)
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  /* שעות השקט ללקוחות (דן 14/12) כבויות בבדיקה הזו — היא בודקת הודעות אוטומטיות בכל שעה; שעות השקט עצמן: e2e-wa-quiet.mjs */
  await page.evaluate(() => write('settings/main', { waQuiet: { from: '00:00', to: '00:00' }, waApproval: false /* דן 17/12: באישור — נבדק ב-e2e-wa-approve */ }, 'update'))
  saved = await page.evaluate(() => ({ notifyPhones: S.settings.notifyPhones || {}, waBot: S.settings.waBot || null }))
  await page.evaluate(async ([CID, PC, STAFF]) => {
    await write('clients/' + CID, { id: CID, name: 'מיכל בוטבדיקה', phone: PC, status: 'open', stage: 'signed_collecting_docs', product: 'refinance', proc: { step: 'docs' }, division: 'finance', createdAt: stamp(), updatedAt: stamp(), fee: 1000, tags: [], log: [],
      checklist: [{ label: '3 תלושי שכר אחרונים', status: 'pending' }, { label: 'נסח טאבו', status: 'pending' }] })
    await write('settings/main', { notifyPhones: { ...(S.settings.notifyPhones || {}), e2ebot: STAFF } }, 'update') }, [CID, PC, STAFF])
  await setBot({ docType: true, ack: true, leadBot: true, cmds: true, hours: CLOSED })
  await page.waitForFunction((c) => S.clients.has(c), CID)

  step('1. לקוחה שולחת תלוש → Claude מציע סוג + פריט → אישור קבלה עם מה שעוד חסר')
  const r1 = await hook(msg(wa(PC), 'מיכל', img('tlush.jpg')))
  assert(r1.clientId === CID && r1.doc && r1.doc.ok, 'נשמר בכרטיס')
  assert(r1.doc.ai && r1.doc.ai.type === 'payslip' && r1.doc.ai.item === 0 && r1.doc.ai.itemLabel === '3 תלושי שכר אחרונים', 'הצעה: ' + JSON.stringify(r1.doc.ai))
  assert(claude.length === 1 && claude[0].model === 'claude-haiku-5-5' && claude[0].messages[0].content[0].type === 'image', 'Claude קיבל את התמונה')
  const ack = sentTo(wa(PC))
  assert(ack.length === 1 && /^תודה מיכל, קיבלנו את מה ששלחת/.test(ack[0]) && /• נסח טאבו/.test(ack[0]) && !/תלושי/.test(ack[0]), 'אישור ללקוחה: ' + (ack[0] || '').replace(/\n/g, ' / '))
  await hook(msg(wa(PC), 'מיכל', img('tlush2.jpg')))
  assert(sentTo(wa(PC)).length === 1, 'תמונה שנייה באותה חצי שעה — בלי אישור נוסף')

  step('כרטיס הלקוחה: "✨ הגיע בוואטסאפ" → ✓ אשר → התקבל')
  await page.waitForFunction((c) => (S.clients.get(c).scans || []).filter((s) => s.ai && s.ai.item === 0).length === 2, CID, { timeout: 15000 })
  await page.evaluate((c) => { S.f.procView = 'docs'; go('client', c) }, CID); await page.waitForSelector('[data-waai]')
  assert(/הגיע בוואטסאפ/.test(await page.locator('.ppanel').first().textContent()), 'מוצג ליד הפריט')
  await page.locator('[data-waai]').first().click()
  await page.waitForFunction((c) => S.clients.get(c).checklist[0].status === 'done', CID, { timeout: 10000 })
  await page.waitForFunction((c) => (S.clients.get(c).log || []).some((l) => /3 תלושי שכר אחרונים — מוואטסאפ \(Claude זיהה, אושר\)/.test(l.text)), CID, { timeout: 10000 }); assert(true, 'ביומן: אושר')
  await page.waitForFunction(() => !document.querySelector('[data-waai]'), null, { timeout: 10000 }); assert(true, 'אחרי האישור — אין עוד הצעה לפריט')

  step('2. ליד חדש מחוץ לשעות → שאלות → כרטיס הליד + משימה')
  const s0 = await hook(msg(wa(L1), 'רונית', txt('היי, ראיתי מודעה')))
  assert(s0.createdLead && s0.bot && s0.bot.action === 'started', 'הבוט התחיל: ' + JSON.stringify(s0.bot))
  assert(/מחוץ לשעות הפעילות[\s\S]*איך קוראים לך/.test(sentTo(wa(L1))[0]), 'ברכה + שאלה ראשונה')
  await hook(msg(wa(L1), 'רונית', txt('רונית בוטבדיקה')))
  assert(/1\. משכנתא/.test(sentTo(wa(L1)).at(-1)), 'שאלת הצורך עם אפשרויות')
  await hook(msg(wa(L1), 'רונית', txt('2')))
  await hook(msg(wa(L1), 'רונית', txt('בערך הרבה')))
  assert(/לא הבנתי את הסכום/.test(sentTo(wa(L1)).at(-1)), 'סכום לא מובן → שואל שוב')
  await hook(msg(wa(L1), 'רונית', txt('400 אלף')))
  const end = await hook(msg(wa(L1), 'רונית', txt('כן')))
  assert(end.bot.action === 'done' && /תודה רונית! קיבלנו את הפרטים/.test(sentTo(wa(L1)).at(-1)), 'סיום + תודה')
  const lid = s0.leadId
  await page.waitForFunction((id) => { const l = S.leads.get(id); return l && l.botAnswers }, lid, { timeout: 15000 })
  const L = await page.evaluate((id) => { const l = S.leads.get(id), t = S.tasks.get('wab-' + id); return { name: l.name, waName: l.waName, value: l.value, ctype: l.ctype, note: l.note, log: (l.log || []).map((x) => x.text).join(' | '), task: t && { title: t.title, due: t.due, pr: t.priority, rk: t.ruleKey } } }, lid)
  assert(L.name === 'רונית בוטבדיקה' && L.waName === 'רונית' && L.value === 400000 && L.ctype === 'נכסים' && L.note === 'נכס בבעלות: כן', 'כרטיס הליד: ' + JSON.stringify(L))
  assert(/🤖 פרטים מהבוט/.test(L.log) && /סכום: 400,000 ₪/.test(L.log), 'ביומן הליד')
  assert(L.task && /רונית בוטבדיקה/.test(L.task.title) && L.task.pr === 'high' && L.task.rk === 'wa-bot:' + lid && /^\d{4}-\d\d-\d\d$/.test(L.task.due), 'משימה לחזור: ' + JSON.stringify(L.task))
  const n = sentTo(wa(L1)).length; await hook(msg(wa(L1), 'רונית', txt('עוד משהו')))
  assert(sentTo(wa(L1)).length === n, 'אחרי הסיום הבוט שותק')

  step('3. איש צוות עונה מהטלפון → הבוט מפסיק')
  await hook(msg(wa(L2), 'גיל', txt('שלום')))
  assert(sentTo(wa(L2)).length === 1, 'הבוט התחיל')
  await new Promise((ok) => setTimeout(ok, 1100))
  await hook({ ...msg(wa(L2), 'גיל', txt('היי גיל, כאן דן'), 'outgoingMessageReceived') })
  const h = await hook(msg(wa(L2), 'גיל', txt('גיל לוי')))
  assert(h.bot && h.bot.action === 'human' && sentTo(wa(L2)).length === 1, 'מישהו ענה — הבוט לא ממשיך')

  step('בשעות הפעילות → אין בוט · כיבוי בהגדרות → אין בוט')
  await setBot({ docType: true, ack: true, leadBot: true, cmds: true, hours: { days: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, ['00:00', '23:59']])) } })
  const w1 = await hook(msg(wa(L3), 'עמית', txt('שלום')))
  assert(w1.createdLead && !w1.bot && sentTo(wa(L3)).length === 0, 'בשעות הפעילות הבוט לא עונה')
  await setBot({ docType: true, ack: true, leadBot: true, cmds: true, hours: CLOSED })
  await page.evaluate(() => go('settings')); await page.waitForSelector('#waBotCard')
  assert(await page.locator('#wbf0').inputValue() === '' && await page.locator('#wb_leadBot').isChecked(), 'הכרטיס בהגדרות מציג את המצב')
  await page.locator('#wb_leadBot').uncheck(); await page.fill('#wbf0', '09:00'); await page.fill('#wbt0', '18:00')
  await page.waitForFunction(() => S.settings.waBot && S.settings.waBot.leadBot === false && S.settings.waBot.hours.days[0] && S.settings.waBot.hours.days[0][1] === '18:00', null, { timeout: 10000 })
  assert(await page.evaluate(() => JSON.stringify(S.settings.waBot.hours.days[0]) === '["09:00","18:00"]' && !S.settings.waBot.hours.days[6] && S.settings.waBot.ack === true), 'נשמר: כיבוי + שעות ' + await page.evaluate(() => JSON.stringify(S.settings.waBot)))
  const off = await hook(msg(wa(L4), 'שרון', txt('שלום')))
  assert(off.createdLead && !off.bot && sentTo(wa(L4)).length === 0, 'כבוי — לא עונה')

  step('4. פקודות לצוות')
  const cmd = async (t) => { await hook(msg(wa(STAFF), 'צוות', txt(t))); return sentTo(wa(STAFF)).at(-1) }
  assert(/פקודות לבוט/.test(await cmd('עזרה')), 'עזרה')
  const st = await cmd('סטטוס מיכל בוטבדיקה')
  assert(/\*מיכל בוטבדיקה\*/.test(st) && /שלב: חתם \/ איסוף מסמכים/.test(st) && /מסמכים: 1\/2 התקבלו/.test(st), 'סטטוס: ' + st.replace(/\n/g, ' / '))
  const ms = await cmd('חסר ' + PC)
  assert(/חסר אצל מיכל בוטבדיקה \(1\/2\)/.test(ms) && /• נסח טאבו/.test(ms), 'חסר (לפי טלפון): ' + ms.replace(/\n/g, ' / '))
  const tk = await cmd('משימה מיכל בוטבדיקה: לבקש נסח מחר')
  assert(/✓ נפתחה משימה/.test(tk) && /לבקש נסח מחר — מיכל בוטבדיקה/.test(tk), 'משימה: ' + tk)
  await page.waitForFunction((c) => live(S.tasks).some((t) => t.clientId === c && /לבקש נסח מחר/.test(t.title) && t.resp === 'e2ebot' && t.createdBy === 'whatsapp'), CID, { timeout: 10000 }); assert(true, 'המשימה במערכת, על הלקוחה')
  assert(/לא מצאתי לקוח/.test(await cmd('סטטוס אין כזהבכלל')), 'לקוח לא קיים')
  assert(await page.evaluate(() => S.waChats.size >= 0) && !errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nהבוט של הוואטסאפ — הכל עבר ✓')
} finally {
  await page.evaluate(async ([CID, saved, phones]) => {
    await write('clients/' + CID, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const l of live(S.leads).filter((l) => phones.includes(normPhone(l.phone)))) await write('leads/' + l.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const t of live(S.tasks).filter((t) => t.clientId === CID || /^wab-/.test(t.id) && phones.some((p) => String(t.leadId).includes(p)))) await write('tasks/' + t.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const m of live(S.waMsgs).filter((m) => phones.includes(m.phone))) await write('waMsgs/' + m.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const ph of phones) await write('waChats/' + ph, { deletedAt: stamp() }, 'update').catch(() => {})
    if (saved) await write('settings/main', saved, 'update').catch(() => {})
  }, [CID, saved, [PC, STAFF, L1, L2, L3, L4]]).catch((e) => console.error('ניקוי:', e.message))
  await b.close(); mock.close()
}
