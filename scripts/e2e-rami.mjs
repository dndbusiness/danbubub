/**
 * בדיקת קצה-לקצה — דן 14/12: "רמי מדבר עם הלידים של אפטר יו …"
 *   הגדרות: משתמש רמי (מוקד) · "לידים של ספק" = אפטר יו → רמי רואה רק את לידי אפטר יו שעוד לא שויכו (ושלו)
 *   ✅ אימות פרטים: מה שהספק שלח מוצג לאימות → נכס / הכנסה / הלוואות / החזר / כמה צריך / מה מחפש → נשמר ב"הכר את הלקוח"
 *   💳 הלוואה פרטית (עד 150K) → "שמור והחתם": סוג פרטית, הסכום בטופס, ההסכם הקבוע lib:finance-private-loan, שכ״ט = סכום × אחוז, שטר = שכ״ט + מע״מ
 *   איחוד הלוואות → 🔥 ליד רותח לניסים: עובר אליו, משימה להיום, וואטסאפ לנייד של ניסים (Green מדומה), ויוצא מהרשימה של רמי
 *   נתונים סינתטיים. השרת כמו ב-e2e-wa-green (Green מדומה על 127.0.0.1:4597).
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-rami.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import http from 'node:http'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000', INST = 7107665937
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const got = [], RUN = Date.now().toString(36), T = String(Date.now()).slice(-6)
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  res.setHeader('content-type', 'application/json'); got.push({ u: req.url, body: b ? JSON.parse(b) : null })
  if (req.url === `/waInstance${INST}/sendMessage/e2e`) return res.end(JSON.stringify({ idMessage: 'GR' + RUN + '-' + got.length }))
  if (/getStateInstance/.test(req.url)) return res.end(JSON.stringify({ stateInstance: 'authorized' }))
  if (/getWaSettings/.test(req.url)) return res.end(JSON.stringify({ phone: '972502258371' }))
  if (/getSettings/.test(req.url)) return res.end(JSON.stringify({ webhookUrl: '' }))
  if (/setSettings/.test(req.url)) return res.end(JSON.stringify({ saveSettings: true }))
  res.statusCode = 404; res.end('{}') }) })
await new Promise((ok) => mock.listen(4597, '127.0.0.1', ok))
const PN = '0523' + T, toWa = (p) => '972' + p.slice(1) + '@c.us', sentTo = (p) => got.filter((g) => /sendMessage/.test(g.u) && g.body && g.body.chatId === toWa(p)).map((g) => g.body.message)
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const ID = (k) => 'e2erami-' + k + '-' + RUN
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const open = async (k, r, l, w = 1280) => { const ctx = await b.newContext({ viewport: { width: w, height: 900 }, timezoneId: 'Asia/Jerusalem' }); await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(k, r, l), url: BASE }])
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
  await page.addInitScript(([k, l]) => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: k, label: l })) }, [k, l])
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 }); return { page, errs, ctx } }
let dan, saved = null
try {
  step('דן: משתמש רמי (מוקד) — לידים של ספק: אפטר יו · נייד לניסים · 4 לידים')
  dan = await open('dan', 'owner', 'דן')
  saved = await dan.page.evaluate(() => ({ users: S.settings.users || [], notifyPhones: S.settings.notifyPhones || {}, waQuiet: S.settings.waQuiet || null }))
  await dan.page.evaluate(async ([PN, RUN]) => {
    const ID = (k) => 'e2erami-' + k + '-' + RUN
    const us = (S.settings.users || []).filter((u) => normUser(u.username) !== 'rami')
    await write('settings/main', { users: [...us, { username: 'rami', resp: 'rami', label: 'רמי', role: 'center', divisions: ['finance'] }], notifyPhones: { ...(S.settings.notifyPhones || {}), nissim: PN }, waQuiet: { from: '00:00', to: '00:00' }, waApproval: false /* דן 17/12: באישור — נבדק ב-e2e-wa-approve */ }, 'update')
    const L = (k, name, extra) => write('leads/' + ID(k), { id: ID(k), name, phone: '05' + String(Math.floor(Math.random() * 9e7) + 1e7).slice(0, 8), division: 'finance', stage: 'new', createdAt: stamp(), updatedAt: stamp(), ...extra })
    await L('priv', 'יוסי פרטי', { source: 'api', marketer: 'אפטר יו', channel: 'אפטר יו' })
    await write('intakes/' + ID('priv'), { id: ID('priv'), clientId: ID('priv'), kind: 'property', request: { amount: 100000 }, property: { type: 'apartment' }, borrowers: [{ name: 'יוסי פרטי', income: 12000 }, {}], balLoans: 40000, updatedAt: stamp() })
    await L('cons', 'רונית איחוד', { source: 'api', marketer: 'אפטר יו', channel: 'אפטר יו' })
    await L('avi', 'משה אבינועם', { source: 'manual', marketer: 'אבינועם' })
    await L('had', 'אפטר יו של הדס', { source: 'api', marketer: 'אפטר יו', channel: 'אפטר יו', resp: 'hadas' })
  }, [PN, RUN])
  await dan.page.evaluate(() => go('settings')); await dan.page.waitForSelector('[data-leadsup="rami"]', { timeout: 15000 })
  await dan.page.selectOption('[data-leadsup="rami"]', 'אפטר יו')
  await dan.page.waitForFunction(() => ((S.settings.users || []).find((u) => u.username === 'rami') || {}).leadSup === 'אפטר יו', null, { timeout: 10000 })
  assert(true, 'הגדרות ← הרשאות: "לידים של ספק" לרמי = אפטר יו')
  await dan.page.waitForFunction(() => (S.settings.signLibrary || []).some((t) => t.key === 'lib:finance-private-loan'), null, { timeout: 20000 })
  const lib = await dan.page.evaluate(() => { const t = S.settings.signLibrary.find((x) => x.key === 'lib:finance-private-loan'); return { title: t.title, draft: isSignDraft(t.body), cap: /11%/.test(t.body), commit: /אישור עקרוני/.test(t.body) && /ליטול את ההלוואה/.test(t.body), fields: ['amount', 'fee_percent', 'fee'].every((f) => t.body.includes('{{' + f + '}}')) } })
  assert(lib.cap && lib.commit && lib.fields, 'הסכם "' + lib.title + '" בספרייה: תקרת ריבית 11%, התחייבות אחרי אישור עקרוני, סכום / אחוז / שכ״ט')
  assert(lib.draft, 'נכנס כטיוטה — לא נשלח עד שדן מאשר את הנוסח בהגדרות')

  step('רמי נכנס: רואה רק את לידי אפטר יו שעוד לא שויכו')
  const rami = await open('rami', 'center', 'רמי')
  const vis = await rami.page.evaluate((ids) => ids.map((id) => leadVisible(S.leads.get(id))), [ID('priv'), ID('cons'), ID('avi'), ID('had')])
  assert(vis.join(',') === 'true,true,false,false', 'רמי: אפטר יו לא משויך — כן · אבינועם — לא · אפטר יו של הדס — לא (' + vis.join(',') + ')')

  step('✅ אימות: מה שהספק שלח מוצג → מאמת ומשלים → 💳 פרטית 120K → שמור והחתם')
  await rami.page.evaluate((id) => go('lead', id), ID('priv')); await rami.page.waitForSelector('#vcard', { timeout: 15000 })
  const card = await rami.page.textContent('#vcard')
  assert(/לפי הספק \/ שיחה קודמת: כן/.test(card) && /12,000/.test(card) && /100,000/.test(card), 'מה שהספק שלח — מוצג לאימות (נכס: כן, הכנסה 12,000, סכום 100,000)')
  const fillQ = async (q, v) => { await rami.page.fill('[data-vi="' + ID('priv') + '|' + q + '"]', v) }
  await fillQ('income', '15000'); await fillQ('pay', '2500'); await fillQ('amount', '120000'); await fillQ('need', 'רוצה לסגור מינוס ולשפץ מטבח')
  await rami.page.click('[data-vq="' + ID('priv') + '|purpose|private"]')
  await rami.page.waitForSelector('[data-vsign="' + ID('priv') + '|פרטית"]'); assert(/להחתים על הסכם — פרטית/.test(await rami.page.textContent('#vcard')) && /על בסיס הצלחה/.test(await rami.page.textContent('#vcard')), 'עד 150K → "להחתים על הסכם — פרטית" + המשפט על בסיס הצלחה')
  await rami.page.click('[data-vsign="' + ID('priv') + '|פרטית"]')
  await rami.page.waitForFunction((id) => { const l = S.leads.get(id); return l && l.ctype === 'פרטית' && l.sign && l.sign.amount === '120000' && l.verify }, ID('priv'), { timeout: 15000 })
  const ik = await rami.page.evaluate((id) => { const x = S.intakes.get(id); return { inc: x.borrowers[0].income, loans: x.balLoans, pay: x.oblLoans, amt: x.request.amount, pur: x.request.purpose, free: x.freeText || '', prop: x.property.type } }, ID('priv'))
  assert(ik.inc === 15000 && ik.loans === 40000 && ik.pay === 2500 && ik.amt === 120000 && ik.pur === 'any' && /לסגור מינוס/.test(ik.free) && ik.prop === 'apartment', 'נשמר ב"הכר את הלקוח": הכנסה 15,000 · הלוואות 40,000 · החזר 2,500 · צריך 120,000 · מה שאמר (במלל החופשי)')
  await rami.page.waitForFunction(() => document.querySelector('[data-leadctype="פרטית"][aria-pressed="true"]'), null, { timeout: 15000 })
  assert(await rami.page.waitForFunction(() => $('signdet') && $('signdet').open, null, { timeout: 10000 }).then(() => true, () => false), 'טופס החתימה נפתח לבד, עם 💳 פרטית מסומן')
  await rami.page.fill('[data-leadsign="feePct"]', '3'); await rami.page.dispatchEvent('[data-leadsign="feePct"]', 'change'); await rami.page.waitForTimeout(600)
  const sd = await rami.page.evaluate((id) => { const o = leadSignObj(S.leads.get(id)), d = signDefaults(o), fx = signFixedOf(o); return { key: fx && fx.key, pct: d.fee_percent, amount: d.amount, fee: d.fee, note: (signNoteDefault(o, fx && fx.key) || {}).amount, vat: n(S.settings.vatRate) } }, ID('priv'))
  assert(sd.key === 'lib:finance-private-loan', 'ההסכם הקבוע ל💳 פרטית: הסכם ההלוואה הפרטית')
  assert(sd.pct === '3' && /120,000/.test(sd.amount) && /3,600/.test(sd.fee), 'בהסכם: סכום 120,000 · 3% · שכ״ט ' + sd.fee)
  assert(Number(sd.note) === Math.round(3600 * (1 + sd.vat)), 'שטר החוב מסומן מראש: שכ״ט + מע״מ = ' + sd.note)

  step('איחוד הלוואות → 🔥 ליד רותח לניסים')
  await rami.page.evaluate((id) => go('lead', id), ID('cons')); await rami.page.waitForSelector('#vcard', { timeout: 15000 })
  await rami.page.click('[data-vq="' + ID('cons') + '|prop|yes"]'); await rami.page.fill('[data-vi="' + ID('cons') + '|amount"]', '450000')
  await rami.page.fill('[data-vi="' + ID('cons') + '|need"]', 'יש לו 4 הלוואות ומינוס — רוצה לאחד מהדירה')
  await rami.page.click('[data-vq="' + ID('cons') + '|purpose|consolidation"]')
  await rami.page.waitForSelector('[data-vhot="' + ID('cons') + '"].primary'); assert(/ליד רותח לניסים/.test(await rami.page.textContent('#vcard')), 'איחוד הלוואות → "🔥 ליד רותח לניסים"')
  await rami.page.click('[data-vhot="' + ID('cons') + '"].primary')
  await rami.page.waitForFunction((id) => { const l = S.leads.get(id); return l && l.resp === 'nissim' && l.hot && S.tasks.get('hot-' + id) }, ID('cons'), { timeout: 15000 })
  const tk = await rami.page.evaluate((id) => { const t = S.tasks.get('hot-' + id); return { resp: t.resp, due: t.due, pr: t.priority, title: t.title, notes: t.notes, today: today() } }, ID('cons'))
  assert(tk.resp === 'nissim' && tk.due === tk.today && tk.pr === 'high' && /ליד רותח מרמי/.test(tk.title) && /איחוד הלוואות/.test(tk.title) && /4 הלוואות/.test(tk.notes), 'משימה לניסים להיום (גבוהה): ' + tk.title)
  await new Promise((x) => setTimeout(x, 1500))
  assert(sentTo(PN).some((m) => /ליד רותח מרמי/.test(m) && /רונית איחוד/.test(m) && /4 הלוואות/.test(m)), 'וואטסאפ לניסים: "🔥 ליד רותח מרמי" עם השם ומה שאמר')
  assert(await rami.page.evaluate((id) => !leadVisible(S.leads.get(id)), ID('cons')), 'הליד עבר לניסים — יצא מהרשימה של רמי')
  await rami.page.setViewportSize({ width: 390, height: 844 }); await rami.page.evaluate((id) => go('lead', id), ID('priv')); await rami.page.waitForTimeout(400)
  assert(await rami.page.evaluate(() => document.documentElement.scrollWidth <= 392), '390px — בלי גלילה לרוחב')
  assert(!dan.errs.length && !rami.errs.length, 'בלי שגיאות בדף' + ([...dan.errs, ...rami.errs].length ? ': ' + [...dan.errs, ...rami.errs].join(' | ') : ''))
  console.log('\nרמי: אימות → הסכם פרטית / ליד רותח לניסים — הכל עבר ✓')
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  if (dan) await dan.page.evaluate(async ([saved, ids]) => { if (saved) await write('settings/main', saved, 'update').catch(() => {})
    for (const id of ids) { await write('leads/' + id, { deletedAt: stamp() }, 'update').catch(() => {}); if (S.tasks.get('hot-' + id)) await write('tasks/hot-' + id, { deletedAt: stamp() }, 'update').catch(() => {}) } }, [saved, ['priv', 'cons', 'avi', 'had'].map(ID)]).catch(() => {})
  await b.close(); mock.close()
}
