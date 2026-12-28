/**
 * שלב 1א בהשלמת החוסרים לפי האפיון (28/12):
 *   1.2 הספק של טבלת לידים (דן 28/12, ש2: "כן אלכס · כן לתקן את הלידים שנכנסו"): שיווק ← "הספק של כל טבלה" → חלון לפני שמירה: כמה לידים, לפי חודש, "נכנס מהספק" היום,
 *       מה בחשבון של הספק הקודם ומה אחרי · ביטול = הבחירה חוזרת, כלום לא נשמר · שמור + "גם הלידים שכבר נכנסו" → המשווק בכל ליד, "נכנס מהספק" = הספק החדש,
 *       origin בליד בלי שינוי ומוצג "נרשם בכניסה" · ליד חדש אחרי הסימון — לפי origin שלו · "לזיכוי" רק אצל אבינועם.
 *   1.3 "ההחלטות שלי" ← תיק "פתוח" שהאישור שלו נדחה / בוטל / הסתיים: בחירת מצב בחלון הקיים · "✓ נכון כך" · תיק תקין / סגור / נדל״ן — לא ברשימה.
 *   1.4 "בביצוע" מוקדם: גוף אחד "בוצע" והציר בשמאות → אזהרה בכרטיס (מאחורי המתג), המצב נשאר.
 *   390 / 768 / 1280 · עובדת אחרת לא רואה · נתונים סינתטיים.
 *   BASE_URL=http://localhost:3000 node scripts/e2e-stage1a.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const SHOT = process.env.SHOTS || ''
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), ID = (k) => 'e2es1a-' + k + '-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const open = async (who, role, label, vp = { width: 1280, height: 900 }) => {
  const ctx = await b.newContext({ viewport: vp, timezoneId: 'Asia/Jerusalem' })
  await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(who, role, label), url: BASE }])
  const page = await ctx.newPage(); page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.addInitScript(([r, l]) => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: r, label: l })) }, [who, label])
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  return page
}
const SK = 'e2es1a' + RUN, LABEL = 'פייסבוק בדיקה ' + RUN
const L1 = ID('l1'), L2 = ID('l2'), L3 = ID('l3'), LN = ID('lnew')
const C1 = ID('fin'), C2 = ID('rej'), C3 = ID('ok'), C4 = ID('won'), C5 = ID('re'), C6 = ID('exec')
const leads = [L1, L2, L3, LN], clients = [C1, C2, C3, C4, C5, C6]
let page, sheets0 = null, look0 = null, ok0 = null
try {
  page = await open('dan', 'owner', 'דן')
  ;[sheets0, look0, ok0] = await page.evaluate(() => [S.settings.leadSheets || null, S.settings.newLook || 'off', S.settings.statusOk || null])
  await page.evaluate(async ([SK, LABEL, L1, L2, L3, RUN]) => {
    await write('settings/main', { leadSheets: [...(S.settings.leadSheets || []), { key: SK, fileId: SK + '000000000000', label: LABEL, marketer: 'אבינועם', manual: false }] }, 'update')
    const base = (id, i, m) => ({ id, name: 'ליד פייסבוק ' + i + ' ' + RUN, phone: '05099' + RUN.slice(-3) + '00' + i, source: 'sheet', sheet: LABEL, srcKey: SK, marketer: 'אבינועם', stage: 'new', createdAt: '2026-' + m + '-10T10:00:00.000Z' })
    await write('leads/' + L1, base(L1, 1, '11'), 'create'); await write('leads/' + L2, base(L2, 2, '11'), 'create'); await write('leads/' + L3, base(L3, 3, '12'), 'create')
  }, [SK, LABEL, L1, L2, L3, RUN])
  await page.waitForFunction((ids) => ids.every((i) => S.leads.has(i)), [L1, L2, L3])
  await page.waitForFunction((ids) => ids.every((i) => S.leads.get(i).origin && S.leads.get(i).origin.sup), [L1, L2, L3], { timeout: 15000 }).catch(() => {})
  const o0 = await page.evaluate((ids) => ids.map((i) => [leadSupOrig(S.leads.get(i)), (S.leads.get(i).origin || {}).sup || '', leadHasCredit(S.leads.get(i)), leadCostOf(S.leads.get(i))]), [L1, L2, L3])
  assert(o0.every((x) => x[0] === 'אבינועם' && x[2] === true), 'לפני: שלושת הלידים "נכנס מהספק" = אבינועם, "לזיכוי" אפשרי (' + o0.map((x) => x[3]).join('/') + ' ₪)')
  /* 1.2 — חלון לפני שמירה */
  await page.evaluate(() => go('marketing')); await page.waitForSelector(`[data-srcsup="${SK}"]`, { timeout: 20000 })
  await page.selectOption(`[data-srcsup="${SK}"]`, 'אלכס'); await page.waitForSelector('#dform')
  const dt = (await page.innerText('#dform')).replace(/\s+/g, ' ')
  assert(dt.includes('אבינועם ← אלכס') && /לידים מהטבלה 3/.test(dt) && /2026-11: 2 · 2026-12: 1/.test(dt) && /"נכנס מהספק" היום אבינועם: 3/.test(dt) && /"לזיכוי" \(רק אצל אבינועם\) 3 ← 0/.test(dt), 'החלון: מה היה ← מה יהיה · 3 לידים · לפי חודש · נכנס מהספק · לזיכוי 3 ← 0')
  assert(/בחשבון הלידים של "אבינועם" היום/.test(dt) && /אחרי השינוי — בחשבון של "אלכס" 0 לידים/.test(dt), 'החלון: כמה בחשבון של הספק הקודם, וכמה אחרי')
  if (SHOT) { await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: SHOT + '/s1a-sup-390.png' }); await page.setViewportSize({ width: 1280, height: 900 }) }
  await page.click('#layer [data-close]'); await page.waitForTimeout(400)
  const afterCancel = await page.evaluate(([SK, L1]) => [document.querySelector('[data-srcsup="' + SK + '"]').value, leadSources().find((s) => srcKey(s) === SK).marketer, S.leads.get(L1).marketer], [SK, L1])
  assert(afterCancel.join('|') === 'אבינועם|אבינועם|אבינועם', 'ביטול → הבחירה חוזרת לאבינועם, כלום לא נשמר')
  await page.selectOption(`[data-srcsup="${SK}"]`, 'אלכס'); await page.waitForSelector('#dform [name=orig]')
  await page.check('#dform [name=orig]'); await page.click('#dsave')
  await page.waitForFunction((ids) => ids.every((i) => S.leads.get(i).marketer === 'אלכס'), [L1, L2, L3], { timeout: 20000 })
  const o1 = await page.evaluate((ids) => ids.map((i) => { const l = S.leads.get(i); return [leadSupOrig(l), leadSupNow(l), (l.origin || {}).sup || '', leadHasCredit(l), leadCostOf(l)] }), [L1, L2, L3])
  assert(o1.every((x) => x[0] === 'אלכס' && x[1] === 'אלכס'), 'אחרי: "נכנס מהספק" והספק היום = אלכס בשלושת הלידים')
  assert(o1.every((x, i) => x[2] === (o0[i][1])), 'origin בליד לא השתנה (נשמר כפי שנרשם בכניסה)')
  assert(o1.every((x) => x[3] === false && x[4] === 0), 'אצל אלכס — אין "לזיכוי" ואין מחיר לליד')
  const src = await page.evaluate((SK) => leadSources().find((s) => srcKey(s) === SK), SK)
  assert(src.marketer === 'אלכס' && src.origAll && src.origAll.sup === 'אלכס' && src.origAll.at, 'בהגדרות: הטבלה = אלכס + "גם הלידים שכבר נכנסו" עם תאריך')
  await page.evaluate((L1) => go('lead', L1), L1).catch(() => {})
  await page.evaluate((L1) => { if (typeof openLead === 'function') openLead(L1) }, L1).catch(() => {})
  const det = await page.evaluate((L1) => { const l = S.leads.get(L1); return srcHistText(l) }, L1)
  assert(/אבינועם ← אלכס/.test(det), 'שינויי שיוך בליד: אבינועם ← אלכס (' + det.slice(0, 60) + ')')
  /* ליד חדש מהטבלה אחרי הסימון — לפי origin שלו */
  await page.evaluate(async ([LN, SK, LABEL, RUN]) => { await write('leads/' + LN, { id: LN, name: 'ליד חדש ' + RUN, phone: '0509900' + RUN.slice(-3), source: 'sheet', sheet: LABEL, srcKey: SK, marketer: 'אלכס', stage: 'new', createdAt: new Date(Date.now() + 60e3).toISOString() }, 'create') }, [LN, SK, LABEL, RUN])
  await page.waitForFunction((LN) => S.leads.has(LN), LN)
  assert(await page.evaluate((LN) => leadSupOrig(S.leads.get(LN)) === 'אלכס' && !origFixOf(S.leads.get(LN), srcOfLead(S.leads.get(LN))), LN), 'ליד שנכנס אחרי הסימון — "נכנס מהספק" לפי origin שלו, בלי תיקון')
  /* 1.3 — סתירה בין סטטוס לאישור */
  await page.evaluate(async ([C1, C2, C3, C4, C5, C6, RUN]) => {
    const base = { division: 'finance', log: [], createdAt: stamp(), fee: 10000, baseAmount: 300000 }
    await write('clients/' + C1, { id: C1, name: 'תיק פתוח אישור הסתיים ' + RUN, ...base, status: 'open', stage: 'execution', approval: 'finished', submissions: [] })
    await write('clients/' + C2, { id: C2, name: 'תיק פתוח אישור בוטל ' + RUN, ...base, status: 'open', stage: 'submitted', approval: 'cancelled', submissions: [] })
    await write('clients/' + C3, { id: C3, name: 'תיק פתוח תקין ' + RUN, ...base, status: 'open', stage: 'submitted', approval: 'pending', submissions: [] })
    await write('clients/' + C4, { id: C4, name: 'תיק הסתיים ' + RUN, ...base, status: 'won', stage: 'completed', approval: 'finished', submissions: [] })
    await write('clients/' + C5, { id: C5, name: 'תיק נדלן ' + RUN, ...base, division: 'realestate', status: 'open', stage: 'completed', submissions: [] })
    await write('clients/' + C6, { id: C6, name: 'תיק בוצע בשמאות ' + RUN, ...base, status: 'open', stage: 'appraisal', approval: 'approved', proc: { type: 'mortgage', step: 'appraisal' }, submissions: [{ bank: 'גוף בדיקה', status: 'executed' }] })
  }, [...clients, RUN])
  await page.waitForFunction((ids) => ids.every((i) => S.clients.has(i)), clients)
  const sc = await page.evaluate(() => statusContra().map((x) => x.c.id))
  assert(sc.includes(C1) && sc.includes(C2), 'ברשימה: פתוח + אישור הסתיים · פתוח + אישור בוטל')
  assert(![C3, C4, C5].some((i) => sc.includes(i)), 'לא ברשימה: תיק פתוח תקין · תיק שהסתיים · נדל״ן')
  await page.evaluate(() => go('decisions')); await page.waitForSelector('#decisions', { timeout: 20000 })
  await page.evaluate(() => { for (const x of decisionItems()) if (x.key.startsWith('status-contra')) S.f['decLim' + x.key] = 999; render() })
  await page.waitForSelector(`#decisions [data-scrow="${C1}"]`, { timeout: 15000 })
  const t = (await page.textContent('#decisions')).replace(/\s+/g, ' ')
  assert(/תיק "פתוח" שהאישור שלו נדחה \/ בוטל \/ הסתיים \(\d+\)/.test(t), 'בהחלטות שלי: הכרטיס עם המספר')
  if (SHOT) { await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate((C1) => document.querySelector('[data-scrow="' + C1 + '"]').scrollIntoView({ block: 'center' }), C1); await page.waitForTimeout(300); await page.screenshot({ path: SHOT + '/s1a-contra-390.png' }); await page.setViewportSize({ width: 1280, height: 900 }) }
  const before1 = await page.evaluate((C1) => JSON.stringify(S.clients.get(C1)), C1)
  await page.click(`#decisions [data-scpick="${C1}"][data-k="won"]`); await page.waitForSelector('#dform')
  await page.click('#layer [data-close]'); await page.waitForTimeout(300)
  assert(await page.evaluate(([C1, b]) => JSON.stringify(S.clients.get(C1)) === b, [C1, before1]), 'פתיחת החלון וביטול → התיק בלי שינוי')
  await page.click(`#decisions [data-scpick="${C1}"][data-k="won"]`); await page.waitForSelector('#dform'); await page.click('#dsave')
  await page.waitForFunction((C1) => S.clients.get(C1).status === 'won', C1, { timeout: 15000 })
  assert(!(await page.evaluate(() => statusContra().map((x) => x.c.id))).includes(C1), '"הסתיים בהצלחה" באותו חלון כמו בכרטיס → נשמר ויוצא מהרשימה')
  await page.waitForSelector(`#decisions [data-scok="${C2}"]`); await page.click(`#decisions [data-scok="${C2}"]`)
  await page.waitForFunction((C2) => !statusContra().some((x) => x.c.id === C2), C2, { timeout: 15000 })
  assert(await page.evaluate((C2) => { const c = S.clients.get(C2); return c.status === 'open' && c.approval === 'cancelled' && !!(S.settings.statusOk || {})[C2] }, C2), '"✓ נכון כך" → התיק נשאר כמו שהוא (פתוח, אישור בוטל) ויוצא מהרשימה')
  /* 1.4 — "בביצוע" מוקדם */
  const k6 = await page.evaluate((C6) => { const c = S.clients.get(C6), k = nlState(c, clientMoney(c)); return [k, nlConflict(c, k)] }, C6)
  assert(k6[0] === 'exec' && /גוף אחד סומן "בוצע", אבל הציר עוד ב"שמאות"/.test(k6[1]), '"בביצוע" מוקדם: המצב נשאר "בביצוע" + אזהרה "גוף אחד סומן בוצע, אבל הציר עוד בשמאות"')
  const k1 = await page.evaluate((C3) => { const c = S.clients.get(C3), k = nlState(c, clientMoney(c)); return nlConflict(c, k) }, C3)
  assert(!/סומן "בוצע"/.test(k1), 'תיק בלי "בוצע" — בלי האזהרה')
  await page.evaluate(() => write('settings/main', { newLook: 'dan' }, 'update')); await page.waitForFunction(() => nlOn())
  await page.evaluate((C6) => go('client', C6), C6); await page.waitForTimeout(800)
  await page.evaluate((C6) => { if (S.view !== 'client') { S.clientId = C6; go('client', C6) } }, C6)
  await page.waitForFunction(() => /גוף אחד סומן "בוצע"/.test(document.body.textContent), null, { timeout: 15000 })
  assert(true, 'בכרטיס (המתג דלוק): האזהרה מוצגת')
  if (SHOT) { await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300); await page.screenshot({ path: SHOT + '/s1a-exec-390.png' }) }
  for (const vp of [{ width: 390, height: 844 }, { width: 768, height: 1000 }, { width: 1280, height: 900 }]) {
    for (const v of ['decisions', 'marketing']) {
      await page.setViewportSize(vp); await page.evaluate((v) => go(v), v); await page.waitForTimeout(400)
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      assert(ov <= 1, vp.width + 'px ' + v + ' — בלי גלילה לרוחב')
    }
  }
  const hadas = await open('hadas', 'admin', 'הדס')
  await hadas.evaluate(() => go('decisions')); await hadas.waitForTimeout(1500)
  assert(!(await hadas.$('[data-scpick]')), 'עובדת אחרת לא רואה את רשימת הסתירות')
  assert(!page.errs.length && !hadas.errs.length, 'בלי שגיאות בדף' + (page.errs.length ? ': ' + page.errs[0] : ''))
  console.log('הכל עבר')
} finally {
  if (page) await page.evaluate(async ([leads, clients, sheets0, look0, ok0]) => {
    for (const i of leads) await write('leads/' + i, { deletedAt: stamp(), deletedBy: 'e2e' }, 'update').catch(() => {})
    for (const i of clients) await write('clients/' + i, { deletedAt: stamp(), deletedBy: 'e2e' }, 'update').catch(() => {})
    await write('settings/main', { leadSheets: sheets0 || [], newLook: look0, statusOk: ok0 || {} }, 'update').catch(() => {})
  }, [leads, clients, sheets0, look0, ok0]).catch(() => {})
  await b.close()
}
