/**
 * וואטסאפ אוטומטי ללידים (דן 8/12). Green-API מדומה על 127.0.0.1:4597 (השרת כמו ב-e2e-wa-green; JOBS_SECRET; crm_mode=live זמני).
 * 🔁 פולו אפ: N ביום (2 בבדיקה), מהחדש לישן, הנוסח של דן · 👋 ליד חדש: הודעת פתיחה פעם אחת לכל ליד שנכנס אחרי ההפעלה (לא ישנים, לא נדל״ן) ·
 * תשובות: "כן" → 🔥 A — עבר חימום וואטסאפ + משימה + סינון · "לא" → "פרטי כל מטרה", בלי משימה · אחר → משימה, הסטטוס לא משתנה · 390px. נתונים סינתטיים; נמחק בסוף.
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
/* פולו אפ: F1 חדש · F2 · F3 ישן · ליד חדש: N1 (יענה כן) · N2 (לא) · N3 (אחר) · N4 ישן (לפני ההפעלה) · N5 נדל״ן */
const K = ['11', '12', '13', '21', '22', '23', '24', '25'], [F1, F2, F3, N1, N2, N3, N4, N5] = K.map(ID), [PF1, PF2, PF3, PN1, PN2, PN3, PN4, PN5] = K.map((k) => '05' + k + T.slice(-7))
const ALL = [F1, F2, F3, N1, N2, N3, N4, N5], PHONES = [PF1, PF2, PF3, PN1, PN2, PN3, PN4, PN5]
let saved = null, others = []
try {
  await sql`insert into settings (key, value, description) values ('crm_mode', ${sql.json('live')}, 'e2e') on conflict (key) do update set value = excluded.value`
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  /* שעות השקט ללקוחות (דן 14/12) כבויות בבדיקה הזו — היא בודקת הודעות אוטומטיות בכל שעה; שעות השקט עצמן: e2e-wa-quiet.mjs */
  await page.evaluate(() => write('settings/main', { waQuiet: { from: '00:00', to: '00:00' }, waApproval: false /* דן 17/12: באישור — נבדק ב-e2e-wa-approve */ }, 'update'))
  saved = await page.evaluate(() => ({ waRamp: S.settings.waRamp || null, warm: S.settings.warm || null, waBot: S.settings.waBot || null, waNa: S.settings.waNa || null, waFu: S.settings.waFu || null, waNew: S.settings.waNew || null }))
  others = await page.evaluate(() => live(S.leads).filter((l) => dCand('fu', l) || dCand('na', l)).map((l) => l.id))
  await page.evaluate(async (ids) => { for (const id of ids) await write('leads/' + id, { waOptOut: true }, 'update') }, others)
  await page.evaluate(async ([I, P]) => {
    const d = (k) => new Date(Date.now() - k * 864e5).toISOString()
    await write('settings/main', { waRamp: { on: false }, warm: { on: false }, waNa: { on: false }, waFu: null, waNew: null, waBot: { docType: false, ack: false, leadBot: false, cmds: true, hours: { days: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((x) => [x, ['00:00', '23:59']])) } } }, 'update')
    const L = (i, name, extra) => write('leads/' + I[i], { id: I[i], name, phone: P[i], division: 'finance', stage: 'followup', log: [], ...extra })
    await L(0, 'פזית חדשה', { createdAt: d(1), updatedAt: d(1) }); await L(1, 'פנחס אמצע', { createdAt: d(5), updatedAt: d(5) }); await L(2, 'פרץ ישן', { createdAt: d(10), updatedAt: d(10) })
    S.division = 'finance' }, [ALL, PHONES])
  await page.waitForFunction((I) => I.slice(0, 3).every((i) => S.leads.has(i)), ALL)

  step('🔁 פולו אפ: 2 ביום, מהחדש לישן')
  await page.evaluate(() => { S.f.leadView = 'warm'; go('leads') }); await page.waitForSelector('#fuCard')
  await page.fill('[data-dper="fu"]', '2'); await page.dispatchEvent('[data-dper="fu"]', 'change'); await page.waitForFunction(() => S.settings.waFu && S.settings.waFu.perDay === 2, null, { timeout: 10000 })
  const q = await page.evaluate(() => dQueue('fu').map((l) => l.id)); assert(q[0] === F1 && q[1] === F2 && q[2] === F3, 'התור: מהחדש לישן')
  assert(/^היי פזית,\s*דיברת איתנו בעבר בנוגע להלוואה כנגד נכס/.test(await page.textContent('#fuPreview')), 'תצוגה מקדימה: "היי פזית, דיברת איתנו בעבר…"')
  await page.check('[data-don="fu"]')
  await page.waitForFunction(([a, c]) => [a, c].every((i) => S.leads.get(i).warm && S.leads.get(i).warm.seq === 'fu'), [F1, F2], { timeout: 15000 }).catch(() => page.click('[data-dgo="fu"]'))
  await page.waitForFunction(([a, c]) => [a, c].every((i) => S.leads.get(i).warm && S.leads.get(i).warm.seq === 'fu' && S.leads.get(i).warm.on) && S.settings.waFu.lastDay === today(), [F1, F2], { timeout: 15000 })
  assert(await page.evaluate((c) => !S.leads.get(c).warm, F3), 'נבחרו 2 החדשים; הישן — מחר')

  step('👋 ליד חדש: הפעלה (כל השעות + שבת בבדיקה) → לידים שנכנסים מעכשיו')
  await page.check('[data-newon]'); await page.waitForFunction(() => S.settings.waNew && S.settings.waNew.on && S.settings.waNew.since, null, { timeout: 10000 })
  await page.fill('[data-newfrom]', '0'); await page.dispatchEvent('[data-newfrom]', 'change'); await page.waitForFunction(() => S.settings.waNew.from === 0, null, { timeout: 10000 })
  await page.fill('[data-newto]', '24'); await page.dispatchEvent('[data-newto]', 'change'); await page.waitForFunction(() => S.settings.waNew.to === 24, null, { timeout: 10000 })
  await page.check('[data-newshab]'); await page.waitForFunction(() => S.settings.waNew.shabbat === true, null, { timeout: 10000 })
  await page.evaluate(async ([I, P]) => {
    const now = stamp(), old = new Date(Date.now() - 2 * 864e5).toISOString()
    const L = (i, name, extra) => write('leads/' + I[i], { id: I[i], name, phone: P[i], division: 'finance', stage: 'new', log: [], createdAt: now, updatedAt: now, ...extra })
    await L(3, 'נעמה כן'); await L(4, 'נתן לא'); await L(5, 'נורית אחר'); await L(6, 'נחום ישן', { createdAt: old, updatedAt: old }); await L(7, 'נאוה נדלן', { division: 'realestate' }) }, [ALL, PHONES])
  await page.waitForFunction((I) => I.every((i) => S.leads.has(i)), ALL)

  step('הג׳וב: פולו אפ ל-2 + פתיחה לחדשים — פעם אחת')
  const j1 = await job(); assert(j1.detail && j1.detail.sent >= 2 && j1.detail.welcomed === 3, 'הג׳וב: ' + JSON.stringify(j1.detail || j1))
  const f1 = sentTo(PF1)
  assert(f1.length === 1 && f1[0] === 'היי פזית,\nדיברת איתנו בעבר בנוגע להלוואה כנגד נכס. רציתי לבדוק אם זה רלוונטי עבורך?\n\nהר-אל פתרונות מימון חכמים\n\nלהסרה השב/י "הסר"', 'פולו אפ לפזית: ' + (f1[0] || '').replace(/\n/g, ' / '))
  assert(sentTo(PF2).length === 1 && !sentTo(PF3).length, 'פולו אפ: גם לפנחס, לא לפרץ (מחר)')
  const n1 = sentTo(PN1)
  assert(n1.length === 1 && n1[0] === 'היי נעמה,\nהשארת אצלנו פנייה בנוגע להלוואה.\nנשמח לבדוק עבורך אפשרות להלוואה כנגד נכס, בריבית אטרקטיבית ובסכומים החל מ־200,000 ₪.\n\nההלוואה יכולה לשמש לאיחוד הלוואות או לכל מטרה, ולסייע בריכוז ההחזרים להחזר חודשי אחד, ברור ומסודר.\n\nהאם זה רלוונטי עבורך?\n\nלהסרה השב/י "הסר"', 'פתיחה לנעמה: ' + (n1[0] || '').replace(/\n/g, ' / '))
  assert(sentTo(PN2).length === 1 && sentTo(PN3).length === 1 && !sentTo(PN4).length && !sentTo(PN5).length, 'פתיחה גם לנתן ולנורית · לא לנחום (נכנס לפני ההפעלה) · לא לנדל״ן')
  await job(); assert(sentTo(PF1).length === 1 && sentTo(PN1).length === 1, 'ריצה שנייה — לא שולח שוב')

  step('תשובות: "כן" → 🔥 A עבר חימום · "לא" → פרטי כל מטרה · אחר → משימה')
  await new Promise((r) => setTimeout(r, 1100))
  await hook(PN1, 'נעמה', 'כן, רלוונטי'); await hook(PN2, 'נתן', 'לא תודה'); await hook(PN3, 'נורית', 'מי זה?'); await hook(PF1, 'פזית', 'כן')
  await page.waitForFunction(([a, c, d, f]) => S.leads.get(a).waCat === 'hot' && S.leads.get(c).waCat === 'any' && S.leads.get(d).warm.stopWhy === 'replied' && S.leads.get(f).waCat === 'hot', [N1, N2, N3, F1], { timeout: 20000 })
  const r = await page.evaluate(([a, c, d]) => { const tk = (i) => live(S.tasks).find((k) => k.leadId === i && k.ruleKey === 'warm-reply:' + i);
    return { aG: leadGradeOf(S.leads.get(a)).g, aT: (tk(a) || {}).title, cT: !!tk(c), cOpt: !!S.leads.get(c).waOptOut, dT: !!tk(d), dCat: S.leads.get(d).waCat || null, dSt: S.leads.get(d).stage } }, [N1, N2, N3])
  assert(r.aG === 'A' && /ענה "כן" — ליד A שעבר חימום/.test(r.aT || ''), 'כן → סיווג A + משימה: ' + r.aT)
  assert(!r.cT && !r.cOpt, 'לא → "פרטי כל מטרה", בלי משימה, לא הסרה')
  assert(r.dT && !r.dCat && r.dSt === 'new', 'אחר → משימה, בלי קטגוריה, נשאר "חדש"')

  step('ברשימת הלידים: התווית + סינון')
  await page.evaluate(() => { S.f.leadView = 'list'; S.f.leadGrade = 'hot'; S.f.leadSt = ''; S.f.leadQ = ''; go('leads') }); await page.waitForTimeout(500)
  let t = await page.textContent('main')
  assert(t.includes('נעמה כן') && t.includes('פזית חדשה') && !t.includes('נתן לא') && /עבר חימום וואטסאפ/.test(t), 'סינון "🔥 A — עבר חימום וואטסאפ": נעמה ופזית')
  await page.evaluate(() => { S.f.leadGrade = 'any'; render() }); await page.waitForTimeout(300); t = await page.textContent('main')
  assert(t.includes('נתן לא') && !t.includes('נעמה כן') && t.includes('פרטי כל מטרה'), 'סינון "פרטי כל מטרה": נתן')
  await page.evaluate(() => { S.f.leadGrade = ''; S.f.leadView = 'warm'; render() }); await page.waitForSelector('#newCard')
  assert(/ענו "כן" 1 · "לא" 1/.test(await page.textContent('#newCard')), 'בכרטיס 👋: ענו "כן" 1 · "לא" 1')
  step('🛡️ הדרגה: התקרה של היום מלאה → ליד חדש מחכה · מעלים את התקרה → יוצא')
  const N6 = ID('26'), PN6 = '0526' + T.slice(-6)
  ALL.push(N6); PHONES.push(PN6)
  await page.evaluate(async () => { await write('settings/main', { waRamp: { on: true, since: today(), start: 1000, step: 0, max: 1000 } }, 'update') })
  const j0 = await job(), s0 = j0.detail.ramp.sentToday
  assert(s0 >= 5, 'נספרו ההודעות האוטומטיות של היום: ' + s0)
  await page.evaluate(async (s0) => { await write('settings/main', { waRamp: { on: true, since: today(), start: Math.max(1, s0), step: 10, max: 120 } }, 'update') }, s0)
  await page.evaluate(async ([id, ph]) => { await write('leads/' + id, { id, name: 'נגה הדרגה', phone: ph, division: 'finance', stage: 'new', log: [], createdAt: stamp(), updatedAt: stamp() }) }, [N6, PN6])
  await page.waitForFunction((id) => S.leads.has(id), N6)
  const j2 = await job()
  assert(s0 >= 1 && j2.detail.ramp.cap === Math.max(1, s0) && j2.detail.ramp.quota === 0 && j2.detail.welcomed === 0 && !sentTo(PN6).length, 'התקרה מלאה (' + j2.detail.ramp.sentToday + '/' + j2.detail.ramp.cap + ') → הליד החדש מחכה')
  await page.evaluate(async (s0) => { await write('settings/main', { waRamp: { on: true, since: today(), start: s0 + 1, step: 10, max: 120 } }, 'update') }, s0)
  const j3 = await job(); assert(j3.detail.welcomed === 1 && sentTo(PN6).length === 1, 'מקום אחד בתקרה → ההודעה יצאה')
  await page.evaluate(() => render()); await page.waitForSelector('#rampCard')
  const rc = await page.textContent('#rampCard'); assert(/הדרגה/.test(rc) && new RegExp('נשלחו \\d+ מתוך ' + (s0 + 1)).test(rc) && /יום 1: /.test(rc), 'כרטיס 🛡️: "נשלחו X מתוך ' + (s0 + 1) + '" + התוכנית לפי ימים')
  await page.waitForFunction(() => rampToday().room === 0, null, { timeout: 15000 }); await page.evaluate(() => render())
  assert(await page.evaluate(() => rampToday().room === 0 && document.querySelector('[data-dgo="na"]').disabled), 'התקרה מלאה → "בחר עכשיו" כבוי (לא בוחרים יותר ממה שאפשר לשלוח)')
  await page.setViewportSize({ width: 390, height: 860 }); await page.evaluate(() => render()); await page.waitForTimeout(300)
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(ov <= 1, 'ב-390px אין גלילה לרוחב (' + ov + ')')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nוואטסאפ אוטומטי ללידים — הכל עבר ✓')
} finally {
  await page.evaluate(async ([ids, saved, phones, others]) => {
    for (const l of ids) await write('leads/' + l, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const l of others) await write('leads/' + l, { waOptOut: false }, 'update').catch(() => {})
    for (const t of live(S.tasks).filter((t) => ids.includes(t.leadId))) await write('tasks/' + t.id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const m of live(S.waMsgs).filter((m) => phones.includes(m.phone))) await write('waMsgs/' + m.id, { deletedAt: stamp() }, 'update').catch(() => {})
    if (saved) await write('settings/main', saved, 'update').catch(() => {}) }, [ALL, saved, PHONES, others]).catch((e) => console.error('ניקוי:', e.message))
  await sql`update settings set value = ${sql.json(mode0 ? mode0.value : 'mirror')} where key = 'crm_mode'`.catch((e) => console.error('crm_mode:', e.message))
  await sql.end(); await b.close(); mock.close()
}
