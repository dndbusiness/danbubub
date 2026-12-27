/**
 * דן 17/12: "אם מסמך נחתם — הלקוח מועבר ישירות ללקוחות ולא מתעניינים. אין 'הכר את הלקוח' בהלוואה מהירה — רק את הפרטים.
 * השכ״ט לפי הטופס כמה שהחתימו אותו: סכום מבוקש ואחוז / סכום קבוע — מעביר לתפעול וממלא את השכ״ט הצפוי".
 *   ליד 💳 פרטית (80,000 × 10%) → הסכם לחתימה → snapshot בליד → החותם חותם → בשרת: כרטיס לקוח, שכ״ט צפוי 8,000, ציר קצר ב"העברה לגורם המממן",
 *   הליד "חתם" → בדף: בלקוחות, לא במתעניינים, משימת השלב נפתחה, אין כפתור "הכר את הלקוח" · ליד 🏠 בסכום קבוע 12,000 → לתפעול אצל הדס · 390px
 * נתונים סינתטיים. BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-lead-signed.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import postgres from 'postgres'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const sql = postgres(process.env.DATABASE_URL || env.DATABASE_URL, { max: 1, onnotice: () => {} })
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), L1 = 'e2els-p-' + RUN, L2 = 'e2els-m-' + RUN
const TPL = '<p>הסכם התקשרות — בדיקה אוטומטית בלבד. {{client_name}}</p>'
const cookie = () => { const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const signer = await b.newContext({ viewport: { width: 390, height: 844 } }), sp = await signer.newPage()

async function sendAndSign(lid, name) {
  const r = await page.evaluate(async ([lid, name, TPL]) => { const res = await fetch('/api/sign', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientDoc: lid, clientName: name, division: 'finance', title: 'הסכם התקשרות (E2E)', category: 'agreement', template: TPL, fields: { client_name: name }, recipientKind: 'lead',
      signers: [{ label: 'הלקוח', name, phone: '0521234567', requireOtp: false, verifyId: false }] }) }); return res.json() }, [lid, name, TPL])
  assert(r.envelopeId && r.links?.length === 1, name + ': נשלח לחתימה')
  const snapErr = await page.evaluate(([lid, eid]) => leadSignSnap(lid, eid, null).then(() => '', (e) => String(e && e.message || e)), [lid, r.envelopeId]) /* מה שהדף עושה מיד אחרי השליחה */
  if (snapErr) console.log('snap:', snapErr)
  await page.waitForFunction(([lid, eid]) => (S.leads.get(lid).signSnap || {})[eid], [lid, r.envelopeId])
  await sp.goto(r.links[0].url.replace(/^https?:\/\/[^/]+/, BASE)); await sp.waitForSelector('#cv', { timeout: 15000 }).catch(async (e) => { console.log('PAGE:', (await sp.textContent('body')).slice(0, 400), sp.url()); throw e })
  await sp.locator('#cv').scrollIntoViewIfNeeded(); const pad = await sp.locator('#cv').boundingBox(); await sp.mouse.move(pad.x + 30, pad.y + pad.height / 2); await sp.mouse.down()
  for (let k = 0; k <= 30; k++) await sp.mouse.move(pad.x + 30 + k * 8, pad.y + pad.height / 2 - Math.sin(k / 3) * 20); await sp.mouse.up()
  for (const sel of ['#nm', '#name', 'input[name=name]']) if (await sp.$(sel)) { if (!(await sp.inputValue(sel))) await sp.fill(sel, name); break }
  if (await sp.$('#idn')) { const v = await sp.inputValue('#idn'); if (!v) await sp.fill('#idn', '000000018') }
  if (await sp.$('#addr') && !(await sp.inputValue('#addr'))) await sp.fill('#addr', 'רחוב הבדיקה 1, עיר לדוגמה') /* ע27 */; await sp.check('#agree'); await sp.click('#go'); await sp.waitForFunction(() => /נחתם|תודה/.test(document.body.innerText), null, { timeout: 30000 }).catch(async (e) => { console.log('SIGNPAGE:', (await sp.innerText('body')).replace(/\s+/g, ' ').slice(-500)); throw e })
  return r.envelopeId
}

