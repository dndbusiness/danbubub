/**
 * וואטסאפ קבוע בתוך ה-CRM (דן 5/12: "שהוואטסאפ יהיה ווב קבוע בתוך ה-CRM, שהכל יעבור דרכו, יסרוק את המסמכים שהוא מקבל וישייך אותם")
 * + סעיף אחריות הלקוח למסמכים בכל הסכם. Green-API מדומה על 127.0.0.1:4597; השרת כמו ב-e2e-wa-green.
 * בועה למעלה עם מספר שלא נקראו (בכל מסך) → לשונית "וואטסאפ" בתפריט → מסמך מלקוח נשמר לבד → מסמך מגוף בלי שם לקוח = "לשיוך" →
 * "שמור בכרטיס" → בכרטיס + "נשמר" → נעלם מ"לשיוך" · 🧪 בדיקות: 3 נבחרות → לנייד של דן בלבד, עם כותרת בדיקה, בנוסח האמיתי · 390px בלי גלילה לרוחב · אישור נוסח: הסעיף מוצג. נתונים סינתטיים; הכל חוזר בסוף.
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import http from 'node:http'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000', KEY = process.env.GREEN_KEY ?? 'e2e-green-key', INST = 7107665937
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const got = [], RUN = Date.now().toString(36), JPG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex')
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  if (req.url.startsWith('/media/')) { res.setHeader('content-type', 'image/jpeg'); return res.end(JPG) }
  got.push({ u: req.url, body: b ? JSON.parse(b) : null }); res.setHeader('content-type', 'application/json')
  if (/sendMessage/.test(req.url)) return res.end(JSON.stringify({ idMessage: 'GWEB' + RUN + '-' + got.length }))
  if (/getStateInstance/.test(req.url)) return res.end(JSON.stringify({ stateInstance: 'authorized' }))
  if (/getWaSettings/.test(req.url)) return res.end(JSON.stringify({ phone: '972502258371' }))
  if (/getSettings/.test(req.url)) return res.end(JSON.stringify({ webhookUrl: '' }))
  if (/setSettings/.test(req.url)) return res.end(JSON.stringify({ saveSettings: true }))
  res.statusCode = 404; res.end('{}') }) })
await new Promise((ok) => mock.listen(4597, '127.0.0.1', ok))
const hook = (body) => fetch(BASE + '/api/whatsapp/green?key=' + encodeURIComponent(KEY), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())
const msg = (id, wa, name, messageData) => ({ typeWebhook: 'incomingMessageReceived', instanceData: { idInstance: INST, wid: '972502258371@c.us' }, timestamp: Math.floor(Date.now() / 1000), idMessage: id + '-' + RUN,
  senderData: { chatId: wa + '@c.us', chatName: name, sender: wa + '@c.us', senderName: name }, messageData })
const img = (file, caption = '') => ({ typeMessage: 'imageMessage', fileMessageData: { downloadUrl: 'http://127.0.0.1:4597/media/' + file, caption, fileName: file, mimeType: 'image/jpeg' } })
const txt = (t) => ({ typeMessage: 'textMessage', textMessageData: { textMessage: t } })
const tail = String(Date.now()).slice(-5), PC = '05097' + tail, PF = '05098' + tail, W = (p) => '972' + p.slice(1)
const CC = 'e2eweb-c-' + RUN, CT = 'e2eweb-ct-' + RUN, PD = '05099' + tail
let savedOwner

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  /* שעות השקט ללקוחות (דן 14/12) כבויות בבדיקה הזו — היא בודקת הודעות אוטומטיות בכל שעה; שעות השקט עצמן: e2e-wa-quiet.mjs */
  await page.evaluate(() => write('settings/main', { waQuiet: { from: '00:00', to: '00:00' }, waApproval: false /* דן 17/12: באישור — נבדק ב-e2e-wa-approve */ }, 'update'))
  await page.evaluate(async ([CC, CT, PC, PF]) => {
    await write('clients/' + CC, { id: CC, name: 'שירה בדיקתווב', phone: PC, division: 'finance', status: 'open', stage: 'signed_collecting_docs', log: [], createdAt: stamp(), updatedAt: stamp() })
    await write('contacts/' + CT, { id: CT, name: 'גל מנהל תיקים', org: 'בנק בדיקה', cat: 'bank', phone: PF, createdAt: stamp() }) }, [CC, CT, PC, PF])
  await page.waitForFunction(([CC, CT]) => S.clients.has(CC) && S.contacts.has(CT), [CC, CT])
  await page.evaluate(() => { S.division = 'finance'; go('clients') })

  step('הודעות נכנסות → בועה למעלה עם המספר, בכל מסך')
  const u0 = await page.evaluate(() => waUnread())
  await hook(msg('W1', W(PC), 'שירה', txt('היי, שולחת את התלוש')))
  const r2 = await hook(msg('W2', W(PC), 'שירה', img('tlush.jpg', 'תלוש נובמבר')))
  assert(r2.clientId === CC && r2.doc && r2.doc.ok, 'מסמך מלקוח (הטלפון בכרטיס) נשמר לבד בכרטיס: ' + (r2.doc && (r2.doc.name || r2.doc.error)))
  await page.waitForFunction((u0) => waUnread() > u0, u0, { timeout: 20000 })
  assert(await page.evaluate((PC) => n((S.waChats.get(PC) || {}).unread) >= 2, PC), 'אחרי ה"קיבלנו" האוטומטי השיחה עדיין "לא נקראה" (2)')
  await page.waitForFunction(() => /\d/.test(($('topWa') || {}).textContent || ''), null, { timeout: 10000 })
  assert(await page.isVisible('#topWa'), 'הבועה 💬 למעלה, במסך הלקוחות: ' + await page.textContent('#topWa'))
  assert(await page.isVisible('#tabs [data-tab="wa"]'), 'לשונית "וואטסאפ" בתפריט, עם המספר: ' + await page.textContent('#tabs [data-tab="wa"]'))

  step('🏦 גוף שולח מסמך בלי שם לקוח → "לשיוך"')
  const r3 = await hook(msg('W3', W(PF), 'גל', img('ishur.jpg', 'אישור עקרוני מצורף')))
  assert(r3.ok && !r3.leadId && !r3.createdLead, 'לא נפתח ליד לגוף')
  await page.click('#topWa'); await page.waitForSelector('.pghead h1:has-text("וואטסאפ")')
  assert(await page.evaluate(() => S.view.tab === 'wa'), 'הבועה פותחת את מסך הוואטסאפ')
  const row = (id) => '[data-wadocrow="' + id + '"]'
  await page.waitForFunction((PF) => waDocsLoose().some((m) => normPhone(m.phone) === normPhone(PF)), PF, { timeout: 20000 })
  await page.click('[data-watab="docs"]'); await page.waitForSelector('#waDocsCard')
  const loose = await page.evaluate((PF) => waDocsLoose().filter((m) => normPhone(m.phone) === normPhone(PF)).map((m) => m.id), PF)
  assert(loose.length === 1, 'המסמך מהגוף ב"לשיוך"')
  assert(await page.locator(row(loose[0])).count() === 1, 'בטבלה: ' + (await page.locator(row(loose[0])).innerText()).replace(/\s+/g, ' '))
  const savedId = await page.evaluate((PC) => (waDocMsgs().find((m) => normPhone(m.phone) === normPhone(PC)) || {}).id, PC)
  assert(savedId && await page.locator(row(savedId)).count() === 0, 'המסמך של הלקוח (שנשמר) לא ב"לשיוך"')

  step('"שמור בכרטיס" → בוחרים לקוח → נשמר')
  await page.click('[data-wadocsave="' + loose[0] + '"]'); await page.waitForSelector('#layer select[name="cid"]')
  await page.selectOption('#layer select[name="cid"]', CC); await page.click('#layer button:has-text("שמור")')
  await page.waitForFunction((id) => ((S.waMsgs.get(id) || {}).doc || {}).state === 'saved', loose[0], { timeout: 20000 })
  await page.waitForFunction(([CC, id]) => (S.clients.get(CC).scans || []).some((x) => x.waMsg === id), [CC, loose[0]], { timeout: 20000 })
  assert(true, 'בכרטיס הלקוח (סריקות) + המצב "נשמר"')
  await page.waitForFunction((id) => !document.querySelector('[data-wadocrow="' + id + '"]'), loose[0], { timeout: 10000 })
  assert(true, 'נעלם מ"לשיוך"')
  const again = await page.evaluate(async (id) => (await fetch('/api/crm/whatsapp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'saveDoc', msgId: id, clientId: 'x' }) })).json(), loose[0])
  assert(!again.ok && /כבר נשמר/.test(again.error), 'פעם שנייה — לא נשמר שוב')
  await page.click('[data-wadocf="all"]'); await page.waitForSelector(row(loose[0]))
  assert((await page.locator(row(loose[0])).innerText()).includes('שירה בדיקתווב'), '"הכל": נשמר בכרטיס של שירה בדיקתווב')

  step('אישור נוסח הסכם: סעיף אחריות הלקוח למסמכים מוצג')
  await page.evaluate(() => signApproveForm({ key: 'e2e', title: 'הסכם בדיקה', body: '# הסכם\nטקסט', products: [] }))
  await page.waitForSelector('#clientDocsClause')
  assert(/האחריות למסירתם, לאמינותם ולתקינותם חלה עליו בלבד/.test(await page.textContent('#clientDocsClause')), 'בחלון האישור: "נוסף אוטומטית לכל הסכם…"')
  await page.keyboard.press('Escape'); await page.evaluate(() => { const l = $('layer'); if (l) l.innerHTML = '' })

  step('🧪 בדיקות: שלח לי לוואטסאפ')
  savedOwner = await page.evaluate(async () => { const o = S.settings.ownerPhone || null; await write('settings/main', { ownerPhone: null }, 'update'); return o })
  await page.waitForFunction(() => !S.settings.ownerPhone)
  await page.click('[data-watab="tests"]'); await page.waitForSelector('#waTestsCard')
  assert(await page.isDisabled('[data-act="wtSend"]') && /עוד לא הוגדר נייד/.test(await page.textContent('#wtPhoneRow')), 'בלי נייד: "עוד לא הוגדר נייד", השליחה חסומה')
  await page.fill('#wtPhone', '123'); await page.click('[data-act="wtPhoneSave"]'); await page.waitForTimeout(300)
  assert(!(await page.evaluate(() => S.settings.ownerPhone)), 'מספר לא תקין לא נשמר')
  await page.fill('#wtPhone', PD); await page.click('[data-act="wtPhoneSave"]'); await page.waitForFunction((PD) => S.settings.ownerPhone === PD, PD)
  assert(true, 'הנייד נשמר מהלשונית')
  await page.waitForFunction(() => S.wt && S.wt.ok && S.wt.tests.length > 5, null, { timeout: 15000 })
  const keys = ['journey-conds', 'office-eod', 'warm-1']
  await page.evaluate((keep) => { S.f.waTestOff = Object.fromEntries(waTestsAll().filter((t) => !keep.includes(t.key)).map((t) => [t.key, true])); render() }, keys)
  assert(/שלח לי 3 הודעות בדיקה/.test(await page.textContent('[data-act="wtSend"]')), 'סומנו 3: מסע לקוח (אישור עקרוני), סיכום יום, חימום 1')
  const before = got.length
  await page.click('[data-act="wtSend"]'); await page.waitForFunction(() => S.wtLast && /נשלחו/.test(S.wtLast.msg), null, { timeout: 30000 })
  const tests = got.slice(before).filter((g) => /sendMessage/.test(g.u)), toDan = tests.filter((g) => g.body.chatId === W(PD) + '@c.us').map((g) => g.body.message)
  assert(tests.length === 3 && toDan.length === 3, 'נשלחו 3 — כולן לנייד של דן (' + tests.length + ')')
  assert(/^🧪 בדיקה 1\/3 · מסע לקוח — אישור עקרוני/.test(toDan[0]) && /אישור עקרוני! 🎉/.test(toDan[0]) && toDan[0].includes('שלום ישראל'), 'מסע לקוח: כותרת בדיקה + הנוסח עם השם לדוגמה')
  assert(/מנהל המשרד — סיכום יום/.test(toDan[1]) && /סיכום יום 📋/.test(toDan[1]), 'מנהל המשרד: סיכום יום בנוסח של השרת')
  assert(/להסרה השב\/י "הסר"$/.test(toDan[2]), 'חימום: עם שורת ההסרה')
  assert(/נשלחו 3/.test(await page.textContent('#waTestsCard')), 'במסך: "נשלחו 3 → ' + await page.evaluate(() => S.wtLast.msg) + '"')

  step('🗑 מחיקת שיחה — דן בלבד')
  await page.evaluate((PF) => { S.f.waTab = 'chats'; S.f.waCur = normPhone(PF); go('wa') }, PF); await page.waitForSelector('[data-wadel]')
  const nMsg = await page.evaluate((PF) => live(S.waMsgs).filter((m) => normPhone(m.phone) === normPhone(PF)).length, PF)
  page.once('dialog', (d) => d.accept()); await page.click('[data-wadel]')
  await page.waitForFunction((PF) => !S.waChats.get(normPhone(PF)) || S.waChats.get(normPhone(PF)).deletedAt || !live(S.waChats).some((c) => normPhone(c.phone) === normPhone(PF)), PF, { timeout: 20000 })
  await page.waitForFunction((PF) => !live(S.waMsgs).some((m) => normPhone(m.phone) === normPhone(PF)), PF, { timeout: 20000 })
  assert(nMsg > 0, 'השיחה עם הגוף ו-' + nMsg + ' ההודעות שלה נמחקו מהמערכת')
  const notDan = await page.evaluate(async (PF) => { const r = await fetch('/api/crm/whatsapp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'deleteChat', phone: PF }) }); return r.status }, PF)
  assert(notDan === 200, 'דן — מותר (' + notDan + ')')
  await page.evaluate(() => { S.f.waTab = 'tests' })

  step('נייד 390px')
  await page.setViewportSize({ width: 390, height: 860 }); await page.evaluate(() => go('wa')); await page.waitForTimeout(400)
  const to = await page.evaluate(() => { const e = document.querySelector('#waTestsCard bdi'); const r = document.createRange(); r.selectNodeContents(e); const rs = [...r.getClientRects()]; return { t: e.textContent, ltr: getComputedStyle(e).direction } })
  assert(to.ltr === 'ltr' && /^05\d\*+\d{4}$/.test(to.t), 'הנייד המוסתר משמאל לימין: ' + to.t)
  assert(await page.isVisible('#topWa'), 'הבועה גם בנייד')
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(ov <= 1, 'ב-390px אין גלילה לרוחב (' + ov + ')')
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: false })
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nוואטסאפ קבוע — הכל עבר ✓')
} finally {
  await page.evaluate(async ([ids, phones, so]) => {
    for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const ph of phones) for (const c of live(S.waChats).filter((c) => normPhone(c.phone) === normPhone(ph))) await write('waChats/' + c.id, { deletedAt: stamp() }, 'update').catch(() => {})
    await write('settings/main', { ownerPhone: so }, 'update').catch(() => {})
  }, [['clients/' + CC, 'contacts/' + CT], [PC, PF, PD], savedOwner ?? null]).catch((e) => console.error('ניקוי:', e.message))
  await b.close(); mock.close()
}
