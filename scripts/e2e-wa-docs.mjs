/**
 * מסמכים בוואטסאפ → כרטיס הלקוח (דן 30/11) + עדכונים לבעלים. Green-API מדומה על 127.0.0.1:4597 (גם הקבצים עצמם).
 * השרת כמו ב-e2e-wa-green: GREEN_API_ID_INSTANCE=7107665937 GREEN_API_TOKEN=e2e GREEN_API_HOST=http://127.0.0.1:4597 GREEN_API_WEBHOOK_SECRET=e2e-green-key WA_CLOUD_TOKEN=
 * לקוח שולח תמונה → נשמרת בכרטיס שלו (סריקות + יומן + קישור) · איש צוות שולח בלי כיתוב → "לאיזה כרטיס לקוח?" (פעם אחת לכמה תמונות) →
 * שם שמתאים לכמה → רשימה ממוספרת → "2" → כל מה שממתין נשמר אצל הלקוח השני + אישור · התמונה הבאה (חצי שעה) → ישר לאותו לקוח ·
 * כיתוב עם שם לקוח → ישר אליו · לאיש צוות לא נפתח ליד · בתיבה: "נשמר בכרטיס של" · מייל התראה לדן → גם וואטסאפ לנייד שלו, פעם אחת.
 * מצב יום: "פניות מלקוחות — 48 שעות" (וואטסאפ + מיילים) → לחיצה פותחת את השיחה.
 * נמחק ומוחזר בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import http from 'node:http'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000', KEY = process.env.GREEN_KEY ?? 'e2e-green-key', INST = 7107665937
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }

/* Green-API מדומה + הקבצים (downloadUrl) */
const got = [], RUN = Date.now().toString(36), JPG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex')
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  if (req.url.startsWith('/media/')) { res.setHeader('content-type', req.url.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'); return res.end(req.url.endsWith('.pdf') ? Buffer.from('%PDF-1.4\n%%EOF\n') : JPG) }
  got.push({ m: req.method, u: req.url, body: b ? JSON.parse(b) : null }); res.setHeader('content-type', 'application/json')
  if (req.url === `/waInstance${INST}/sendMessage/e2e`) return res.end(JSON.stringify({ idMessage: 'GDOC' + RUN + '-' + got.length }))
  if (/getStateInstance/.test(req.url)) return res.end(JSON.stringify({ stateInstance: 'authorized' }))
  if (/getWaSettings/.test(req.url)) return res.end(JSON.stringify({ phone: '972502258371' }))
  if (/getSettings/.test(req.url)) return res.end(JSON.stringify({ webhookUrl: '' }))
  if (/setSettings/.test(req.url)) return res.end(JSON.stringify({ saveSettings: true }))
  res.statusCode = 404; res.end('{}') }) })
await new Promise((ok) => mock.listen(4597, '127.0.0.1', ok))

const T = () => Math.floor(Date.now() / 1000)
const hook = (body) => fetch(BASE + '/api/whatsapp/green?key=' + encodeURIComponent(KEY), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())
const msg = (id, wa, name, messageData) => ({ typeWebhook: 'incomingMessageReceived', instanceData: { idInstance: INST, wid: '972502258371@c.us' }, timestamp: T(), idMessage: id + '-' + RUN,
  senderData: { chatId: wa + '@c.us', chatName: name, sender: wa + '@c.us', senderName: name }, messageData })
