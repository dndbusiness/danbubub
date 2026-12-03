/**
 * עבודה מול המערכת של ספק הלידים (דן 3/12): קדימה · עדכון סיווג · אחורה (רטרואקטיבי). נתונים סינתטיים; נמחק בסוף. CHROMIUM=<נתיב>
 *   ליד חדש עם lead_id → 201 · אותו lead_id שוב → עדכון, לא ליד נוסף · רק lead_id + lead_status → הסיווג נרשם + השלב (כשהצוות לא טיפל) ·
 *   הצוות הזיז שלב → הסיווג נרשם, השלב לא זז · מזהה לא מוכר בלי טלפון → 404 · history=1: תאריך מקורי, טלפון שכבר אצלנו (מקור אחר) → מוצמד,
 *   לא נכפל · אותה העברה שוב = 0 לידים חדשים · בכרטיס הליד ובחיבור
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), T = String(Date.now()).slice(-6), NAME = 'ספק מערכת ' + RUN
const P1 = '0531' + T, P2 = '0532' + T, P3 = '0533' + T, P4 = '0534' + T, S1 = 'S1-' + RUN, S2 = 'S2-' + RUN, S3 = 'S3-' + RUN, S4 = 'S4-' + RUN
const U = BASE + '/api/crm/inbound/leads'
const form = (fields, q = '') => fetch(U + q, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() }).then(async (r) => ({ st: r.status, j: await r.json() }))
const json = (body, q = '') => fetch(U + q, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ st: r.status, j: await r.json() }))

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let key = null, connId = null, OLD = 'sheet-e2e-' + RUN
const L = (id) => page.evaluate((id) => S.leads.get(id) || null, id)
const nLeads = () => page.evaluate((ph) => live(S.leads).filter((l) => ph.includes(l.phone)).length, [P1, P2, P3, P4])
const settle = () => page.waitForTimeout(2500)
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(() => go('settings')); await page.waitForSelector('#leadApiCard [data-act="laCreate"]')
  await page.fill('#laName', NAME); await page.selectOption('#laDiv', 'finance'); await page.click('[data-act="laCreate"]'); await page.waitForSelector('#laKey')
  key = await page.locator('#laKey').textContent(); connId = await page.evaluate(() => S.leadApiNew.conn.id); await page.click('[data-act="laDone"]')

  step('קדימה: ליד חדש עם lead_id')
  const a1 = await form({ key, lead_id: S1, 'שם מלא': 'קדימה אחד', 'טלפון': P1, 'סכום מבוקש': '50000' })
  assert(a1.st === 201 && a1.j.created, '201 — נוצר')
  const a2 = await form({ key, lead_id: S1, 'שם מלא': 'קדימה אחד', 'טלפון': P1 })
  assert(a2.st === 200 && a2.j.id === a1.j.id && a2.j.updated, 'אותו lead_id שוב → 200, אותו ליד')
  await page.waitForFunction((id) => S.leads.get(id), a1.j.id, { timeout: 30000 })
  assert((await L(a1.j.id)).supplierLeadId === S1, 'המזהה אצל הספק נשמר בליד')

  step('עדכון סיווג: רק lead_id + lead_status')
  const u1 = await form({ key, lead_id: S1, lead_status: 'לא רלוונטי' })
  assert(u1.st === 200 && u1.j.updated && u1.j.stage === 'lost', 'הסיווג נקלט, השלב → לא רלוונטי')
  await page.waitForFunction((id) => S.leads.get(id).supplierStatus === 'לא רלוונטי', a1.j.id, { timeout: 30000 })
  const l1 = await L(a1.j.id)
  assert(l1.stage === 'lost' && l1.stageBy === 'supplier' && /הסיווג אצל .*: לא רלוונטי/.test(l1.log.slice(-1)[0].text), 'בליד: השלב, ומי הזיז, וביומן')
  const u2 = await form({ key, lead_id: S1, lead_status: 'לא רלוונטי' })
  assert(u2.j.duplicate && (await L(a1.j.id)).log.length === l1.log.length, 'אותו סיווג שוב = בלי שינוי, בלי שורה ביומן')

  step('הצוות כבר טיפל → הסיווג נרשם, השלב לא זז')
  const a3 = await form({ key, lead_id: S2, 'שם מלא': 'קדימה שניים', 'טלפון': P2 })
  await page.waitForFunction((id) => S.leads.get(id), a3.j.id, { timeout: 30000 })
  await page.evaluate((id) => leadPatch(id, { stage: 'checking' }, 'בבדיקה'), a3.j.id); await settle()
  const u3 = await form({ key, lead_id: S2, lead_status: 'חתם' })
  await page.waitForFunction((id) => S.leads.get(id).supplierStatus === 'חתם', a3.j.id, { timeout: 30000 })
  assert(u3.j.updated && (await L(a3.j.id)).stage === 'checking', 'השלב נשאר "בבדיקה", הסיווג אצל הספק: חתם')
  const nf = await form({ key, lead_id: 'לא-קיים-' + RUN, lead_status: 'חתם' })
  assert(nf.st === 404, 'מזהה לא מוכר בלי שם וטלפון → 404')

  step('אחורה: history=1, עד 100 בבקשה — תאריך מקורי, טלפון שכבר אצלנו מוצמד')
  await page.evaluate(([id, ph]) => write('leads/' + id, { id, name: 'מהטבלה', phone: ph, division: 'finance', source: 'sheet', stage: 'new', createdAt: '2026-09-01T08:00:00.000Z', log: [] }), [OLD, P4]); await settle()
  const before = await nLeads()
  const batch = { key, history: 1, leads: [
    { lead_id: S3, 'שם מלא': 'מהעבר אחד', 'טלפון': P3, created_at: '15/10/2026 11:00', lead_status: 'אין מענה', 'יש לך נכסים?': 'דירה' },
    { lead_id: S4, 'שם מלא': 'מהעבר שניים', 'טלפון': P4, created_at: '20/09/2026 09:15', lead_status: 'לזיכוי' } ] }
  const h1 = await json(batch)
  assert(h1.st === 200 && h1.j.ok && h1.j.results[0].created && h1.j.results[1].merged && h1.j.results[1].id === OLD, 'ליד חדש נוצר · הטלפון שכבר היה אצלנו (מהטבלה) — מוצמד, לא נכפל')
  await page.waitForFunction(([a, o]) => S.leads.get(a) && S.leads.get(o).supplierStatus, [h1.j.results[0].id, OLD], { timeout: 30000 })
  const hn = await L(h1.j.results[0].id), ho = await L(OLD)
  assert(hn.createdAt === '2026-10-15T08:00:00.000Z' && hn.backfill && hn.stage === 'noanswer' && hn.supplierStatus === 'אין מענה' && /רטרואקטיבית/.test(hn.log[0].text), 'התאריך המקורי (שעון ישראל), השלב מהסיווג, מסומן רטרואקטיבי')
  assert(ho.supplierLeadId === S4 && ho.supplierStatus === 'לזיכוי' && ho.stage === 'credit' && ho.apiConn === connId && ho.source === 'sheet', 'הליד מהטבלה: הסיווג + המזהה של הספק, השלב (היה "חדש") → לזיכוי')
  assert((await nLeads()) === before + 1, 'נוסף ליד אחד בלבד')
  const h2 = await json(batch)
  assert(h2.j.ok && h2.j.results.every((r) => r.duplicate || r.updated || r.merged) && !h2.j.results.some((r) => r.created), 'אותה העברה שוב — אף ליד חדש')
  await settle(); assert((await nLeads()) === before + 1, 'עדיין ליד אחד חדש')

  step('ליד שנשלח כטקסט אחד בשדה אחד (דן 3/12: "זה לא מסודר טוב")')
  const P7 = '0537' + T, P8 = '0538' + T, P9 = '0539' + T
  const DUMP = (nm) => 'שם מלא: ' + nm + '\nאיזור בארץ: עיר בדיקה\nבחר גיל: 42\nתיקים בהוצל"פ: אין תיקים\nהאם חזרו שיקים או הוראות קבע ב 24 חודשים האחרונים?: לא חזרו\nהכנסה של בן/בת הזוג: 2000\nהאם קבלת סירוב מהבנק: לא\nיש לך נכסים?: דירה'
  const d1 = await form({ key, phone: P7, ad: DUMP('טקסט במודעה') })
  assert(d1.st === 201, 'נקלט')
  await page.waitForFunction((id) => S.leads.get(id) && S.intakes.get(id), d1.j.id, { timeout: 30000 })
  const dl = await L(d1.j.id), dx = await page.evaluate((id) => S.intakes.get(id), d1.j.id)
  assert(dl.name === 'טקסט במודעה' && dl.city === 'עיר בדיקה' && !dl.ad && dl.answers['תיקים בהוצל"פ'] === 'אין תיקים' && dx.borrowers[0].age === 42 && dx.borrowers[1].income === 2000 && dx.property.type === 'apartment', 'מפורק: שם, עיר, תשובות, "הכר את הלקוח" — והמודעה ריקה')
  const d2 = await fetch(U + '?key=' + encodeURIComponent(key), { method: 'POST', headers: { 'content-type': 'text/plain; charset=utf-8' }, body: DUMP('טקסט נקי') + '\nטלפון: ' + P8 }).then(async (r) => ({ st: r.status, j: await r.json() }))
  assert(d2.st === 201, 'גוף טקסט פשוט ("שאלה: תשובה" בכל שורה) — נקלט')
  await page.waitForFunction((id) => S.leads.get(id), d2.j.id, { timeout: 30000 })
  assert((await L(d2.j.id)).name === 'טקסט נקי' && (await L(d2.j.id)).phone === P8, 'שם וטלפון מהטקסט')
  step('ליד ישן שנכנס עם הטקסט בקמפיין → "סווג מחדש" מתקן')
  const OD = 'api-olddump-' + RUN
  await page.evaluate(([id, ph, c]) => write('leads/' + id, { id, name: ph, phone: ph, division: 'finance', source: 'api', platform: 'ספק', campaign: c, stage: 'new', createdAt: stamp(), log: [] }), [OD, P9, DUMP('תוקן מהקמפיין')]); await settle()
  await page.evaluate(() => { S.f.leadView = 'day'; go('leads') }); await page.waitForTimeout(800)
  const longBefore = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.emailprev td')].map((e) => e.textContent.length)))
  assert(longBefore <= 110 && (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)), '"סיכום יום" — גם לפני התיקון הטקסט מקוצר (' + longBefore + ' תווים) והמסך לא נמתח')
  const rc = await page.evaluate(async () => (await fetch('/api/crm/lead-api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'reclassify' }) }).then((r) => r.json())))
  assert(rc.ok && rc.undumped >= 1, 'סווג מחדש: ' + rc.undumped + ' פורקו')
  await page.waitForFunction((id) => S.leads.get(id).name === 'תוקן מהקמפיין', OD, { timeout: 30000 })
  const od = await L(OD)
  assert(!od.campaign && od.city === 'עיר בדיקה' && od.answers['בחר גיל'] === '42', 'הקמפיין נוקה, עיר ותשובות במקום')
  await page.evaluate(() => { S.f.leadView = 'day'; go('leads') }); await page.waitForTimeout(800)
  const sw = await page.evaluate(() => ({ page: document.documentElement.scrollWidth <= innerWidth + 2, dump: [...document.querySelectorAll('.emailprev td')].some((e) => /בחר גיל|תיקים בהוצל/.test(e.textContent)) }))
  assert(sw.page && !sw.dump, 'אחרי התיקון: אין טקסט-ליד בטבלאות "סיכום יום"')

  step('הטקסט בשדה status, בשורה אחת (צילום מסך שני של דן)')
  const P10 = '0536' + T, LINE = 'שם מלא: שורה אחת ת.ז.: 000000018 איזור בארץ: עיר בדיקה בחר גיל: 44 סטטוס: נשוי באיזה בנק אתה?: בנק א הכנסה חודשית: 15000 יש לך נכסים?: דירה'
  const s1 = await form({ key, phone: P10, campaign: 'קמפיין בדיקה', status: LINE })
  assert(s1.st === 201, 'נקלט')
  await page.waitForFunction((id) => S.leads.get(id) && S.intakes.get(id), s1.j.id, { timeout: 30000 })
  const sl = await L(s1.j.id), sx = await page.evaluate((id) => S.intakes.get(id), s1.j.id)
  assert(sl.name === 'שורה אחת' && sl.city === 'עיר בדיקה' && !sl.answers.status && sl.answers['סטטוס'] === 'נשוי' && sx.borrowers[0].idNumber === '000000018' && sx.borrowers[0].age === 44, 'מפורק: שם, עיר, ת״ז, גיל — ואין שדה status')
  const OS = 'api-oldstatus-' + RUN
  await page.evaluate(([id, ph, t]) => write('leads/' + id, { id, name: ph, phone: ph, division: 'finance', source: 'api', platform: 'ספק', campaign: 'קמפיין בדיקה', answers: { status: t }, stage: 'new', createdAt: stamp(), log: [] }), [OS, '0535' + T, LINE.replace('שורה אחת', 'ישן בסטטוס')]); await settle()
  await page.evaluate((id) => go('lead', id), OS); await page.waitForSelector('table.kv')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'כרטיס הליד לא נמתח גם לפני התיקון (הטקסט נשבר לשורות)')
  await page.evaluate(async () => fetch('/api/crm/lead-api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'reclassify' }) }))
  await page.waitForFunction((id) => S.leads.get(id).name === 'ישן בסטטוס', OS, { timeout: 30000 })
  assert(!(await L(OS)).answers.status && (await L(OS)).city === 'עיר בדיקה', '"סווג מחדש" פירק את status בליד הישן')

  step('בכרטיס הליד ובחיבור')
  await page.evaluate((id) => go('lead', id), h1.j.results[0].id); await page.waitForSelector('table.kv')
  const kv = await page.locator('table.kv').textContent()
  assert(kv.includes('הסיווג אצל הספק') && kv.includes('אין מענה') && kv.includes(S3) && kv.includes('רטרואקטיבית'), 'בכרטיס: הסיווג אצל הספק, המזהה, "רטרואקטיבית"')
  await page.evaluate(() => { go('settings'); leadApiLoad() }); await page.waitForFunction(() => /מהעבר/.test(document.querySelector('#leadApiCard')?.textContent || ''), null, { timeout: 20000 })
  assert((await page.locator('#leadApiCard').textContent()).includes('+ 1 מהעבר'), 'בחיבור: "+ 1 מהעבר"')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nעבודה מול המערכת של הספק — הכל עבר ✓')
} finally {
  await page.evaluate(async (phones) => { for (const l of live(S.leads).filter((l) => phones.includes(l.phone))) { await write('leads/' + l.id, { deletedAt: stamp() }, 'update').catch(() => {}); if (S.intakes.get(l.id)) await write('intakes/' + l.id, { deletedAt: stamp() }, 'update').catch(() => {}) } }, [P1, P2, P3, P4, '0537' + T, '0538' + T, '0539' + T, '0536' + T, '0535' + T]).catch((e) => console.error('ניקוי:', e.message))
  if (connId) await page.request.post(BASE + '/api/crm/lead-api', { data: { action: 'revoke', id: connId } }).catch(() => {})
  await b.close()
}
