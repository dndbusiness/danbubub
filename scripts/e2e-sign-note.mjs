/**
 * 📝 שטר חוב בלבד (דן 29/12: "בטפסים אופציה לשלוח שטר חוב בלבד ללקוח — עבור שמאות נוספת או דברים ששולמו — בטוחה על הסכום, מאושר ב-SMS כמו היום"):
 *   כרטיס לקוח ← טפסים ← "📝 שטר חוב בלבד" → סכום + עבור (חובה) → 📱 SMS מיד (SLNG מדומה) → הלקוח רואה את השטר: הסכום, במילים, "עבור: …",
 *   בלי ההפניה להסכם ובלי סעיף אחריות המסמכים → חותם → PDF עם עמוד תיעוד · ביומן הלקוח · ההסכם בכרטיס (agreementSignId / Status) לא משתנה ·
 *   שטר לליד שנחתם — הליד לא הופך ללקוח · 390px. נתונים סינתטיים בלבד. מנקה אחריו.
 *   השרת עם: SLNG_API_USER=e2e SLNG_API_PASSWORD=e2e SLNG_FROM=0500000000 SLNG_API_URL=http://127.0.0.1:4599/api
 *   BASE_URL=http://localhost:3000 node scripts/e2e-sign-note.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { createHmac } from 'node:crypto'
import postgres from 'postgres'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const SHOT = process.env.SHOTS || ''
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const sql = postgres(process.env.DATABASE_URL || env.DATABASE_URL, { max: 1, onnotice: () => {} })
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), CLIENT = 'e2enote-c-' + RUN, LEAD = 'e2enote-l-' + RUN

const posts = []
const slng = createServer((req, res) => { const ch = []; req.on('data', (c) => ch.push(c)); req.on('end', () => {
  try { const j = JSON.parse(Buffer.concat(ch).toString('utf8')), body = String(j.MsgBody || ''); posts.push({ fp: (j.Mobiles || [])[0]?.Mobile, fl: (body.match(/(https?:\/\/\S+)/) || [])[1] }) } catch { posts.push({}) }
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ Status: true, Description: 'ok', GeneralGUID: 'e2e' })) }) })
await new Promise((ok) => slng.listen(4599, '127.0.0.1', ok))

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const staff = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await staff.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await staff.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const signer = await b.newContext({ viewport: { width: 390, height: 844 } }), sp = await signer.newPage()
const envs = []
const signAs = async (url, name) => {
  await sp.goto(url.replace(/^https?:\/\/[^/]+/, BASE)); await sp.waitForSelector('#cv', { timeout: 15000 })
  const txt = (await sp.innerText('body')).replace(/\s+/g, ' ')
  await sp.locator('#cv').scrollIntoViewIfNeeded(); const pad = await sp.locator('#cv').boundingBox(); await sp.mouse.move(pad.x + 30, pad.y + pad.height / 2); await sp.mouse.down()
  for (let k = 0; k <= 30; k++) await sp.mouse.move(pad.x + 30 + k * 8, pad.y + pad.height / 2 - Math.sin(k / 3) * 20); await sp.mouse.up()
  for (const sel of ['#nm', '#name', 'input[name=name]']) if (await sp.$(sel)) { if (!(await sp.inputValue(sel))) await sp.fill(sel, name); break }
  if (await sp.$('#idn')) { if (!(await sp.inputValue('#idn'))) await sp.fill('#idn', '000000018') }
  if (await sp.$('#addr') && !(await sp.inputValue('#addr'))) await sp.fill('#addr', 'רחוב הבדיקה 1, עיר לדוגמה')
  await sp.check('#agree'); await sp.click('#go'); await sp.waitForFunction(() => /נחתם|תודה/.test(document.body.innerText), null, { timeout: 30000 })
  return txt
}
try {
  await sql`insert into crm_docs (coll, doc_id, data) values ('clients', ${CLIENT}, ${sql.json({ id: CLIENT, name: 'דנה Cohen ' + RUN, idNumber: '000000018', phone: '052-123-4567', address: 'הרצל 1, חולון', division: 'finance', status: 'open', product: 'mortgage', agreementStatus: 'signed', agreementSignId: 'e2e-orig-agreement', agreementSignedAt: '2026-12-01T10:00:00.000Z', log: [] })})
    on conflict (coll, doc_id) do update set data = excluded.data, deleted_at = null`
  await sql`insert into crm_docs (coll, doc_id, data) values ('leads', ${LEAD}, ${sql.json({ id: LEAD, name: 'ליד שטר ' + RUN, phone: '0521234569', division: 'finance', ctype: 'פרטית', stage: 'contacted', source: 'manual', log: [] })})
    on conflict (coll, doc_id) do update set data = excluded.data, deleted_at = null`
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.waitForFunction(([c, l]) => S.clients.has(c) && S.leads.has(l), [CLIENT, LEAD], { timeout: 30000 })

  step('כרטיס לקוח ← טפסים ← "📝 שטר חוב בלבד"')
  await page.evaluate((c) => { S.signForm = {}; S.f.formsView = 'send'; go('forms', c) }, CLIENT)
  await page.waitForSelector('[data-signnoteonly]', { timeout: 15000 }); await page.click('[data-signnoteonly]'); await page.waitForSelector('#dform [name=ntAmount]')
  assert(await page.isChecked('#dform [name=sms]'), 'בחלון: "📱 לשלוח ב-SMS מיד" מסומן (כמו בשליחה הרגילה)')
  await page.fill('#dform [name=ntAmount]', '2500'); await page.evaluate(() => { document.querySelector('#dform [name=ntPurpose]').removeAttribute('required') })
  await page.click('#dsave'); await page.waitForTimeout(600)
  assert(/חסר עבור מה/.test(await page.textContent('#derr')), 'בלי "עבור" — לא נשלח, עם הסבר')
  if (SHOT) { await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300); await page.screenshot({ path: SHOT + '/note-drawer-390.png' }) }
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  await page.setViewportSize({ width: 1280, height: 900 })
  assert(ov <= 1, 'החלון בלי גלילה לרוחב')
  await page.fill('#dform [name=ntPurpose]', 'שמאות נוספת'); await page.click('#dsave')
  await page.waitForFunction(() => S.signLast && S.signLast.links.length, null, { timeout: 20000 }); await page.waitForTimeout(2500)
  const [e1] = await sql`select id, category, template_key, title from sign_envelopes where client_doc = ${CLIENT} and deleted_at is null order by created_at desc limit 1`; envs.push(e1.id)
  assert(e1.category === 'agreement' && e1.template_key === 'note-only' && /שטר חוב — שמאות נוספת — 2,500/.test(e1.title), 'נשלח: "' + e1.title + '" (עם עמוד תיעוד, כמו הסכם)')
  const link = await page.evaluate(() => S.signLast.links[0].url)
  assert(posts.length === 1 && posts[0].fp === '0521234567' && posts[0].fl === link, 'SMS יצא ל-0521234567 עם הקישור האישי (SLNG)')
  let [cl] = await sql`select data from crm_docs where coll = 'clients' and doc_id = ${CLIENT}`
  assert(cl.data.log.some((x) => /📝 נשלח שטר חוב לחתימה: 2,500 ₪ עבור שמאות נוספת/.test(x.text)), 'ביומן הלקוח: "📝 נשלח שטר חוב לחתימה: 2,500 ₪ עבור שמאות נוספת"')
  assert(cl.data.agreementSignId === 'e2e-orig-agreement' && cl.data.agreementStatus === 'signed', 'ההסכם בכרטיס לא השתנה בשליחה')

  step('הלקוח פותח את הקישור וחותם')
  const txt = await signAs(link, 'דנה Cohen ' + RUN)
  assert(/2,500/.test(txt) && /אלפיים וחמש מאות/.test(txt) && /עבור: שמאות נוספת/.test(txt), 'בשטר: 2,500 ₪, "אלפיים וחמש מאות", "עבור: שמאות נוספת"')
  assert(!/בהתאם להסכם מתן שירותים/.test(txt) && !/אחריות הלקוח למסמכים/.test(txt), 'בלי ההפניה להסכם ובלי סעיף אחריות המסמכים')
  let st = null; for (let i = 0; i < 40 && st !== 'completed'; i++) { [{ status: st }] = await sql`select status from sign_envelopes where id = ${e1.id}`; if (st !== 'completed') await new Promise((r) => setTimeout(r, 500)) }
  assert(st === 'completed', 'השטר נחתם')
  ;[cl] = await sql`select data from crm_docs where coll = 'clients' and doc_id = ${CLIENT}`
  assert(cl.data.agreementSignId === 'e2e-orig-agreement' && cl.data.agreementStatus === 'signed' && cl.data.agreementSignedAt === '2026-12-01T10:00:00.000Z', 'אחרי החתימה: ההסכם בכרטיס (מזהה, מצב, תאריך) בלי שינוי')

  step('שטר לליד → נחתם → הליד לא הופך ללקוח')
  await page.evaluate((l) => { S.signForm = {}; go('lead', l) }, LEAD); await page.waitForTimeout(800)
  await page.evaluate(async (l) => { await signSendRun(signSubject(l), NOTE_ONLY_KEY, { rows: [{ on: true, label: 'הלקוח', name: 'ליד שטר', phone: '0521234569', email: '' }], otp: false, vid: false, notes: '', fields: { client_id: '000000018', client_address: 'רחוב הבדיקה 1' }, note: { amount: '900', purpose: 'הוצאה ששולמה' } }) }, LEAD)
  const [e2] = await sql`select id from sign_envelopes where client_doc = ${LEAD} and deleted_at is null order by created_at desc limit 1`; envs.push(e2.id)
  await signAs(await page.evaluate(() => S.signLast.links[0].url), 'ליד שטר')
  await new Promise((r) => setTimeout(r, 4000))
  const [cx] = await sql`select count(*)::int n from crm_docs where coll = 'clients' and doc_id = ${LEAD}`
  const [lx] = await sql`select data from crm_docs where coll = 'leads' and doc_id = ${LEAD}`
  assert(cx.n === 0 && lx.data.stage === 'contacted' && !lx.data.clientId && !lx.data.signSnap, 'הליד נשאר ליד (לא נפתח כרטיס לקוח, השלב לא זז, בלי snapshot של שכ״ט)')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n📝 שטר חוב בלבד — הכל עבר')
} finally {
  for (const id of envs) { await sql`update sign_envelopes set deleted_at = coalesce(deleted_at, now()) where id = ${id}`.catch(() => {}); await sql`update sign_requests set deleted_at = coalesce(deleted_at, now()) where envelope_id = ${id}`.catch(() => {}) }
  await sql`update crm_docs set deleted_at = now() where doc_id in (${CLIENT}, ${LEAD})`.catch(() => {})
  slng.close(); await b.close(); await sql.end()
}
