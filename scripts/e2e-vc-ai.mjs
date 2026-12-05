/**
 * וויאסנטר — סיכום, תמלול וקישור ישיר לשיחה (דן 22/11). CDR סינתטי עם AIData (Insights.Summary + Transcript) לליד סינתטי
 * → הסיכום ביומן הליד (פעם אחת, גם כשה-CDR נשלח שוב) → "📝 תמלול" בכרטיס → מגירה עם סיכום, תמלול, הקלטה וקישור → #call:<id> פותח ישר
 * → הסיכום נכנס ל"הכר את הלקוח". השרת עם VOICENTER_WEBHOOK_SECRET ב-.env.local. הכל נמחק בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const L = 'e2evcai-lead', PH = '0549990001', IVR = 'e2evcai-' + Date.now()
const cdr = (extra) => ({ ivruniqueid: IVR, type: 'Outgoing', direction: 'out', callerextension: '101', target: PH, status: 'ANSWER', isAnswer: 1, time: Math.floor(Date.now() / 1000) + 7200, duration: 200, actualCallDuration: 190, record: 'https://example.com/rec/' + IVR + '.mp3', var_leadId: L, ...extra })
const post = (body) => fetch(BASE + '/api/voicenter/cdr?key=' + encodeURIComponent(env.VOICENTER_WEBHOOK_SECRET || ''), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(([L, PH]) => write('leads/' + L, { id: L, name: 'מתעניין שיחה Test', phone: PH, stage: 'contacted', division: 'finance', source: 'manual', createdAt: stamp(), updatedAt: stamp(), log: [] }), [L, PH])
  await page.waitForFunction((L) => S.leads.has(L), L)

  step('CDR ראשון בלי AI, ואחריו אותו CDR עם סיכום ותמלול')
  assert((await post(cdr({}))).Err === 0, 'CDR נקלט')
  const ai = { AIData: { Insights: { Summary: 'הלקוח מבקש הלוואה של 80 אלף כנגד רכב 2020, נשוי, שכיר.' }, Transcript: [{ Speaker: 'Agent', Text: 'שלום, מדבר דן מהר-אל' }, { Speaker: 'Customer', Text: 'היי, אני צריך 80 אלף' }] } }
  assert((await post(cdr(ai))).Err === 0, 'CDR עם AIData נקלט')
  assert((await post(cdr(ai))).Err === 0, 'שליחה חוזרת — נקלט בלי כפילות')
  await page.waitForFunction(([L, IVR]) => S.calls.has(IVR) && S.calls.get(IVR).aiSummary && (S.leads.get(L).log || []).some((x) => x.ref === 'vc-ai-' + IVR), [L, IVR], { timeout: 20000 })
  const n = await page.evaluate(([L, IVR]) => S.leads.get(L).log.filter((x) => x.ref === 'vc-ai-' + IVR).length, [L, IVR])
  assert(n === 1, 'הסיכום ביומן הליד — פעם אחת')

  step('בכרטיס הליד: "📝 תמלול" → מגירה עם הכל')
  await page.evaluate((L) => go('lead', L), L); await page.waitForTimeout(400)
  assert(await page.locator('text=🤖 סיכום: הלקוח מבקש הלוואה').count() >= 1, 'הסיכום מתחת לשיחה')
  await page.locator('[data-vcinfo="' + IVR + '"]').click(); await page.waitForSelector('.drawer')
  const dt = await page.locator('.drawer').textContent()
  assert(/נציג:\s*שלום, מדבר דן/.test(dt) && /לקוח:\s*היי, אני צריך 80 אלף/.test(dt), 'תמלול: נציג / לקוח')
  assert(await page.locator('.drawer audio').count() === 1, 'נגן הקלטה במגירה')
  await page.locator('[data-vccopy="' + IVR + '"]').click(); await page.waitForTimeout(300)
  const link = await page.evaluate(() => navigator.clipboard.readText())
  assert(link.endsWith('#call:' + encodeURIComponent(IVR)), 'קישור ישיר: ' + link.replace(/^https?:\/\/[^/]+/, ''))

  step('הקישור הישיר פותח את השיחה')
  const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errs.push(e.message))
  await p2.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '') + '#call:' + encodeURIComponent(IVR))
  await p2.waitForSelector('.drawer', { timeout: 60000 })
  assert(/תמלול/.test(await p2.locator('.drawer').textContent()) && (await p2.evaluate(() => S.view.tab)) === 'lead', 'נפתח כרטיס הליד + מגירת השיחה')
  await p2.close()

  step('הסיכום נכנס ל"הכר את הלקוח"')
  await page.evaluate((L) => { $('layer').innerHTML = ''; go('intake', L) }, L)
  await page.waitForFunction((L) => /📞 סיכום שיחה: הלקוח מבקש הלוואה/.test((S.intakes.get(L) || {}).freeText || ''), L, { timeout: 8000 })
  assert(true, 'במלל החופשי: "📞 סיכום שיחה: …"')
  step('דן 3/12: ליד שחתם → לקוח; שיחה של ניסים עם תיאור, סיכום, הערות והקלטה — בכרטיס הלקוח וביומן שלו')
  const C = 'e2evcai-client', IVR2 = 'e2evcai2-' + Date.now()
  await page.evaluate(([L, C, PH]) => Promise.all([write('clients/' + C, { id: C, name: 'לקוח שיחה Test', phone: PH, division: 'finance', stage: 'signed_collecting_docs', leadId: L, createdAt: stamp(), log: [] }), write('leads/' + L, { stage: 'won', clientId: C }, 'update')]), [L, C, PH])
  await page.waitForFunction(([L, C]) => S.clients.has(C) && S.leads.get(L).clientId === C, [L, C])
  const r2 = await post({ ivruniqueid: IVR2, type: 'Incoming', direction: 'in', caller: PH, targetextension: 'F36WOOgg', representative_name: 'ניסים', status: 'ANSWER', isAnswer: 1, time: Math.floor(Date.now() / 1000) + 7200, duration: 300, actualCallDuration: 280,
    record: 'https://example.com/rec/' + IVR2 + '.mp3', notes: 'לשלוח לו רשימת מסמכים', AIData: { Insights: { Description: 'בירור על מצב ההגשה', Summary: 'הלקוח שואל מתי תגיע תשובה מהבנק.' } } })
  assert(r2.Err === 0, 'CDR נקלט')
  await page.waitForFunction(([C, IVR2]) => S.calls.has(IVR2) && (S.clients.get(C).log || []).some((x) => x.ref === 'vc-ai-' + IVR2), [C, IVR2], { timeout: 20000 })
  const cl = await page.evaluate(([C, IVR2]) => ({ call: S.calls.get(IVR2), log: S.clients.get(C).log.find((x) => x.ref === 'vc-ai-' + IVR2) }), [C, IVR2])
  assert(cl.call.clientId === C && /תיאור: בירור על מצב ההגשה/.test(cl.log.text) && /🤖 סיכום שיחה: הלקוח שואל/.test(cl.log.text) && /הערות הנציג: לשלוח/.test(cl.log.text), 'ביומן הלקוח: תיאור, סיכום, הערות הנציג — והשיחה משויכת ללקוח')
  assert((await post({ ivruniqueid: IVR2, type: 'Incoming', direction: 'in', caller: PH, status: 'ANSWER', isAnswer: 1, time: Math.floor(Date.now() / 1000) + 7200, notes: 'לשלוח לו רשימת מסמכים', AIData: { Insights: { Description: 'בירור על מצב ההגשה', Summary: 'הלקוח שואל מתי תגיע תשובה מהבנק.' } } })).Err === 0, 'שליחה חוזרת')
  await page.waitForTimeout(1500)
  assert((await page.evaluate(([C, IVR2]) => S.clients.get(C).log.filter((x) => x.ref === 'vc-ai-' + IVR2).length, [C, IVR2])) === 1, 'ביומן הלקוח — פעם אחת')
  step('ניסים (לא בעלים) פותח את כרטיס הלקוח')
  await page.evaluate(() => { S.isOwner = false; S.canTask = true })
  await page.evaluate((C) => go('client', C), C); await page.waitForSelector('text=שיחות')
  const card = await page.locator('section.card', { hasText: 'מהמרכזייה' }).textContent()
  assert(card.includes('בירור על מצב ההגשה') && card.includes('הלקוח שואל מתי') && card.includes('לשלוח לו רשימת מסמכים') && card.includes('הלקוח מבקש הלוואה'), 'בכרטיס הלקוח: תיאור, סיכום, הערות — וגם השיחה מלפני החתימה (מהליד)')
  assert((await page.locator('section.card', { hasText: 'מהמרכזייה' }).locator('audio').count()) >= 2, 'ההקלטות בכרטיס הלקוח')
  await page.evaluate(() => { S.isOwner = true })
  await page.evaluate((C) => write('clients/' + C, { deletedAt: stamp() }, 'update'), C).catch(() => {})

  step('דן 5/12: "לא רואה הקלטות בכרטיס הלקוח" — לקוח שהליד שלו לא קושר (או ליד כפול עם אותו מספר)')
  const C2 = 'e2evcai-c2', L2 = 'e2evcai-l2', PH2 = '0549990002', IVR3 = 'e2evcai3-' + Date.now(), C3 = 'e2evcai-c3'
  await page.evaluate(([C2, L2, PH2, C3]) => Promise.all([
    write('clients/' + C2, { id: C2, name: 'לקוח בלי קישור Test', phone: PH2, division: 'finance', stage: 'signed_collecting_docs', createdAt: stamp(), log: [] }),
    write('leads/' + L2, { id: L2, name: 'ליד כפול Test', phone: '+972 ' + PH2.slice(1), stage: 'contacted', division: 'finance', source: 'manual', createdAt: stamp(), updatedAt: stamp(), log: [] }),
    write('clients/' + C3, { id: C3, name: 'לקוח בלי שיחות Test', phone: '0549990003', division: 'finance', stage: 'signed_collecting_docs', createdAt: stamp(), log: [] })]), [C2, L2, PH2, C3])
  await page.waitForFunction(([C2, L2, C3]) => S.clients.has(C2) && S.leads.has(L2) && S.clients.has(C3), [C2, L2, C3])
  const r3 = await post({ ivruniqueid: IVR3, type: 'Outgoing', direction: 'out', target: PH2, status: 'ANSWER', isAnswer: 1, time: Math.floor(Date.now() / 1000) + 7200, duration: 120, actualCallDuration: 110,
    RecordURL: 'https://example.com/rec/' + IVR3 + '.mp3', AIData: { Insights: { Summary: 'עדכון ללקוח על השמאות ביום חמישי.' } } })
  assert(r3.Err === 0, 'CDR נקלט')
  await page.waitForFunction(([C2, IVR3]) => S.calls.has(IVR3) && (S.clients.get(C2).log || []).some((x) => x.ref === 'vc-ai-' + IVR3), [C2, IVR3], { timeout: 20000 })
  const c3 = await page.evaluate(([L2, C2, IVR3]) => { const c = S.calls.get(IVR3); return { lead: c.leadId, client: c.clientId, rec: c.record } }, [L2, C2, IVR3])
  assert(c3.lead === L2 && c3.client === C2 && /\.mp3$/.test(c3.rec), 'השרת: השיחה שויכה גם לליד וגם ללקוח לפי הטלפון, עם ההקלטה (RecordURL)')
  /* שיחה ישנה שנשמרה רק על הליד (לפני התיקון) — מופיעה בכרטיס לפי הטלפון */
  const IVR4 = 'e2evcai4-' + Date.now()
  await page.evaluate(([IVR4, L2, PH2]) => write('calls/' + IVR4, { id: IVR4, ivr: IVR4, at: new Date(Date.now() - 864e5).toISOString(), dir: 'in', customer: PH2, leadId: L2, clientId: null, answered: true, talkSec: 75, record: 'https://example.com/rec/old.mp3', aiSummary: 'שיחה ישנה לפני התיקון' }), [IVR4, L2, PH2])
  await page.waitForFunction((IVR4) => S.calls.has(IVR4), IVR4)
  await page.evaluate((C2) => go('client', C2), C2); await page.waitForSelector('#clientCalls')
  const card2 = await page.locator('#clientCalls').textContent()
  assert(card2.includes('עדכון ללקוח על השמאות') && card2.includes('שיחה ישנה לפני התיקון') && card2.includes('2 עם הקלטה') && (await page.locator('#clientCalls audio').count()) === 2, 'בכרטיס הלקוח: 2 השיחות, 2 הקלטות וסיכומים — גם הישנה שנשמרה רק על הליד')
  await page.evaluate((C3) => go('client', C3), C3); await page.waitForSelector('#clientCalls')
  assert(/אין עדיין שיחות מהמרכזייה/.test(await page.locator('#clientCalls').textContent()), 'לקוח בלי שיחות: הכרטיס מופיע ומסביר (לא נעלם)')
  await page.setViewportSize({ width: 390, height: 900 }); await page.evaluate((C2) => go('client', C2), C2); await page.waitForSelector('#clientCalls'); await page.waitForTimeout(300)
  if (process.env.SHOT) await page.locator('#clientCalls').screenshot({ path: process.env.SHOT })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.evaluate(async (x) => { for (const p of x) await write(p, { deletedAt: stamp() }, 'update').catch(() => {}) }, ['clients/' + C2, 'clients/' + C3, 'leads/' + L2, 'calls/' + IVR3, 'calls/' + IVR4])
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nהכל עבר ✓')
} finally {
  await page.evaluate(async ([L, IVR]) => { for (const p of ['leads/' + L, 'calls/' + IVR, 'intakes/' + L]) await write(p, { deletedAt: stamp() }, 'update').catch(() => {}) }, [L, IVR]).catch(() => {})
  await b.close()
}
