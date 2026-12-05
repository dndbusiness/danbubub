/**
 * ספק לידים בחבילה חודשית (דן 5/12: "הלידים החדשים נכנסים — תרשום 'אפטר יו' המקור, על מנת לחלץ יחס המרה ·
 * עלות החבילה חודשית 25,000 + מע״מ · לכלל הלידים אמור לקבל 1,100–1,200 · סקירה חודשית: כמה עלה לי ליד ומה התועלת מכל ליד").
 * חיבור API בשם אחר → 4 לידים → "שם המקור" = E2E אפטר יו → גם הלידים שכבר נכנסו מתעדכנים → + חבילה חודשית (25,000 + מע״מ, 1,100–1,200) →
 * שיווק ← חשבון לידים: סקירה חודשית (עלות לליד, לזיכוי, טופלו, נסגרו, שכ״ט, תועלת לליד, החזר, לפי סיווג) + שורה בחשבון (29,500 לתשלום) +
 * יחס ההמרה לפי קמפיין מקבל הוצאה. נתונים סינתטיים; הכל חוזר בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36).slice(-5), SUP = 'E2E אפטר יו ' + RUN, OLD = 'E2E ספק ' + RUN
const ph = (i) => '054' + String((Date.now() % 1e6) * 10 + i).padStart(7, '0').slice(-7)
const api = (key, body) => fetch(BASE + '/api/crm/inbound/leads', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key }, body: JSON.stringify(body) }).then(async (r) => ({ st: r.status, j: await r.json() }))
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let connId = null, ids = [], saved = null, clientId = null
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  saved = await page.evaluate(() => JSON.parse(JSON.stringify({ m: S.settings.leadMonthly || null })))

  /* לידים מה-API שכבר במסד בחודש הזה (מריצות אחרות) — הבסיס; הבדיקה על התוספת */
  const B = await page.evaluate(() => { const X = leadMonthlyReview('אפטר יו', today().slice(0, 7), 'finance'); return X ? X.R : { in: 0, credit: 0, valid: 0, handled: 0, closed: 0, fee: 0 } })
  step('חיבור API בשם אחר + 4 לידים מהספק')
  const c = await (await page.request.post(BASE + '/api/crm/lead-api', { data: { action: 'create', name: OLD, division: 'finance', campaign: 'E2E חבילה ' + RUN } })).json()
  assert(c.ok && c.key, 'חיבור נוצר'); connId = c.conn.id
  for (let i = 0; i < 4; i++) { const r = await api(c.key, { name: 'ליד חבילה ' + i + ' ' + RUN, phone: ph(i), ...(i === 3 ? { 'האם יש רכב': 'כן, רכב לרכישה' } : {}) }); assert(r.st === 201, 'ליד ' + i + ' נקלט'); ids.push(r.j.id) }
  await page.waitForFunction((x) => x.every((id) => S.leads.has(id)), ids, { timeout: 20000 })
  assert(await page.evaluate(([x, o]) => x.every((id) => S.leads.get(id).platform === o), [ids, OLD]), 'נכנסו מחיבור בשם אחר: ' + OLD)
  /* דן 5/12: "אלו שנכנסים דרך ה-API החדש" — בלי שום הגדרה, כל ליד מה-API = אפטר יו (ברירת המחדל) */
  assert(await page.evaluate((x) => x.every((id) => leadSupOf(S.leads.get(id)) === 'אפטר יו' && leadChannel(S.leads.get(id)) === 'אפטר יו'), ids), 'בלי שום הגדרה: כל ליד מה-API נספר על "אפטר יו" (ספק ומקור ביחס ההמרה)')

  step('הגדרות ← חיבור לידים ← "שם המקור" = ' + SUP)
  await page.evaluate(() => go('settings')); await page.waitForSelector('[data-larename="' + connId + '"]', { timeout: 20000 })
  page.once('dialog', (d) => d.accept(SUP)); await page.click('[data-larename="' + connId + '"]')
  await page.waitForFunction(([x, s]) => x.every((id) => { const l = S.leads.get(id); return l.platform === s && l.marketer === s && l.channel === s }), [ids, SUP], { timeout: 20000 })
  assert(true, 'הלידים שכבר נכנסו — המקור, הערוץ והספק = ' + SUP)
  const r5 = await (await fetch(BASE + '/api/crm/inbound/leads', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': c.key }, body: JSON.stringify({ name: 'ליד חבילה 4 ' + RUN, phone: ph(4) }) })).json(); ids.push(r5.id)
  await page.waitForFunction((id) => S.leads.has(id), r5.id, { timeout: 20000 })
  assert(await page.evaluate(([id, s]) => S.leads.get(id).platform === s, [r5.id, SUP]), 'ליד חדש נכנס ישר עם ' + SUP)

  step('סטטוסים: אחד לזיכוי, אחד טופל, אחד נסגר (שכ״ט 12,000)')
  clientId = 'e2emon-c-' + RUN
  await page.evaluate(async ([ids, cid]) => {
    await write('leads/' + ids[0], { stage: 'credit' }, 'update'); await write('leads/' + ids[1], { stage: 'followup' }, 'update')
    await write('clients/' + cid, { id: cid, name: 'לקוח חבילה', division: 'finance', stage: 'signed_collecting_docs', fee: 12000, leadId: ids[3], createdAt: new Date().toISOString() })
    await write('leads/' + ids[3], { stage: 'won', clientId: cid }, 'update')
  }, [ids, clientId])
  await page.waitForFunction(([ids, cid]) => S.clients.has(cid) && S.leads.get(ids[3]).clientId === cid && S.leads.get(ids[0]).stage === 'credit', [ids, clientId], { timeout: 20000 })

  step('שיווק ← חשבון לידים ← + חבילה חודשית')
  await page.evaluate(() => { S.division = 'finance'; S.f.mktDiv = 'finance'; S.f.mkt = 'bill'; S.f.billM = null; go('marketing') }); await page.waitForSelector('[data-leadmonthly=""]', { timeout: 20000 })
  await page.click('[data-leadmonthly=""]'); await page.waitForSelector('#d_sup')
  assert(!(await page.isChecked('[name="allApi"]')), '"כל הלידים מה-API" כבר שייך לאפטר יו — לא מסומן לספק חדש')
  await page.fill('#d_sup', SUP); await page.check('[name="allApi"]'); await page.fill('#d_fee', '25000'); await page.selectOption('#d_vat', 'plus'); await page.fill('#d_min', '1100'); await page.fill('#d_max', '1200')
  await page.click('#dsave'); await page.waitForFunction((s) => ((S.settings.leadMonthly || {})[s] || []).length === 1, SUP, { timeout: 20000 })
  await page.waitForSelector('[data-monrev="' + SUP + '"]', { timeout: 20000 })
  assert(await page.evaluate(([x, s]) => apiSup() === s && x.every((id) => leadSupOf(S.leads.get(id)) === s), [ids, SUP]), 'סומן "כל הלידים מה-API" לספק אחר — עכשיו הם שלו')
  const card = await page.locator('[data-monrev="' + SUP + '"]').innerText()
  const R = await page.evaluate((s) => { const X = leadMonthlyReview(s, today().slice(0, 7), 'finance'); return X && X.R }, SUP)
  const r2 = (x) => Math.round(x * 100) / 100
  assert(R && R.in === B.in + 5 && R.credit === B.credit + 1 && R.valid === B.valid + 4 && R.handled === B.handled + 2 && R.closed === B.closed + 1 && ids.every((id) => R.ids.in.includes(id)), 'נוספו 5 · לזיכוי 1 · טופלו 2 · נסגר 1 (מעל ' + B.in + ' שכבר במסד)')
  assert(R.perLead === r2(25000 / R.in) && R.perValid === r2(25000 / R.valid) && R.perClosed === r2(25000 / R.closed), 'עלות לליד = 25,000 ÷ ' + R.in + ' = ' + R.perLead + ' · לליד תקין ' + R.perValid + ' · לסגירה ' + R.perClosed)
  assert(R.fee === r2(B.fee + 12000) && R.feePerLead === r2(R.fee / R.in) && R.roi === Math.round(R.fee / 25000 * 100) / 100, 'שכ״ט +12,000 · תועלת לליד ' + R.feePerLead + ' · החזר פי ' + R.roi)
  assert(R.cost.pay === 29500 && /29,500/.test(card) && /20\.8 ₪ עד 22\.7 ₪/.test(card) && /1,100–1,200/.test(card) && /חסרים/.test(card), 'בכרטיס: 25,000 + מע״מ = 29,500 · יעד 1,100–1,200 · חסרים לידים')
  assert(R.rows.some((x) => x.k === 'נכס + רכב' && x.ids.in.includes(ids[3])), 'לפי סיווג: "נכס + רכב" בשורה נפרדת')

  step('drill-down: "נסגרו" נפתח לרשימת הלידים')
  await page.locator('[data-monrev="' + SUP + '"] [data-billdrill$="|cl"]').first().click(); await page.waitForSelector('#gsScrim')
  assert((await page.locator('#gsScrim').innerText()).includes('ליד חבילה 3'), 'הרשימה: הליד שנסגר'); await page.click('[data-gsclose]')

  step('החשבון: שורת חבילה חודשית · יחס ההמרה לפי קמפיין מקבל הוצאה')
  const bill = await page.evaluate((s) => { const x = leadBill(today().slice(0, 7), 'finance').sup.find((y) => y.name === s); return x && { charge: x.charge, in: x.in, credit: x.credit, billable: x.billable } }, SUP)
  assert(bill && bill.charge === 29500 && bill.in === R.in && bill.credit === 0 && bill.billable === R.in, 'בחשבון הספק: 29,500 לתשלום, ' + R.in + ' לידים, בלי זיכויים')
  const cost = await page.evaluate((ids) => ids.map((id) => leadCostOf(S.leads.get(id))), ids)
  assert(cost[0] === 0 && cost.slice(1).every((x) => x === R.perValid), 'עלות לליד ביחס ההמרה: ' + R.perValid + ' לתקין, 0 ללידים לזיכוי')
  step('"באפטר יו אין זיכויים — רק באבינועם"')
  const cr = await page.evaluate((id) => { const l = S.leads.get(id); return { lbl: leadStageLabel(l), opts: stageOpts(l), credit: creditable(l), has: leadHasCredit(l), av: crLbl({ source: 'sheet', marketer: 'אבינועם', division: 'finance' }, 'ליד כפול · לזיכוי') } }, ids[0])
  assert(!cr.has && !cr.credit && !/לזיכוי/.test(cr.lbl + cr.opts) && /פסול/.test(cr.lbl), 'ליד מה-API שסומן פסול: "' + cr.lbl + '" — בלי "לזיכוי", לא נכנס לבקשות זיכוי')
  assert(/פסולים/.test(card) && !/לזיכוי/.test(card), 'בסקירה: "פסולים", אין "לזיכוי"')
  await page.setViewportSize({ width: 390, height: 900 }); await page.waitForTimeout(300)
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(ov <= 1, 'ב-390px אין גלילה לרוחב (' + ov + ')')
  if (process.env.SHOT) await page.locator('[data-monrev="' + SUP + '"]').screenshot({ path: process.env.SHOT })
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nחבילה חודשית + סקירה — הכל עבר ✓')
} finally {
  await page.evaluate(async ({ ids, cid, s, sup }) => {
    for (const id of ids) if (S.leads.has(id)) await write('leads/' + id, { deletedAt: stamp() }, 'update')
    if (cid && S.clients.has(cid)) await write('clients/' + cid, { deletedAt: stamp() }, 'update')
    const all = { ...(S.settings.leadMonthly || {}) }; delete all[sup]; await write('settings/main', { leadMonthly: s.m ? { ...s.m } : all }, 'update')
  }, { ids, cid: clientId, s: saved || {}, sup: SUP }).catch((e) => console.error('ניקוי:', e.message))
  if (connId) await page.request.post(BASE + '/api/crm/lead-api', { data: { action: 'revoke', id: connId } }).catch(() => {})
  await b.close()
}
