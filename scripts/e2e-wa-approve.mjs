/**
 * דן 17/12: "שלא ישלח וואטסאפ ללקוח באוטומציה — מסמכים וכו' — רק כאשר מאשרים את ההודעה: אני, רמי, ניסים או הדס".
 * Green-API + Claude מדומים על 127.0.0.1:4597 (השרת כמו ב-e2e-wa-bot).
 *   לקוחה שולחת תלוש → "קיבלנו" לא יוצא → ב"הודעות ללקוחות — ממתינות לאישור" (היום שלי + וואטסאפ) → עריכה → ✓ שלח → יוצא הנוסח הערוך, פעם אחת
 *   ליד חדש מחוץ לשעות → שאלת הבוט מחכה → ✕ דלג → לא יוצא · פקודה של איש צוות → התשובה לצוות יוצאת מיד (לא באישור)
 *   עובד שאינו דן / רמי / ניסים / הדס → 403 · כיבוי בהגדרות → יוצא לבד · 390px
 * נתונים סינתטיים; נמחק ומוחזר בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import http from 'node:http'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000', KEY = process.env.GREEN_KEY ?? 'e2e-green-key', INST = 7107665937
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }

const got = [], RUN = Date.now().toString(36), JPG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex')
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  if (req.url.startsWith('/media/')) { res.setHeader('content-type', 'image/jpeg'); return res.end(JPG) }
  res.setHeader('content-type', 'application/json')
  if (req.url.startsWith('/v1/messages')) { const body = JSON.parse(b)
    return res.end(JSON.stringify({ id: 'msg_e2e', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', stop_sequence: null,
      content: [{ type: 'text', text: JSON.stringify({ type: 'payslip', confidence: 0.92, note: 'תלוש' }) }], usage: { input_tokens: 900, output_tokens: 40 } })) }
  got.push({ m: req.method, u: req.url, body: b ? JSON.parse(b) : null })
  if (req.url === `/waInstance${INST}/sendMessage/e2e`) return res.end(JSON.stringify({ idMessage: 'GAP' + RUN + '-' + got.length }))
  if (/getStateInstance/.test(req.url)) return res.end(JSON.stringify({ stateInstance: 'authorized' }))
  if (/getWaSettings/.test(req.url)) return res.end(JSON.stringify({ phone: '972502258371' }))
  if (/getSettings/.test(req.url)) return res.end(JSON.stringify({ webhookUrl: '' }))
  if (/setSettings/.test(req.url)) return res.end(JSON.stringify({ saveSettings: true }))
  res.statusCode = 404; res.end('{}') }) })
await new Promise((ok) => mock.listen(4597, '127.0.0.1', ok))

const T = () => Math.floor(Date.now() / 1000)
const hook = (body) => fetch(BASE + '/api/whatsapp/green?key=' + encodeURIComponent(KEY), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())
let seq = 0
const msg = (wa, name, messageData) => ({ typeWebhook: 'incomingMessageReceived', instanceData: { idInstance: INST, wid: '972502258371@c.us' }, timestamp: T(), idMessage: 'WAP' + (++seq) + '-' + RUN,
  senderData: { chatId: wa + '@c.us', chatName: name, sender: wa + '@c.us', senderName: name }, messageData })
const img = (file) => ({ typeMessage: 'imageMessage', fileMessageData: { downloadUrl: 'http://127.0.0.1:4597/media/' + file, caption: '', fileName: file, mimeType: 'image/jpeg' } })
const txt = (t) => ({ typeMessage: 'textMessage', textMessageData: { textMessage: t } })
const sentTo = (wa) => got.filter((g) => /sendMessage/.test(g.u) && g.body.chatId === wa + '@c.us').map((g) => g.body.message)
const wa = (p) => '972' + p.slice(1), tail = String(Date.now()).slice(-5)
const PC = '05443' + tail, STAFF = '05097' + tail, L1 = '05221' + tail, CID = 'e2eap-' + RUN
const CLOSED = { days: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null } }
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance', 'realestate'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let saved = null
const pending = () => page.evaluate(() => waApprovePending().map((q) => ({ id: q.id, phone: q.phone, text: q.text, why: q.why })))
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  saved = await page.evaluate(() => ({ notifyPhones: S.settings.notifyPhones || {}, waBot: S.settings.waBot || null, waQuiet: S.settings.waQuiet || null, waApproval: S.settings.waApproval ?? null }))
  await page.evaluate(async ([CID, PC, STAFF, CLOSED]) => {
    await write('settings/main', { waQuiet: { from: '00:00', to: '00:00' }, waApproval: true, waBot: { docType: true, ack: true, leadBot: true, cmds: true, hours: CLOSED }, notifyPhones: { ...(S.settings.notifyPhones || {}), e2eap: STAFF } }, 'update')
    await write('clients/' + CID, { id: CID, name: 'נועה אישורבדיקה', phone: PC, status: 'open', stage: 'signed_collecting_docs', product: 'refinance', proc: { step: 'docs' }, division: 'finance', createdAt: stamp(), updatedAt: stamp(), fee: 1000, tags: [], log: [],
      checklist: [{ label: '3 תלושי שכר אחרונים', status: 'pending' }, { label: 'נסח טאבו', status: 'pending' }] })
  }, [CID, PC, STAFF, CLOSED])
  await page.waitForFunction((c) => S.clients.has(c), CID)

  step('לקוחה שולחת תלוש → "קיבלנו" לא יוצא לבד')
  const r1 = await hook(msg(wa(PC), 'נועה', img('t.jpg')))
  assert(r1.clientId === CID && r1.doc && r1.doc.ok, 'המסמך נשמר בכרטיס (כמו קודם)')
  assert(sentTo(wa(PC)).length === 0, 'לא נשלח כלום ללקוחה')
  await page.waitForFunction((ph) => waApprovePending().some((q) => q.phone === ph), PC, { timeout: 15000 })
  const q1 = (await pending()).find((q) => q.phone === PC)
  assert(/קיבלנו/.test(q1.text) && /הבוט/.test(q1.why), 'ממתין לאישור: "' + q1.text.split('\n')[0] + '" · ' + q1.why)

  step('וואטסאפ ← הודעות ללקוחות — ממתינות לאישור → עריכה → ✓ שלח (דן 26/12: לא ב"היום שלי" של דן)')
  await page.evaluate(() => go('day')); await page.waitForTimeout(400)
  assert(!(await page.$('#waApprove')), '"היום שלי" של דן — בלי הודעות ללקוחות')
  await page.evaluate(() => go('wa')); await page.waitForSelector('#waApprove')
  assert(/ממתינות לאישור/.test(await page.textContent('#waApprove')) && /נועה אישורבדיקה/.test(await page.textContent('#waApprove')), 'הכרטיס מופיע עם שם הלקוחה')
  assert(await page.isHidden(`[data-waaptext="${q1.id}"]`), 'שורה קצרה — הנוסח נפתח רק ב-✎ (דן 18/12)')
  await page.click(`[data-waapedit="${q1.id}"]`)
  await page.fill(`[data-waaptext="${q1.id}"]`, 'נועה, קיבלנו את התלוש — תודה! (נערך)')
  await page.click(`[data-waap="${q1.id}"]`)
  await page.waitForFunction((id) => (S.waApprove.get(id) || {}).status === 'sent', q1.id, { timeout: 15000 })
  const out = sentTo(wa(PC))
  assert(out.length === 1 && out[0] === 'נועה, קיבלנו את התלוש — תודה! (נערך)', 'יצא בדיוק הנוסח הערוך, פעם אחת')
  const ap = await page.evaluate((id) => S.waApprove.get(id), q1.id)
  assert(ap.decidedBy === 'dan' && ap.edited === true, 'נרשם מי אישר ושנערך')

  step('ליד חדש מחוץ לשעות → שאלת הבוט מחכה → ✕ דלג')
  await hook(msg(wa(L1), 'אורן', txt('היי')))
  assert(sentTo(wa(L1)).length === 0, 'לליד לא נשלח כלום')
  await page.waitForFunction((ph) => waApprovePending().some((q) => q.phone === ph), L1, { timeout: 15000 })
  const q2 = (await pending()).find((q) => q.phone === L1)
  await page.waitForSelector(`[data-waskip="${q2.id}"]`); await page.click(`[data-waskip="${q2.id}"]`)
  await page.waitForFunction((id) => (S.waApprove.get(id) || {}).status === 'skipped', q2.id, { timeout: 15000 })
  await page.waitForTimeout(500)
  assert(sentTo(wa(L1)).length === 0, 'דולג — לא יצא')

  step('לצוות — כרגיל (לא באישור)')
  await hook(msg(wa(STAFF), 'צוות', txt('עזרה')))
  assert(sentTo(wa(STAFF)).length >= 1, 'התשובה לאיש הצוות יצאה מיד')

  step('עובד שאינו דן / רמי / ניסים / הדס — לא מאשר')
  const gate = (await ctx.cookies()).filter((k) => k.name !== 'harel_crm_user').map((k) => k.name + '=' + k.value).join('; ')
  const st = await fetch(BASE + '/api/crm/whatsapp', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', cookie: (gate ? gate + '; ' : '') + 'harel_crm_user=' + cookie('e2eother', 'admin', 'עובד אחר') }, body: JSON.stringify({ action: 'approve', id: q2.id }) })
  assert(st.status === 403, 'עובד אחר: 403')

  step('כיבוי בהגדרות → יוצא לבד')
  await page.evaluate(() => write('settings/main', { waApproval: false }, 'update'))
  await page.waitForFunction(() => S.settings.waApproval === false)
  await hook(msg(wa(PC), 'נועה', img('t3.jpg')))
  await new Promise((r) => setTimeout(r, 800))
  assert(sentTo(wa(PC)).length >= 1, 'כבוי — "קיבלנו" לא נכנס לאישור')

  await page.evaluate(() => write('settings/main', { waApproval: true }, 'update'))
  await hook(msg(wa(L1), 'אורן', txt('שוב היי')))
  await page.waitForFunction((ph) => waApprovePending().some((q) => q.phone === ph), L1, { timeout: 15000 })
  await page.evaluate(() => go('wa')); await page.waitForSelector('#waApprove', { timeout: 10000 })
  assert(true, 'גם במסך הוואטסאפ')
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\nוואטסאפ ללקוחות — רק באישור — הכל עבר ✓')
} finally {
  const phones = [PC, L1, STAFF]
  await page.evaluate(async ([CID, saved, phones]) => {
    await write('clients/' + CID, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const l of live(S.leads).filter((l) => phones.includes(normPhone(l.phone)))) await write('leads/' + l.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const m of live(S.waMsgs).filter((m) => phones.includes(m.phone))) await write('waMsgs/' + m.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const q of live(S.waApprove).filter((q) => phones.includes(q.phone))) await write('waApprove/' + q.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const ph of phones) await write('waChats/' + ph, { deletedAt: stamp() }, 'update').catch(() => {})
    if (saved) await write('settings/main', { notifyPhones: saved.notifyPhones, waBot: saved.waBot, waQuiet: saved.waQuiet, waApproval: saved.waApproval }, 'update').catch(() => {})
  }, [CID, saved, phones]).catch(() => {})
  await b.close(); mock.close()
}