const img = (file, caption = '') => ({ typeMessage: 'imageMessage', fileMessageData: { downloadUrl: 'http://127.0.0.1:4597/media/' + file, caption, fileName: file, mimeType: 'image/jpeg' } })
const txt = (t) => ({ typeMessage: 'textMessage', textMessageData: { textMessage: t } })
const sentTo = (wa) => got.filter((g) => /sendMessage/.test(g.u) && g.body.chatId === wa + '@c.us').map((g) => g.body.message)

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const C1 = 'e2ewd-c1', C2 = 'e2ewd-c2', C3 = 'e2ewd-c3', PC1 = '0543334466', STAFF = '05099' + String(Date.now()).slice(-5), WSTAFF = '972' + STAFF.slice(1) /* מספר חדש בכל ריצה — מצב השיוך (waPending) רק בשרת */, OWNER = '0509990002'
let saved = null
const leadsToClean = [], phonesToClean = []
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  /* שעות השקט ללקוחות (דן 14/12) כבויות בבדיקה הזו — היא בודקת הודעות אוטומטיות בכל שעה; שעות השקט עצמן: e2e-wa-quiet.mjs */
  await page.evaluate(() => write('settings/main', { waQuiet: { from: '00:00', to: '00:00' }, waApproval: false /* דן 17/12: באישור — נבדק ב-e2e-wa-approve */ }, 'update'))
  saved = await page.evaluate(() => ({ notifyPhones: S.settings.notifyPhones || {}, ownerPhone: S.settings.ownerPhone || '', ownerEmail: S.settings.ownerEmail || '', waOwnerOff: !!S.settings.waOwnerOff, waQuick: S.settings.waQuick || [] }))
  await page.evaluate(async ([C1, C2, C3, PC1, STAFF, OWNER]) => { const base = { createdAt: stamp(), updatedAt: stamp(), division: 'finance', status: 'open', stage: 'submitted', fee: 1000, tags: [], log: [], scans: [], docs: [], waDocs: [] } /* מזהים קבועים: כתיבה מלאה לא מורידה שדות (דן 17/12) — מאפסים במפורש */
    await write('clients/' + C1, { id: C1, name: 'אורית בדיקתוואטס', phone: PC1, email: 'orit-e2e@example.com', ...base })
    await write('clients/' + C2, { id: C2, name: 'יוסי מסמכיםבדיקה', phone: '0543330001', ...base })
    await write('clients/' + C3, { id: C3, name: 'יוסי מסמכיםבדיקה שני', phone: '0543330002', ...base })
    await write('settings/main', { notifyPhones: { ...(S.settings.notifyPhones || {}), e2ewa: STAFF }, ownerPhone: OWNER, ownerEmail: S.settings.ownerEmail || 'owner-e2e@example.com', waOwnerOff: false }, 'update') }, [C1, C2, C3, PC1, STAFF, OWNER])
  await page.waitForFunction(([a, c]) => S.clients.has(a) && S.clients.has(c), [C1, C3])

  step('לקוח שולח תמונה → ישר לכרטיס שלו')
  const r1 = await hook(msg('WD-C1', '972543334466', 'אורית', img('tlush.jpg', 'תלוש אוקטובר')))
  assert(r1.clientId === C1 && r1.doc && r1.doc.ok && /^אורית בדיקתוואטס — תלוש אוקטובר — \d{4}-\d\d-\d\d \d\d\.\d\d\.jpg$/.test(r1.doc.name), 'נשמר: ' + (r1.doc && (r1.doc.name || r1.doc.error)))
  assert(r1.doc.where === 'system' || r1.doc.where === 'drive', 'איפה: ' + r1.doc.where + ' (בלי גוגל מחובר — במערכת)')
  await page.waitForFunction((c) => (S.clients.get(c).scans || []).some((s) => s.key === 'וואטסאפ'), C1, { timeout: 15000 })
  const sc = await page.evaluate((c) => (S.clients.get(c).scans || []).find((s) => s.key === 'וואטסאפ'), C1)
  const f = await page.evaluate(async (u) => { const r = await fetch(u); return { st: r.status, len: (await r.arrayBuffer()).byteLength } }, sc.url)
  assert(f.st === 200 && f.len > 10, 'הקובץ נפתח מהכרטיס (' + sc.url + ')')
  assert(await page.evaluate((c) => (S.clients.get(c).log || []).some((l) => /מסמך מוואטסאפ \(הלקוח\)/.test(l.text)), C1), 'נרשם ביומן הלקוח')

  step('ליד (מספר חדש) שולח מסמך → נשמר בכרטיס הליד (דן 1/12)')
  const LD = '05433' + String(Date.now()).slice(-5)
  const rl = await hook(msg('WD-L1', '972' + LD.slice(1), 'ליד מסמכים', img('id.jpg', 'ת״ז')))
  assert(rl.createdLead && rl.leadId && rl.doc && rl.doc.ok, 'נשמר אצל הליד: ' + JSON.stringify(rl.doc))
  assert(rl.doc.where === 'drive' || (rl.doc.where === 'system' && rl.doc.driveErr), 'דרייב, או במערכת עם הסיבה: ' + (rl.doc.driveErr || 'דרייב'))
  await page.waitForFunction((id) => { const l = S.leads.get(id); return l && (l.scans || []).some((x) => x.key === 'וואטסאפ') && (l.log || []).some((x) => /מסמך מוואטסאפ \(הליד\)/.test(x.text)) }, rl.leadId, { timeout: 15000 }); assert(true, 'בכרטיס הליד: סריקה + יומן')
  leadsToClean.push(rl.leadId); phonesToClean.push(LD)

  step('איש צוות שולח בלי כיתוב → שאלה אחת לכמה תמונות')
  const a1 = await hook(msg('WD-S1', WSTAFF, 'צוות', img('a.jpg')))
  assert(a1.staff === 'e2ewa' && !a1.createdLead && !a1.leadId && a1.doc.action === 'asked', 'לא נפתח ליד; נשאל לאיזה לקוח')
  const a2 = await hook(msg('WD-S2', WSTAFF, 'צוות', { typeMessage: 'documentMessage', fileMessageData: { downloadUrl: 'http://127.0.0.1:4597/media/b.pdf', fileName: 'דף בנק.pdf', mimeType: 'application/pdf' } }))
  assert(a2.doc.action === 'asked', 'גם המסמך השני ממתין')
  const asks = sentTo(WSTAFF).filter((m) => /לאיזה כרטיס לקוח/.test(m))
  assert(asks.length === 1, 'נשאל פעם אחת בלבד: ' + asks.join(' | '))

  step('תשובה בשם שמתאים לשניים → רשימה ממוספרת → "2"')
  const q = await hook(msg('WD-S3', WSTAFF, 'צוות', txt('יוסי מסמכיםבדיקה')))
  const list = sentTo(WSTAFF).at(-1)
  assert(q.doc.action === 'asked' && /1\. יוסי מסמכיםבדיקה · 0543330001/.test(list) && /2\. יוסי מסמכיםבדיקה שני/.test(list), 'רשימה: ' + list.replace(/\n/g, ' / '))
  const pick = await hook(msg('WD-S4', WSTAFF, 'צוות', txt('2')))
  assert(pick.doc.action === 'saved' && pick.doc.clientId === C3, 'נבחר הלקוח השני')
  const ok = sentTo(WSTAFF).at(-1)
  assert(/2 מסמכים נשמרו בכרטיס של יוסי מסמכיםבדיקה שני/.test(ok), 'אישור בוואטסאפ: ' + ok)
  await page.waitForFunction((c) => (S.clients.get(c).scans || []).filter((s) => s.key === 'וואטסאפ').length === 2, C3, { timeout: 15000 })
  const names = await page.evaluate((c) => S.clients.get(c).scans.map((s) => s.name), C3)
  assert(names.some((n) => /— דף בנק — .*\.pdf$/.test(n)) && names.some((n) => /— תמונה — .*\.jpg$/.test(n)), 'בשם הלקוח: ' + names.join(' | '))

  step('התמונה הבאה (תוך חצי שעה) → ישר לאותו לקוח; כיתוב עם שם → ללקוח שבכיתוב')
  const n1 = await hook(msg('WD-S5', WSTAFF, 'צוות', img('c.jpg')))
  assert(n1.doc.action === 'saved' && n1.doc.clientId === C3, 'אותו לקוח בלי לשאול')
  const n2 = await hook(msg('WD-S6', WSTAFF, 'צוות', img('d.jpg', 'אורית בדיקתוואטס — ת״ז')))
  assert(n2.doc.action === 'saved' && n2.doc.clientId === C1, 'לפי הכיתוב — אורית')
  assert(await page.evaluate((ph) => !live(S.leads).some((l) => normPhone(l.phone) === ph), STAFF), 'אין ליד לטלפון של הצוות')

  step('בתיבת הוואטסאפ: איפה המסמך נשמר')
  await page.waitForFunction(([ph, run]) => S.waChats.has(ph) && S.waMsgs.has('in-WD-S6-' + run), [STAFF, RUN], { timeout: 15000 })
  await page.evaluate((ph) => { S.f.leadView = 'wa'; S.f.waChat = ph; go('leads') }, STAFF)
  await page.waitForSelector('.wamain .wab.in')
  const box = await page.locator('.wamain').textContent()
  assert(/נשמר בכרטיס של אורית בדיקתוואטס/.test(box) && /נשמר בכרטיס של יוסי מסמכיםבדיקה שני/.test(box), 'בתיבה: "נשמר בכרטיס של…"')

  step('עדכונים לבעלים: מייל התראה לדן → גם וואטסאפ לנייד שלו, פעם אחת')
  const before = sentTo('972509990002').length
  await page.evaluate(async (run) => { const to = [S.settings.ownerEmail]; for (let i = 0; i < 2; i++) await sendMail({ to, subject: '[הר-אל] דחוף: בדיקה ' + run, html: mailWrap('דחוף: בדיקה ' + run, '<p>הלקוח ביקש לחזור אליו היום</p>'), kind: 'alert', ref: 'e2e-' + run }) }, RUN)
  await new Promise((ok) => setTimeout(ok, 2500))
  const ow = sentTo('972509990002').slice(before)
  assert(ow.length === 1 && ow[0].startsWith('*דחוף: בדיקה ' + RUN + '*') && /הלקוח ביקש לחזור אליו היום/.test(ow[0]) && !/</.test(ow[0]), 'וואטסאפ לדן: ' + (ow[0] || '').replace(/\n/g, ' / '))
  await page.evaluate(async (run) => sendMail({ to: ['someone-else@example.com'], subject: 'x', html: '<p>x</p>', kind: 'alert', ref: 'e2e-x-' + run }), RUN)
  await new Promise((ok) => setTimeout(ok, 1500))
  assert(sentTo('972509990002').length === before + 1, 'מייל לאחר — בלי וואטסאפ לדן')
  step('כרטיס הלקוח: 💬 וואטסאפ → נוסח מוכן → עריכה → שליחה → ביומן הלקוח; נוסח קבוע חדש')
  await page.evaluate((id) => go('client', id), C1); await page.waitForSelector('[data-wacli]')
  await page.click('[data-wacli]'); await page.waitForSelector('#d_watxt')
  await page.click('[data-waq="status"]')
  const filled = await page.inputValue('#d_watxt')
  assert(/^שלום אורית,\nעדכון קצר: התיק שלך נמצא כעת בשלב "הוגש לגוף מממן"/.test(filled) && !/\{/.test(filled), 'הנוסח התמלא: ' + filled.replace(/\n/g, ' / '))
  await page.fill('#d_watxt', filled + '\nנשמח לדבר מחר ' + RUN)
  await page.fill('#d_waqlabel', 'בדיקה ' + RUN); await page.click('[data-act="waqSave"]')
  await page.waitForFunction((run) => (S.settings.waQuick || []).some((q) => q.label === 'בדיקה ' + run && q.text.startsWith('שלום {שם},')), RUN, { timeout: 10000 }); assert(true, 'נוסח קבוע נשמר עם {שם}')
  const nC = sentTo('972543334466').length
  await page.click('#dsave'); await page.waitForFunction(() => !document.querySelector('#d_watxt'), null, { timeout: 15000 })
  const last = sentTo('972543334466')
  assert(last.length === nC + 1 && last.at(-1).includes('נשמח לדבר מחר ' + RUN), 'נשלח מהמספר של העסק, כולל העריכה')
  await page.waitForFunction(([c, run]) => (S.clients.get(c).log || []).some((l) => /^💬 וואטסאפ לאורית בדיקתוואטס: /.test(l.text) && l.text.includes(run) && !l.auto), [C1, RUN], { timeout: 10000 }); assert(true, 'נרשם ביומן הלקוח')
  await page.waitForFunction(([c, run]) => live(S.waMsgs).some((m) => m.dir === 'out' && m.clientId === c && m.text.includes(run)), [C1, RUN], { timeout: 10000 }); assert(true, 'ובהיסטוריית השיחה בכרטיס')
  await page.click('[data-wacli]'); await page.waitForSelector('#d_watxt'); await page.click('[data-act="waCliOwn"]').catch(() => {})
  assert(await page.locator('#layer button[data-waq]', { hasText: 'בדיקה ' + RUN }).count() === 1, 'הנוסח החדש ברשימה')
  await page.locator('#layer button[data-waq]', { hasText: 'בדיקה ' + RUN }).click()
  assert((await page.inputValue('#d_watxt')).startsWith('שלום אורית,'), 'הנוסח הקבוע מתמלא בשם הלקוח')
  await page.fill('#d_watxt', 'שלום {בדיקה}'); await page.click('#dsave')
  assert(/משתנה שלא התמלא: \{בדיקה\}/.test(await page.locator('#derr').textContent()), 'משתנה שלא התמלא — לא נשלח')
  await page.click('#layer [data-close]')
  step('מצב יום: פניות מלקוחות ב-48 שעות — וואטסאפ המשותף + מיילים (Gmail מדומה בדף) → לשיחה')
  await page.evaluate(() => { const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString()
    gmail = async (tool) => tool !== 'search_threads' ? {} : { threads: [
      { id: 'thE2E1', viewUrl: 'https://mail.google.com/mail/#all/thE2E1', messages: [{ subject: 'שלחתי את דפי החשבון', sender: 'orit-e2e@example.com', toRecipients: ['finance@example.com'], date: ago(3), snippet: 'מצורפים 3 חודשים אחרונים' }] },
      { id: 'thE2E2', messages: [{ subject: 'הצעת מחיר', sender: 'vendor@example.com', date: ago(1) }] }] }
    S.dayMail = null; go('day') })
  await page.waitForSelector('#dayInbox'); await page.waitForFunction(() => /שלחתי את דפי החשבון/.test(document.querySelector('#dayInbox').textContent), null, { timeout: 15000 })
  const inbox = await page.locator('#dayInbox').textContent()
  assert(/אורית בדיקתוואטס/.test(inbox) && /ממתין לתשובה/.test(inbox) && !/הצעת מחיר/.test(inbox), 'מייל מהלקוחה (ספק — לא) · ממתין לתשובה')
  assert(await page.locator('#dayInbox [data-waopen="' + PC1 + '"]').count() >= 1, 'השיחה בוואטסאפ של אורית ברשימה')
  assert(await page.locator('#dayInbox a[href="https://mail.google.com/mail/#all/thE2E1"]').count() === 1, 'קישור ישיר לשרשור ב-Gmail')
  await page.locator('#dayInbox button.btn[data-waopen="' + PC1 + '"]').click(); await page.waitForSelector('.wamain .wab')
  assert(await page.evaluate((ph) => S.f.waCur === ph && S.f.leadView === 'wa', PC1) && /אורית בדיקתוואטס/.test(await page.locator('.wamain header').textContent()), 'לחיצה → השיחה עם אורית, עם תיבת תשובה')
  assert(await page.locator('.wamain #waTxt').count() === 1, 'אפשר להמשיך מול הלקוחה מאותו מסך')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nמסמכים בוואטסאפ + עדכונים לבעלים — הכל עבר ✓')
} finally {
  await page.evaluate(async ([ids, saved, phones]) => {
    for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const m of live(S.waMsgs).filter((m) => phones.includes(m.phone))) await write('waMsgs/' + m.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const ph of phones) await write('waChats/' + ph, { deletedAt: stamp() }, 'update').catch(() => {})
    if (saved) await write('settings/main', saved, 'update').catch(() => {})
  }, [['clients/' + C1, 'clients/' + C2, 'clients/' + C3, ...leadsToClean.map((l) => 'leads/' + l)], saved, [PC1, STAFF, OWNER, ...phonesToClean]]).catch((e) => console.error('ניקוי:', e.message))
  await b.close(); mock.close()
}
