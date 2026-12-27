/**
 * 🎨 מראה חדש — חלק א (דן 27/12: ע1–ע4 · docs/CLIENT_STATUS_MAP.md). נתונים סינתטיים בלבד.
 * מתג כבוי = הכרטיס כמו קודם · "רק אצלי" = רק דן · מצב אחד מחושב (הוגש / בביצוע / הגבייה בוצעה / הפסד גובר על בוטל / נדחה) · "חסרים פרטים" כתום
 * פרטי הלקוח + מאיפה הגיע + WISE · הציר הקיים מעל · חלון "בביצוע": סכום ריק, תאריך היום → נשמר בהגשה הקיימת, הסימון יורד
 * "להשלים אחר כך" שומר מה שמולא · "ללא הצלחה" עם יתרה = חייב אישור · הצפייה לא כותבת · כיבוי מחזיר · 390px
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const ok = (c, m) => { if (!c) { console.error('✗ ' + m); process.exitCode = 1 } else console.log('✓ ' + m) }
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const RUN = Date.now().toString(36)
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const open = async (k, r, l) => { const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' }); await ctx.addCookies([{ name: 'harel_crm_user', value: cookie(k, r, l), url: BASE }])
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.addInitScript(([k, l]) => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: k, label: l })) }, [k, l])
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 }); return { page, errs } }
const id = (k) => 'e2enl-' + k + '-' + RUN, ids = []
let dan, had
const card = async (P, cid) => { await P.evaluate((cid) => { go('client', cid) }, cid); await P.waitForSelector('.chead', { timeout: 15000 }); await P.waitForTimeout(250) }
const get = (P, cid) => P.evaluate((cid) => JSON.parse(JSON.stringify(S.clients.get(cid))), cid)
try {
  dan = await open('dan', 'owner', 'דן')
  const T = await dan.page.evaluate(() => today())
  await dan.page.evaluate(async ([RUN, T]) => {
    const W = (k, x) => write('clients/e2enl-' + k + '-' + RUN, { id: 'e2enl-' + k + '-' + RUN, division: 'finance', log: [], createdAt: stamp(), ...x }, 'set')
    await write('leads/e2enl-lead-' + RUN, { id: 'e2enl-lead-' + RUN, name: 'בדיקה מראה ליד', phone: '0529990001', division: 'finance', source: 'sheet', campaign: 'קמפיין בדיקה', platform: 'פייסבוק', marketer: 'ספק בדיקה', createdAt: stamp() }, 'set')
    await W('a', { name: 'בדיקה מראה הוגש', phone: '0529990001', email: '', notes: 'זוג, דירה ראשונה', status: 'open', stage: 'submitted', approval: 'pending', product: 'new_mortgage', leadId: 'e2enl-lead-' + RUN, baseAmount: 900000, fee: 9000 })
    await W('b', { name: 'בדיקה מראה בביצוע', phone: '0529990002', status: 'open', stage: 'execution', approval: 'approved', proc: { type: 'private', step: 'execution' }, baseAmount: 80000, fee: 8000,
      submissions: [{ bank: 'Fund Test Ltd', status: 'approved', amount: null }] })
    await W('c', { name: 'בדיקה מראה נגבה', phone: '0529990003', status: 'won', stage: 'completed', approval: 'finished', fee: 5000, settledAt: stamp(), submissions: [{ bank: 'קרן בדיקה', status: 'executed', amount: 50000, transferredAt: T }] })
    await W('d', { name: 'בדיקה מראה הפסד', phone: '0529990004', status: 'cancelled', approval: 'cancelled', closeKind: 'loss', fee: 0 })
    await W('e', { name: 'בדיקה מראה נדחה', phone: '0529990005', status: 'open', stage: 'submitted', approval: 'rejected', proc: { type: 'car', step: 'decision' }, submissions: [{ bank: 'קרן בדיקה', status: 'declined' }] })
    await W('f', { name: 'בדיקה מראה יתרה', phone: '0529990006', status: 'open', stage: 'submitted', approval: 'pending', fee: 7000, submissions: [{ bank: 'קרן בדיקה', status: 'submitted' }] })
    await new Promise((r) => setTimeout(r, 1500))
  }, [RUN, T])
  ids.push(...['a', 'b', 'c', 'd', 'e', 'f'].map((k) => 'clients/' + id(k)), 'leads/e2enl-lead-' + RUN)
  const snap0 = JSON.stringify(await Promise.all(ids.map((p) => dan.page.evaluate((p) => { const [c, i] = p.split('/'); return S[c].get(i) }, p))))
  // 1. כבוי = כמו קודם
  await dan.page.evaluate(() => write('settings/main', { newLook: 'off' }, 'update')); await dan.page.waitForTimeout(400)
  await card(dan.page, id('a'))
  ok(!(await dan.page.$('#nlTop')) && !!(await dan.page.$('.chname .pill')), 'מתג כבוי (ברירת מחדל): הכרטיס כמו קודם — בלי בלוק חדש, עם הסטטוס הישן')
  // 2. הגדרות ← רק אצלי
  await dan.page.evaluate(() => go('settings')); await dan.page.waitForSelector('#newLookCard', { timeout: 15000 })
  await dan.page.click('#newLookCard [data-newlook="dan"]'); await dan.page.waitForFunction(() => S.settings.newLook === 'dan', null, { timeout: 15000 }).catch(() => {}); await dan.page.waitForTimeout(300)
  ok(await dan.page.evaluate(() => S.settings.newLook === 'dan'), 'הגדרות ← 🎨 מראה חדש ← "רק אצלי"')
  const st = async (k) => { await card(dan.page, id(k)); return dan.page.evaluate(() => ({ s: (document.querySelector('#nlState') || {}).dataset?.nlstate, t: (document.querySelector('#nlState') || {}).textContent, miss: (document.querySelector('#nlMiss') || {}).textContent || '' })) }
  const A = await st('a')
  ok(A.s === 'submitted' && /לאיזה גוף הוגש/.test(A.miss), 'הוגש בלי גוף → "הוגש" + ⚠ חסרים פרטים: לאיזה גוף הוגש')
  ok(await dan.page.evaluate(() => { const t = document.querySelector('#nlDetails').textContent; return /זוג, דירה ראשונה/.test(t) && /קמפיין בדיקה/.test(t) && /פייסבוק/.test(t) && /ספק בדיקה/.test(t) && /חסר, להשלים/.test(t) && !!document.querySelector('#nlDetails [data-leadopen]') }), 'פרטי הלקוח: אודות · מאיפה הגיע (קמפיין, פלטפורמה, משווק) + לליד · מייל ריק = "חסר, להשלים"')
  ok(await dan.page.evaluate(() => /לא נשלח/.test(document.querySelector('#nlWise').textContent) && !/מסונכרן/.test(document.querySelector('#nlWise').textContent)), 'WISE: רק מה שיש ("לא נשלח"), בלי "מסונכרן"')
  ok(await dan.page.evaluate(() => { const a = document.querySelector('#nlTop'), p = document.querySelector('#cProc') || document.querySelector('.proccard') || document.querySelector('[id^=cProc]'); return !!a && !!p && (a.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING) }), 'ציר התהליך הקיים מוצג מיד אחרי המצב')
  const C = await st('c'), D = await st('d'), E = await st('e')
  ok(C.s === 'settled', 'נסגר + אישור גבייה → "הסתיים — הגבייה בוצעה"')
  ok(D.s === 'loss', 'בוטל + סומן הפסד → "הסתיים בהפסד" (נבדק לפני בוטל)')
  ok(E.s === 'rejected', 'לא אושר והתיק פתוח → "נדחה"')
  // 3. חלון "בביצוע": סכום ריק, תאריך היום
  const B = await st('b')
  ok(B.s === 'exec' && /באיזה גוף בוצע/.test(B.miss), 'בשלב ביצוע בלי הגשה שבוצעה → "בביצוע" + חסר')
  await dan.page.click('#nlTop .nlMenu summary'); await dan.page.click('[data-nlwin="exec"]'); await dan.page.waitForSelector('#dform', { timeout: 5000 })
  const w0 = await dan.page.evaluate(() => ({ amt: document.querySelector('#d_amount').value, date: document.querySelector('#d_date').value, req: (document.querySelector('#nlReq') || {}).textContent || '', sub: document.querySelector('#d_sub').value }))
  ok(w0.amt === '' && w0.date === T && /80,000/.test(w0.req) && w0.sub === '0', 'החלון: סכום ריק · התאריך = היום (לאישור) · הסכום המבוקש לידו להשוואה · הגוף מההגשות של התיק')
  await dan.page.click('#nlLater'); await dan.page.waitForTimeout(900)
  let b1 = await get(dan.page, id('b'))
  ok(b1.submissions.length === 1 && b1.submissions[0].status === 'executed' && b1.submissions[0].transferredAt === T && !b1.submissions[0].amount, '"להשלים אחר כך": נשמר מה שמולא (בוצע + תאריך) בהגשה הקיימת, בלי הגשה חדשה')
  await card(dan.page, id('b'))
  ok(/סכום ביצוע/.test(await dan.page.textContent('#nlMiss')), 'הסימון נשאר: חסר סכום ביצוע')
  await dan.page.click('#nlMiss [data-nlwin]'); await dan.page.waitForSelector('#dform'); await dan.page.fill('#d_amount', '78000'); await dan.page.click('#dsave'); await dan.page.waitForTimeout(900)
  b1 = await get(dan.page, id('b'))
  ok(b1.submissions[0].amount === 78000 && b1.fee === 8000 && b1.status === 'open' && b1.approval === 'approved' && (b1.log || []).some((x) => /בוצע/.test(x.text)), 'סכום נשמר בהגשה · שכ״ט / סטטוס / אישור לא השתנו · ביומן')
  await card(dan.page, id('b'))
  ok(!(await dan.page.$('#nlMiss')), 'הושלם → הסימון ירד')
  // 4. הוגש — גוף חדש
  await card(dan.page, id('a')); await dan.page.click('#nlMiss [data-nlwin]'); await dan.page.waitForSelector('#dform')
  await dan.page.fill('#nlNewBank input', 'Bank Test Ltd'); await dan.page.click('#dsave'); await dan.page.waitForTimeout(900)
  const a1 = await get(dan.page, id('a'))
  ok((a1.submissions || []).length === 1 && a1.submissions[0].bank === 'Bank Test Ltd' && a1.submissions[0].status === 'submitted' && a1.stage === 'submitted' && a1.fee === 9000, 'הוגש: הגוף נוסף להגשות (טקסט מעורב), השלב לא זז אחורה, שכ״ט לא השתנה')
  // 5. ללא הצלחה עם יתרה
  await card(dan.page, id('f')); await dan.page.click('#nlTop .nlMenu summary'); await dan.page.click('[data-nlwin="fail"]'); await dan.page.waitForSelector('#dform')
  await dan.page.click('#dsave'); await dan.page.waitForTimeout(500)
  const err = await dan.page.textContent('#derr'), f0 = await get(dan.page, id('f'))
  ok(/לאשר/.test(err) && f0.status === 'open', 'יש יתרה 7,000 → בלי אישור לא נסגר')
  await dan.page.check('input[name=balOk]'); await dan.page.selectOption('#d_rejectReason', 'הכנסה לא מספיקה'); await dan.page.click('#dsave'); await dan.page.waitForTimeout(900)
  const f1 = await get(dan.page, id('f'))
  ok(f1.status === 'rejected' && f1.approval === 'rejected' && f1.closeKind === 'fail' && f1.rejectReason === 'הכנסה לא מספיקה' && f1.fee === 7000, 'אושר → "הסתיים ללא הצלחה": סטטוס + אישור + סיבה; שכ״ט לא נגע')
  // 6. הצפייה לא כותבת — רק מה שנבחר השתנה
  const snap1 = await Promise.all(['c', 'd', 'e'].map((k) => get(dan.page, id(k))))
  ok(JSON.stringify(snap1) === JSON.stringify(JSON.parse(snap0).slice(2, 5)), 'כרטיסים שרק נצפו (נגבה / הפסד / נדחה) — לא השתנו בכלל')
  // 7. עובדת אחרת לא רואה כשהמתג "רק אצלי"
  had = await open('hadas', 'admin', 'הדס'); await card(had.page, id('e'))
  ok(!(await had.page.$('#nlTop')), '"רק אצלי" — הדס רואה את הכרטיס הישן')
  ok(await had.page.evaluate(() => !document.querySelector('#newLookCard')), 'המתג בהגדרות — רק לדן')
  // 8. 390px
  await card(dan.page, id('a')); await dan.page.setViewportSize({ width: 390, height: 844 }); await dan.page.waitForTimeout(400)
  ok(await dan.page.evaluate(() => document.documentElement.scrollWidth <= 392), '390px — בלי גלילה לרוחב')
  await dan.page.setViewportSize({ width: 1280, height: 900 })
  // 9. כיבוי מחזיר
  await dan.page.evaluate(() => go('settings')); await dan.page.waitForSelector('#newLookCard'); await dan.page.click('#newLookCard [data-newlook="off"]'); await dan.page.waitForTimeout(700)
  await card(dan.page, id('a'))
  ok(!(await dan.page.$('#nlTop')) && (await get(dan.page, id('a'))).submissions.length === 1, 'כבוי → הכרטיס הישן חוזר, ומה שנרשם בינתיים נשאר')
  ok(!dan.errs.length && !had.errs.length, 'בלי שגיאות ' + [...dan.errs, ...had.errs].join(' | '))
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  if (dan) await dan.page.evaluate(async (ids) => { await write('settings/main', { newLook: 'off' }, 'update').catch(() => {}); for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {}) }, ids).catch(() => {})
  await b.close()
}
console.log(process.exitCode ? '\nנכשל' : '\n✓ הכל עבר')