try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async ([L1, L2, RUN]) => {
    await write('leads/' + L1, { id: L1, name: 'מהירה בדיקה ' + RUN, phone: '0521234567', division: 'finance', ctype: 'פרטית', stage: 'contacted', resp: 'rami', source: 'manual', sign: { amount: 80000, feeMode: 'pct', feePct: 10 }, log: [], createdAt: stamp(), updatedAt: stamp() })
    await write('leads/' + L2, { id: L2, name: 'משכנתא בדיקה ' + RUN, phone: '0521234568', division: 'finance', ctype: 'נכסים', stage: 'contacted', source: 'manual', sign: { amount: 500000, feeMode: 'fixed', feeFixed: 12000 }, log: [], createdAt: stamp(), updatedAt: stamp() })
  }, [L1, L2, RUN])
  await page.waitForFunction(([a, b]) => S.leads.has(a) && S.leads.has(b), [L1, L2])

  step('💳 הלוואה מהירה: 80,000 × 10% → חותם')
  const e1 = await sendAndSign(L1, 'מהירה בדיקה ' + RUN)
  let row = null; for (let i = 0; i < 40 && !row; i++) { [row] = await sql`select data from crm_docs where coll = 'clients' and doc_id = ${L1} and deleted_at is null`; if (!row) await new Promise((r) => setTimeout(r, 500)) }
  assert(row, 'בשרת: נפתח כרטיס לקוח ברגע החתימה — בלי ללחוץ "העבר לתפעול"')
  const c1 = row.data
  assert(c1.fee === 8000 && c1.feePct === 0.1 && c1.baseAmount === 80000, 'השכ״ט הצפוי לפי מה שנחתם: 8,000 (10% מ-80,000)')
  assert(c1.product === 'private_loan' && c1.proc?.type === 'private' && c1.proc?.step === 'submit' && c1.agreementStatus === 'signed' && c1.agreementSignId === e1, 'הלוואה פרטית, ציר קצר — "העברה לגורם המממן", ההסכם החתום בכרטיס')
  const [ld] = await sql`select data from crm_docs where coll = 'leads' and doc_id = ${L1}`
  assert(ld.data.stage === 'won' && ld.data.clientId === L1, 'הליד: "חתם" ומקושר ללקוח')

  step('בדף: בלקוחות, לא במתעניינים; משימת השלב נפתחה; בלי "הכר את הלקוח"')
  await page.waitForFunction((id) => S.clients.has(id), L1, { timeout: 20000 })
  await page.evaluate(() => signedConvertSweep())
  await page.waitForFunction((id) => !S.clients.get(id).convertPending, L1, { timeout: 15000 })
  await page.waitForFunction((id) => live(S.tasks).some((t) => t.clientId === id && t.status !== 'done'), L1, { timeout: 15000 })
  assert(await page.evaluate((id) => !live(S.leads).filter(isLeadOpen).some((l) => l.id === id), L1), 'לא במתעניינים')
  await page.evaluate((id) => go('client', id), L1); await page.waitForSelector('main h1')
  assert(!(await page.$(`main [data-intake="${L1}"].btn.primary`)), 'בכרטיס: אין כפתור "הכר את הלקוח" (הלוואה מהירה)')
  assert(/8,000/.test(await page.textContent('main')), 'בכרטיס: שכ״ט 8,000')
  /* דן 17/12: "שיופיע בלידים האלה למעלה בכרטיס — נחתם הסכם, בכפתור גדול, ואפשרות צפייה בהסכם החתום" */
  await page.waitForSelector('#signedBanner a[href^="/api/files/"]', { timeout: 15000 })
  assert(/נחתם הסכם/.test(await page.textContent('#signedBanner')), 'כרטיס הלקוח: "✍️ נחתם הסכם" למעלה')
  const href = await page.getAttribute('#signedBanner a', 'href')
  const pdf = await page.evaluate(async (u) => { const r = await fetch(u); return { st: r.status, ct: r.headers.get('content-type') } }, href)
  assert(pdf.st === 200 && /pdf/.test(pdf.ct || ''), 'צפייה בהסכם החתום: ה-PDF נפתח')
  await page.evaluate((id) => go('lead', id), L1); await page.waitForSelector('#signedBanner', { timeout: 15000 })
  assert(/נחתם הסכם/.test(await page.textContent('#signedBanner')) && !!(await page.$('#signedBanner a[href]')) && !!(await page.$('#signedBanner [data-client]')), 'כרטיס הליד: "נחתם הסכם" + צפייה + לכרטיס הלקוח')
  await page.evaluate(() => signedConvertSweep()); await page.waitForTimeout(500)
  assert(await page.evaluate((id) => live(S.tasks).filter((t) => t.clientId === id && t.status !== 'done').length, L1) >= 1, 'ריצה שנייה — לא נפתחות משימות כפולות')

  step('🏠 משכנתא בסכום קבוע 12,000 → לתפעול אצל הדס')
  await sendAndSign(L2, 'משכנתא בדיקה ' + RUN)
  let r2 = null; for (let i = 0; i < 40 && !r2; i++) { [r2] = await sql`select data from crm_docs where coll = 'clients' and doc_id = ${L2} and deleted_at is null`; if (!r2) await new Promise((r) => setTimeout(r, 500)) }
  assert(r2 && r2.data.fee === 12000 && r2.data.feeFixed === 12000 && r2.data.resp === 'hadas' && r2.data.product === 'nonbank_mortgage', 'שכ״ט קבוע 12,000, משכנתא, אצל הדס')

  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await page.evaluate(async (ids) => { for (const id of ids) { await write('clients/' + id, { deletedAt: stamp() }, 'update').catch(() => {}); await write('leads/' + id, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const t of live(S.tasks).filter((t) => t.clientId === id || t.leadId === id)) await write('tasks/' + t.id, { deletedAt: stamp() }, 'update').catch(() => {}) } }, [L1, L2]).catch(() => {})
  await b.close(); await sql.end()
}
