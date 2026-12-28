/**
 * דן 27/12: קליטה זמנית של שיחות וויאסנטר מהמייל — הדוח "רשימת שיחות למערכת הר-אל" (13196, CSV כל 3 שעות), עד שה-CDR יעבוד.
 *   הגדרות ← מרכזייה ← 📧: כבוי → "הפעל — תצוגה מקדימה בלבד" → קובץ → ספירה בלי שום כתיבה · "קלוט" לפני אישור = 409
 *   → "✓ ראיתי — מעכשיו לקלוט" → השיחות בכרטיס הליד / הלקוח · נכנסת שלא נענתה = משימה אחת למספר (לא אם כבר חזרו אליו)
 *   · מספר לא מוכר: משימה, בלי ליד חדש · אותו קובץ שוב = 0 · Calls.csv מאוחר לאותה שיחה = מחליף, בלי כפילות · עובד = 403 · 390px.
 *   הסריקה מ-Gmail עצמה — tests/voicenter-mail.test.ts. נתונים סינתטיים בלבד.  BASE_URL=http://localhost:3000 node scripts/e2e-vc-mail.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), t6 = String(Date.now()).slice(-6)
const ph = (i) => '054' + t6 + i, intl = (p) => '972' + p.slice(1)
const P = { out: ph(1), miss: ph(2), back: ph(3), cl: ph(4), unk: ph(9) }
const L = { out: 'e2evcm-l1-' + RUN, miss: 'e2evcm-l2-' + RUN, back: 'e2evcm-l3-' + RUN }, C = 'e2evcm-c4-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const dir = mkdtempSync(join(tmpdir(), 'vcm-')), file = join(dir, 'calls.csv'), callsCsv = join(dir, 'Calls.csv')
writeFileSync(file, '\uFEFF' + ['משתמש,תאריך ושעה,מזהה מתקשר,מספר,כיוון שיחה,סוג שיחה,משך המתנה,משך שיחה,סטטוס השיחה,יעד',
  `נציג בדיקה,10:00:00 27-12-2026,0730000001,0730000001,Outgoing Call,Click2Call,00:00:05,00:02:10,ANSWER,${intl(P.out)}`,
  `נציג בדיקה,11:00:00 27-12-2026,${intl(P.miss)},0730000001,Incoming Call,Queue,00:00:20,00:00:00,CANCEL,0730000001`,
  `נציג בדיקה,11:05:00 27-12-2026,${intl(P.back)},0730000001,Incoming Call,Queue,00:00:20,00:00:00,BUSY,0730000001`,
  `נציג בדיקה,11:20:00 27-12-2026,0730000001,0730000001,Outgoing Call,Click2Call,00:00:05,00:00:00,CANCEL,${intl(P.back)}`,
  `נציג בדיקה,12:00:00 27-12-2026,${intl(P.unk)},0730000001,Incoming Call,Queue,00:00:10,00:00:00,CANCEL,0730000001`,
  `נציג בדיקה,12:30:00 27-12-2026,${intl(P.cl)},0730000001,Incoming Call,Queue,00:00:03,00:01:00,ANSWER,0730000001`].join('\r\n') + '\r\n')
/* אותה שיחה יוצאת (10:00:00) מ-Calls.csv, 20 שנ׳ אחר כך — כמו CDR שמגיע אחרי המייל */
writeFileSync(callsCsv, '\uFEFF' + ['מועד השיחה,לתשלום ₪,סוג,קו,מזהה מתקשר,יעד,קידומת,הקלטה,משך שיחה,',
  `27/12/2026 10:00:20,0,Extension Outgoing,${RUN}x,0500000099 (נציג בדיקה),${P.out},IL,,00:02:10,`].join('\r\n') + '\r\n')

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let vc0 = null
const card = () => page.evaluate(() => document.getElementById('vcMailCard')?.innerText || '')
const mine = (P) => page.evaluate((P) => {
  const phs = new Set(Object.values(P))
  return { calls: live(S.calls).filter((c) => String(c.id).startsWith('vml-') && phs.has(normPhone(c.customer))).length,
    tasks: live(S.tasks).filter((t) => Object.values(P).some((p) => String(t.id).startsWith('vcmm-' + p))).map((t) => t.id).sort(),
    unkLeads: live(S.leads).filter((l) => normPhone(l.phone) === P.unk).length }
}, P)
const upload = async (mode, f) => {
  await page.evaluate(() => { if (S.vcMail) S.vcMail.msg = '' })
  await page.setInputFiles(`input[data-vcmailfile="${mode}"]`, f)
  await page.waitForFunction((mode) => { const M = S.vcMail || {}; return !M.loading && !/…$/.test(M.msg || '') && (mode === 'preview' ? M.preview : M.last) }, mode, { timeout: 30000 })
  await page.waitForTimeout(800)
  return card()
}
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  vc0 = await page.evaluate(() => S.settings.vcMail || null)
  await page.evaluate(async ([L, C, P]) => {
    await write('settings/main', { vcMail: { on: false } }, 'update')
    const W = (id, name, phone, x = {}) => write('leads/' + id, { id, name, phone, stage: 'followup', resp: 'rami', division: 'finance', source: 'manual', createdAt: stamp(), log: [], ...x }, 'set')
    await W(L.out, 'ליד יוצאת Test', P.out); await W(L.miss, 'ליד לא נענתה', P.miss, { resp: 'nissim' }); await W(L.back, 'ליד שחזרו אליו', P.back)
    await write('clients/' + C, { id: C, name: 'לקוח בדיקה', phone: P.cl, division: 'finance', status: 'open', stage: 'signed_collecting_docs', resp: 'hadas', createdAt: stamp(), log: [] }, 'set')
  }, [L, C, P])
  await page.waitForFunction(([L, C]) => Object.values(L).every((id) => S.leads.has(id)) && S.clients.has(C), [L, C])
  await page.evaluate(() => go('settings')); await page.waitForSelector('#vcMailCard', { timeout: 20000 })
  await page.waitForFunction(() => S.vcMail && !S.vcMail.loading, null, { timeout: 20000 })
  let t = await card()
  assert(/כבוי/.test(t) && !(await page.locator('#vcMailCard input[data-vcmailfile]').count()), 'ברירת המחדל: כבוי — אין קליטה ואין העלאה')

  await page.click('#vcMailCard [data-act="vcMailOn"]'); await page.waitForFunction(() => S.settings.vcMail && S.settings.vcMail.on === true)
  t = await card()
  assert(/תצוגה מקדימה בלבד/.test(t) && !(await page.locator('[data-act="vcMailApprove"]').count()), 'הופעל — "תצוגה מקדימה בלבד"; אין אישור לפני שרואים תצוגה מקדימה')
  t = await upload('preview', file)
  assert(/עוד לא נכתב כלום/.test(t) && /6 שורות בקובץ/.test(t), 'תצוגה מקדימה: 6 שורות, "עוד לא נכתב כלום"')
  assert(/6 שיחות חדשות ייכנסו: 4 בכרטיס ליד · 1 בכרטיס לקוח · 1 ממספר לא מוכר/.test(t), 'מה ייכנס: 4 בכרטיס ליד · 1 בכרטיס לקוח · 1 ממספר לא מוכר (' + (/\d+ שיחות חדשות[^\n]*/.exec(t) || [''])[0] + ')')
  assert(/משימות "לחזור ללקוח": 2 ייפתחו/.test(t) && /1 כבר חזרו אליהם/.test(t), 'משימות: 2 ייפתחו (הלא נענתה + המספר הלא מוכר), 1 כבר חזרו אליו')
  await page.waitForTimeout(1500)
  let m = await mine(P)
  assert(m.calls === 0 && m.tasks.length === 0 && m.unkLeads === 0, 'בתצוגה המקדימה לא נכתב כלום — אין שיחות, אין משימות, אין ליד')
  const st409 = await page.evaluate(async () => (await fetch('/api/voicenter/mail', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'run', text: 'x' }) })).status)
  assert(st409 === 409, '"קלוט" לפני אישור — נדחה בשרת (409)')

  await page.click('#vcMailCard [data-act="vcMailApprove"]'); await page.waitForFunction(() => S.settings.vcMail && !!S.settings.vcMail.approvedAt)
  await page.waitForFunction(() => /אושר/.test(document.getElementById('vcMailCard')?.innerText || ''), null, { timeout: 10000 }).catch(() => {})
  t = await card(); assert(/קולט/.test(t) && /אושר/.test(t), 'אחרי "✓ ראיתי" — "קולט" (' + t.replace(/\n/g, ' ').slice(0, 300) + ')')
  t = await upload('run', file)
  assert(/📥 נקלט/.test(t) && /שיחות חדשות נכנסו/.test(t), 'נקלט (' + t.replace(/\n/g, ' ').slice(0, 200) + ')')
  await page.waitForFunction(([L]) => (S.leads.get(L.out).calls || []).length === 1 && (S.leads.get(L.miss).calls || []).length === 1 && (S.leads.get(L.back).calls || []).length === 2, [L], { timeout: 20000 })
  assert(true, 'השיחות בכרטיסי הלידים: יוצאת אחת, לא נענתה אחת, ושתיים (נכנסת + חזרו אליו)')
  await page.waitForFunction(([P]) => live(S.tasks).filter((t) => Object.values(P).some((p) => String(t.id).startsWith('vcmm-' + p))).length === 2, [P], { timeout: 20000 })
  m = await mine(P)
  assert(m.tasks.join() === ['vcmm-' + P.miss + '-2026-12-27', 'vcmm-' + P.unk + '-2026-12-27'].sort().join(), 'משימה אחת לכל מספר שלא נענה — לא למי שכבר חזרו אליו (' + m.tasks.join(', ') + ')')
  const tk = await page.evaluate((id) => S.tasks.get(id), 'vcmm-' + P.miss + '-2026-12-27')
  assert(tk.leadId === L.miss && tk.resp === 'nissim' && /לחזור ללקוח — שיחה שלא נענתה: ליד לא נענתה/.test(tk.title), 'המשימה על הליד, לאחראי שלו')
  assert(m.unkLeads === 0, 'מספר לא מוכר — לא נפתח ליד (החלטה של דן)')

  t = await upload('run', file)
  assert(/0 שיחות חדשות נכנסו/.test(t) && /6<\/b>|6 כבר נקלטו|כבר נקלטו ממייל קודם/.test(t), 'אותו קובץ שוב (המייל הבא) — 0 חדשות, הכל "כבר נקלטו"')
  m = await mine(P); assert(m.tasks.length === 2, 'ואין משימה כפולה')

  /* Calls.csv מאוחר לאותה שיחה — מחליף את הרשומה מהמייל */
  const imp = await page.evaluate(async (text) => { const r = await fetch('/api/voicenter/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) }); return r.json() }, readFileSync(callsCsv, 'utf8'))
  assert(imp.ok && imp.imported === 1, 'Calls.csv לאותה שיחה נקלט')
  await page.waitForFunction(([L]) => { const c = S.leads.get(L.out).calls || []; return c.length === 1 && /^vc-vcx-/.test(c[0].cdr || '') }, [L], { timeout: 20000 })
  assert(true, 'בכרטיס הליד עדיין שיחה אחת — עודכנה בפרטי המרכזייה, לא כפולה')
  const tbl = await page.evaluate((p) => live(S.calls).filter((c) => !c.hidden && normPhone(c.customer) === p).map((c) => c.source), P.out)
  assert(tbl.join() === 'export', 'בטבלת השיחות של הכרטיס — רק הרשומה של המרכזייה (' + tbl.join() + ')')
  const hid = await page.evaluate((p) => live(S.calls).filter((c) => String(c.id).startsWith('vml-') && normPhone(c.customer) === p).map((c) => !!c.hidden && !!c.supersededBy), P.out)
  assert(hid.length === 1 && hid[0] === true, 'הרשומה מהמייל מוסתרת ומסומנת "הוחלפה"')

  const ctxA = await b.newContext(); await ctxA.addCookies([{ name: 'harel_crm_user', value: cookie('e2e-admin-' + RUN, 'admin', 'מנהל'), url: BASE }])
  const pA = await ctxA.newPage(); await pA.goto(BASE + '/crm/login').catch(() => {})
  const stA = await pA.evaluate(async () => [(await fetch('/api/voicenter/mail')).status, (await fetch('/api/voicenter/mail', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"action":"preview","text":"x"}' })).status])
  assert(stA[0] === 403 && stA[1] === 403, 'עובד שאינו דן = 403'); await ctxA.close()
  for (const [w, h] of [[390, 844], [768, 1000], [1280, 900]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(300)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && !!document.getElementById('vcMailCard')), w + 'px בלי גלילה לרוחב')
    if (process.env.SHOTS) { await page.evaluate(() => document.getElementById('vcMailCard').scrollIntoView()); await page.screenshot({ path: process.env.SHOTS + '/vcmail-' + w + '.png' }) }
  }
  await page.click('#vcMailCard [data-act="vcMailOff"]'); await page.waitForFunction(() => S.settings.vcMail && S.settings.vcMail.on === false)
  await page.waitForFunction(() => /כבוי/.test(document.getElementById('vcMailCard')?.innerText || ''), null, { timeout: 10000 }).catch(() => {})
  assert(/כבוי/.test(await card()) && !(await page.locator('#vcMailCard input[data-vcmailfile]').count()), '"כבה" — חוזר לכבוי')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('✓ הכל עבר')
} catch (e) { console.error(e.message); process.exitCode = 1 }
finally {
  await page.evaluate(async ([L, C, P, vc0]) => {
    await write('settings/main', { vcMail: vc0 || { on: false } }, 'update').catch(() => {})
    for (const id of Object.values(L)) await write('leads/' + id, { deletedAt: stamp() }, 'update').catch(() => {})
    await write('clients/' + C, { deletedAt: stamp() }, 'update').catch(() => {})
    for (const t of live(S.tasks).filter((t) => Object.values(P).some((p) => String(t.id).startsWith('vcmm-' + p)))) await write('tasks/' + t.id, { deletedAt: stamp() }, 'update').catch(() => {})
  }, [L, C, P, vc0]).catch(() => {})
  await b.close()
}
