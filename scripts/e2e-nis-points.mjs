/**
 * 📍 נקודות התחשבנות עם ניסים (דן 17/12: "לתעד נקודת התחשבנות … ואז איפוס · סיכום בין התחשבנות להתחשבנות, גם כמה פעמים בחודש,
 *   אחרי כיסוי כל ההוצאות למעט הלוואות קיימות"): כספים ← התחשבנות עם ניסים →
 *   תקופה: נכנס 10,000 · קבועה 2,000 · הלוואה קיימת 3,000 (לא נוכה) · מקדמה 1,000 → חלקו 4,000 · מגיע 3,000 →
 *   📍 סגור נקודה (שולם 3,000 מזומן) → מקדמה מסומנת + "מאופס" → תקופה הבאה מתחילה אחרי הנקודה, התשלום לא נספר שוב →
 *   נקודה שנייה עם מקדמה שכבר רשומה (קישור) → בטל את הנקודה האחרונה · 390px. נתונים סינתטיים (מרץ–אפריל 2026, לפני הפעילות).
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-nis-points.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), ID = (k) => 'e2enp-' + k + '-' + RUN
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const C = ID('c'), TX = { inc: ID('inc'), fx: ID('fx'), loan: ID('loan'), adv: ID('adv'), inc2: ID('inc2'), adv2: ID('adv2'), adv3: ID('adv3'), adv4: ID('adv4'), fx6: ID('fx6'), orig: ID('orig'), dup: ID('dup'), fxpay: ID('fxpay') }
const EXP = ID('exp'), HOLD = ID('hold')
let saved = null, savedLoss = null, savedFolder = null
const ups = []
await ctx.route('**/api/crm/mcp', async (r) => { const { server, tool, input } = JSON.parse(r.request().postData() || '{}'); if (server !== 'Google Drive' || tool !== 'create_file') return r.continue()
  ups.push({ title: input.title, mime: input.mimeType || input.contentMimeType, parent: input.parentId, bytes: input.base64Content ? Buffer.from(input.base64Content, 'base64').length : 0 }); return r.fulfill({ json: { payload: { id: 'F' + ups.length, viewUrl: 'https://drive.example/F' + ups.length } } }) })
const now = (to) => page.evaluate((to) => { const R = nisPointNow(to); return { from: R.from, inc: R.inc, fx: R.fx, profit: R.profit, share: R.share, advs: R.advs, due: R.due, own: R.own$ } }, to)
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  saved = await page.evaluate(() => S.settings.nisPoints || null); savedLoss = await page.evaluate(() => S.settings.lossSharing || null); savedFolder = await page.evaluate(() => S.settings.nisWeekFolderId || null)
  await page.evaluate(async ([C, TX, RUN]) => {
    await write('settings/main', { nisPoints: [{ id: 'np-base-' + RUN, upTo: '2026-02-28', at: stamp(), closing: 0, snap: {}, paid: [] }] }, 'update')
    await write('clients/' + C, { id: C, name: 'לקוח נקודות ' + RUN, division: 'finance', status: 'open', stage: 'execution', log: [], createdAt: stamp() })
    const t = (id, x) => write('transactions/' + id, { id, division: 'finance', createdAt: stamp(), ...x })
    await t(TX.inc, { nature: 'income', clientId: C, date: '2026-03-05', net: 10000, gross: 11800, confirmed: true })
    await t(TX.fx, { nature: 'expense', deductible: true, category: 'משרד', counterparty: 'שכירות בדיקה', date: '2026-03-06', net: -2000, gross: -2360 })
    await t(TX.loan, { nature: 'expense', deductible: true, category: 'הלוואה קיימת', ownersOnly: true, counterparty: 'הלוואה בדיקה', date: '2026-03-07', net: -3000, gross: -3000 })
    await t(TX.adv, { nature: 'advance', counterparty: 'ניסים', description: 'מקדמה בדיקה', date: '2026-03-08', net: 1000, gross: 1000 })
  }, [C, TX, RUN])
  await page.waitForFunction((id) => S.transactions.has(id), TX.adv)
  const pct = await page.evaluate(() => nisPct('2026-03'))
  const R1 = await now('2026-03-31')
  assert(R1.from === '2026-02-28' && R1.inc === 10000 && R1.fx === 2000 && R1.own === 3000, 'התקופה מאחרי הנקודה הקודמת: נכנס 10,000 · קבועה 2,000 · הלוואה קיימת 3,000 לא נוכתה')
  assert(R1.profit === 8000 && Math.abs(R1.share - 8000 * pct) < 0.01 && R1.advs === 1000 && Math.abs(R1.due - (8000 * pct - 1000)) < 0.01, 'רווח 8,000 · חלקו ' + 8000 * pct + ' · פחות מקדמה 1,000 → מגיע ' + (8000 * pct - 1000))
  await page.evaluate(() => { S.f.npTo = '2026-03-31'; S.f.finTab = 'nissim'; go('finance') })
  await page.waitForFunction(() => typeof nisPointCard === 'function'); await page.evaluate(() => npCloseDrawer())
  await page.waitForSelector('#dform [name="amount"]')
  assert(Number(await page.inputValue('#dform [name="amount"]')) === Math.round((8000 * pct - 1000) * 100) / 100, 'בסגירה: "שולם עכשיו" ממולא במה שמגיע לו')
  await page.selectOption('#dform [name="method"]', 'cash'); await page.click('#dsave')
  await page.waitForFunction((RUN) => (S.settings.nisPoints || []).filter((p) => !p.deletedAt).length === 2, RUN, { timeout: 15000 })
  const p1 = await page.evaluate(() => { const P = nisPoints(), p = P[P.length - 1], t = S.transactions.get(p.paid[0].txId); return { upTo: p.upTo, closing: p.closing, paid: p.paid[0], tx: t && { nature: t.nature, settleId: t.settleId, net: t.net, via: t.paidVia } , id: p.id } })
  assert(p1.upTo === '2026-03-31' && p1.closing === 0 && p1.tx && p1.tx.nature === 'advance' && p1.tx.settleId === p1.id && p1.tx.via === 'cash', 'נקודה עד 31/03: התשלום נרשם כמקדמה מסומנת (מזומן) · נשאר 0 — מאופס')
  /* תקופה שנייה: התשלום של הנקודה לא נספר שוב · מקדמה שכבר רשומה מקושרת כתשלום */
  await page.evaluate(async ([C, TX]) => {
    await write('transactions/' + TX.inc2, { id: TX.inc2, division: 'finance', nature: 'income', clientId: C, date: '2026-04-03', net: 4000, gross: 4720, confirmed: true, createdAt: stamp() })
    await write('transactions/' + TX.adv2, { id: TX.adv2, division: 'finance', nature: 'advance', counterparty: 'ניסים', description: 'אשראי בדיקה', date: '2026-04-20', net: 2000 * nisPct('2026-04') / 0.5, gross: 2000 * nisPct('2026-04') / 0.5, createdAt: stamp() })
  }, [C, TX])
  await page.waitForFunction((id) => S.transactions.has(id), TX.adv2)
  const R2 = await now('2026-04-30'), pct4 = await page.evaluate(() => nisPct('2026-04'))
  assert(R2.from === '2026-03-31' && R2.inc === 4000 && Math.abs(R2.share - 4000 * pct4) < 0.01, 'תקופה שנייה מאחרי הנקודה: רק 4,000 של אפריל — התשלום של הנקודה הקודמת לא נספר כמקדמה')
  await page.evaluate(() => { S.f.npTo = '2026-04-30'; npCloseDrawer() }); await page.waitForSelector(`#dform [name="link_${TX.adv2}"]`)
  await page.fill('#dform [name="amount"]', '0'); await page.check(`#dform [name="link_${TX.adv2}"]`); await page.click('#dsave')
  await page.waitForFunction(() => nisPoints().length === 3, null, { timeout: 15000 })
  const p2 = await page.evaluate((id) => { const P = nisPoints(), p = P[P.length - 1]; return { closing: p.closing, linked: p.paid[0] && p.paid[0].linked, settle: S.transactions.get(id).settleId === p.id } }, TX.adv2)
  assert(p2.linked && p2.settle && Math.abs(p2.closing) < 0.01, 'נקודה שנייה: מקדמה שכבר הייתה רשומה מקושרת כתשלום — לא נוצרה מקדמה כפולה · מאופס')
  await page.evaluate(() => go('finance')); await page.waitForTimeout(300)
  const html = await page.evaluate(() => nisPointCard())
  assert(/נקודות קודמות/.test(html) && /סגור נקודה/.test(html) && /חוץ מהלוואות קיימות/.test(html), 'במסך: התחשבנות מאז הנקודה האחרונה · נקודות קודמות · "חוץ מהלוואות קיימות"')
  /* ביטול הנקודה האחרונה: הקישור מוסר, הנקודה מבוטלת */
  await page.evaluate(() => { const c = document.createElement('div'); c.innerHTML = nisPointCard(); c.id = 'npTest'; document.body.appendChild(c); c.querySelectorAll('details').forEach((d) => { d.open = true }) })
  await page.click('#npTest [data-npundo]')
  await page.waitForFunction(() => nisPoints().length === 2, null, { timeout: 15000 })
  assert(await page.evaluate((id) => !S.transactions.get(id).settleId, TX.adv2), '"בטל את הנקודה האחרונה" → המקדמה המקושרת חוזרת להיות רגילה')
  await page.evaluate(() => { const x = document.getElementById('npTest'); if (x) x.remove() })
  /* דן 17/12: "ישרנו קו… ואז החודש פתחתי איתו שוב מקדמות (רכב, מזומן, מחסן)" — נקודה שנסגרת על 0 · מקדמה שעוברת לתקופה הבאה ·
     מקדמה שנרשמה אחרי הסגירה עם תאריך מוקדם לא נשכחת */
  await page.evaluate(async (TX) => { await write('transactions/' + TX.adv3, { id: TX.adv3, division: 'finance', nature: 'advance', counterparty: 'ניסים', description: 'מחסן בדיקה', date: '2026-05-10', net: 700, gross: 700, createdAt: stamp() }) }, TX)
  await page.waitForFunction((id) => S.transactions.has(id), TX.adv3)
  await page.evaluate(() => { S.f.npTo = '2026-05-31'; npCloseDrawer() }); await page.waitForSelector(`#dform [name="carry_${TX.adv3}"]`)
  await page.fill('#dform [name="amount"]', '0'); await page.check(`#dform [name="carry_${TX.adv3}"]`); await page.check('#dform [name="square"]'); await page.click('#dsave')
  await page.waitForFunction(() => nisPoints().length === 3, null, { timeout: 15000 })
  const p3 = await page.evaluate(() => { const P = nisPoints(), p = P[P.length - 1]; return { closing: p.closing, squared: p.squared, carry: p.carry, advs: p.snap.advs } })
  const a2 = await page.evaluate((id) => Math.abs(n(S.transactions.get(id).gross)), TX.adv2)
  assert(p3.closing === 0 && p3.carry.length === 1 && p3.carry[0] === TX.adv3 && p3.advs === a2, '"ישרנו קו" → הנקודה נסגרת על 0 (ההפרש נשמר) · המחסן לא נוכה בה — עבר לתקופה הבאה')
  await page.waitForTimeout(30)
  await page.evaluate(async (TX) => { await write('transactions/' + TX.adv4, { id: TX.adv4, division: 'finance', nature: 'advance', counterparty: 'ניסים', description: 'רכב בדיקה', date: '2026-05-20', net: 300, gross: 300, createdAt: stamp() }) }, TX)
  await page.waitForFunction((id) => S.transactions.has(id), TX.adv4)
  const R4 = await page.evaluate(() => { const R = nisPointNow('2026-06-30'); return { from: R.from, advs: R.advs, late: [...R.lateIds] } })
  assert(R4.from === '2026-05-31' && R4.advs === 1000 && R4.late.length === 2, 'בתקופה הבאה: המחסן שהועבר (700) + רכב שנרשם אחרי הסגירה עם תאריך מוקדם (300) = 1,000 מקדמות · מסומנים "לתקופה הזו"')
  assert(/לתקופה הזו/.test(await page.evaluate(() => nisPointHtml(nisPointNow('2026-06-30')))), 'במסך: השורות שעברו מסומנות "לתקופה הזו"')
  /* דן 18/12: "שותף מלא בכל שקל שיוצא מלבד הלוואות והתחייבויות אחורה" — הפסד בתקופה לא מתאפס (גם ב"דן מממן"), יורד מהיתרה */
  await page.evaluate(async (TX) => { await write('settings/main', { lossSharing: 'dan_first' }, 'update'); await write('transactions/' + TX.fx6, { id: TX.fx6, division: 'finance', nature: 'expense', deductible: true, category: 'משרד', counterparty: 'שכירות יוני בדיקה', date: '2026-06-05', net: -5000, gross: -5900, createdAt: stamp() }) }, TX)
  await page.waitForFunction((id) => S.transactions.has(id), TX.fx6)
  const R5 = await page.evaluate(() => { const R = nisPointNow('2026-06-30'); return { share: R.share, due: R.due, advs: R.advs, note: R.lossNote, pct: nisPct('2026-06') } })
  assert(Math.abs(R5.share + 5000 * R5.pct) < 0.01 && Math.abs(R5.due - (R5.share - R5.advs)) < 0.01 && R5.note === 'dan_first', 'תקופה בהפסד (קבועה 5,000 בלי הכנסה): חלקו של ניסים ' + R5.share + ' — לא מתאפס, יורד מהיתרה')
  assert(/מתקזז מהרווח הבא/.test(await page.evaluate(() => nisPointHtml(nisPointNow('2026-06-30')))), 'במסך: "הפסד — יורד מהיתרה ומתקזז מהרווח הבא"')
  /* הזנה חוזרת מימי התקלה בסנכרון (13–17/12): ההחלטות שלי → מחק את ההזנה החוזרת, המקורית נשארת */
  await page.evaluate(async ([C, TX]) => {
    await write('transactions/' + TX.orig, { id: TX.orig, division: 'finance', nature: 'income', clientId: C, date: '2026-03-09', net: 777, gross: 916.86, confirmed: true, createdAt: '2026-10-01T09:00:00.000Z' })
    await write('transactions/' + TX.dup, { id: TX.dup, division: 'finance', nature: 'income', clientId: C, date: '2026-03-12', net: 777, gross: 916.86, confirmed: true, createdAt: '2026-12-16T09:00:00.000Z' })
  }, [C, TX])
  await page.waitForFunction((id) => S.transactions.has(id), TX.dup)
  const RE = await page.evaluate((TX) => { const x = reEntryDups().find((x) => x.t.id === TX.dup); return x ? { orig: x.orig.map((o) => o.id), card: /הוזנו פעמיים בימי התקלה/.test(decisionsCard(true)), origDup: reEntryDups().some((y) => y.t.id === TX.orig) } : null }, TX)
  assert(RE && RE.orig[0] === TX.orig && RE.card && !RE.origDup, 'ההחלטות שלי: "הוזנו פעמיים בימי התקלה" — ההזנה מ-16/12 מזוהה מול המקורית (המקורית לא מסומנת)')
  await page.evaluate(() => { const c = document.createElement('div'); c.innerHTML = decisionsCard(true); c.id = 'decTest'; document.body.appendChild(c) })
  await page.click(`#decTest [data-decdeldup="${TX.dup}"]`)
  await page.waitForFunction((id) => !!S.transactions.get(id).deletedAt, TX.dup, { timeout: 15000 })
  assert(await page.evaluate((TX) => !S.transactions.get(TX.orig).deletedAt && !reEntryDups().some((x) => x.t.id === TX.dup), TX), '"מחק את ההזנה החוזרת" → נמחקה (soft) · המקורית נשארה · יצאה מהרשימה')
  await page.evaluate(() => { const x = document.getElementById('decTest'); if (x) x.remove() })
  /* "ישרנו קו" מאפס גם את הלוח החודשי (nissimCard) באותו חודש */
  const SQ = await page.evaluate(() => { const P = nisPoints(), p = P.find((x) => x.squared != null), r = p && nissimCard().find((x) => x.month === String(p.upTo).slice(0, 7)); return p && r ? { sq: p.squared, rsq: r.squared } : null })
  assert(SQ && Math.abs(SQ.sq - SQ.rsq) < 0.01, 'הלוח החודשי: בחודש של "ישרנו קו" ההפרש (' + (SQ && SQ.sq) + ') מאפס את היתרה')
  /* דן 18/12: "הוצאות — שלא נפספס שום דבר": קבועה שהגיע מועדה בלי תשלום רשום → נוכית כהתחייבות; תשלום באותה קטגוריה → יוצאת */
  const m0 = await page.evaluate(() => today().slice(0, 7))
  await page.evaluate(async ([EXP, m0]) => { await write('expenses/' + EXP, { id: EXP, name: 'קבועה בדיקה', category: 'קטגוריית בדיקה ' + EXP, amount: 1180, net: 1000, day: 1, from: m0, active: true, division: 'finance', createdAt: stamp() }) }, [EXP, m0])
  await page.waitForFunction((id) => S.expenses.has(id), EXP)
  const F1 = await page.evaluate(([EXP, m0]) => { const f = fixedDue(m0).find((x) => x.id === 'fx:' + EXP + ':' + m0); const acc = accrualMonth(m0, accrualsOf(), accrualCtx()); return { f, inAcc: acc.items.some((i) => i.id === 'fx:' + EXP + ':' + m0), inSince: nisSince(addDays(m0 + '-01', -1), today(), 0).acc.some((i) => i.id === 'fx:' + EXP + ':' + m0) } }, [EXP, m0])
  assert(F1.f && F1.f.net === 1000 && F1.inAcc && F1.inSince, 'קבועה (1,000 נטו) שהגיע מועדה בלי תשלום — נוכית בלוח ובהתחשבנות "מאז הנקודה"')
  await page.evaluate(async ([TX, EXP, m0]) => { await write('transactions/' + TX.fxpay, { id: TX.fxpay, division: 'finance', nature: 'expense', deductible: true, category: 'קטגוריית בדיקה ' + EXP, counterparty: 'תשלום קבועה בדיקה', date: m0 + '-01', net: -1000, gross: -1180, createdAt: stamp() }) }, [TX, EXP, m0])
  await page.waitForFunction((id) => S.transactions.has(id), TX.fxpay)
  assert(await page.evaluate(([EXP, m0]) => !fixedDue(m0).some((x) => x.id === 'fx:' + EXP + ':' + m0), [EXP, m0]), 'נרשם תשלום באותה קטגוריה → לא נוכה פעמיים')
  /* מדף = רק פוטנציאל (לא "פתוח לגבייה"); ההוצאות שלו כן נוכות */
  await page.evaluate(async (HOLD) => { await write('clients/' + HOLD, { id: HOLD, name: 'לקוח מדף בדיקה', division: 'finance', status: 'hold', fee: 9000, log: [], createdAt: stamp() }); await write('transactions/' + HOLD + '-x', { id: HOLD + '-x', division: 'finance', nature: 'expense', clientId: HOLD, deductible: true, date: '2026-06-10', net: -400, gross: -472, createdAt: stamp() }) }, HOLD)
  await page.waitForFunction((id) => S.transactions.has(id + '-x'), HOLD)
  const LH = await page.evaluate((HOLD) => { const r = ledgerData().rows.find((x) => x.c.id === HOLD); return r && { open: r.open, pot: r.pot, dir: r.dir, inDirect: nisPointNow('2026-06-30').direct.some((t) => t.id === HOLD + '-x') } }, HOLD)
  assert(LH && LH.open === 0 && LH.pot === 9000 && LH.dir === 400 && LH.inDirect, 'לקוח במדף: לא "פתוח" (פוטנציאל 9,000) · ההוצאה שלו (400) נוכית בהתחשבנות')
  /* 💾 החשבון נשמר בדרייב כל שבוע (דרייב מדומה): PDF / דף + JSON לתיקייה "התחשבנות ניסים — שבועי" → רשימה עם "השווה להיום" */
  await page.evaluate(() => nisWeekSave(true))
  await page.waitForFunction(() => { const o = S.runs.get('nis-week-' + weekStart(today())); return o && o.status }, null, { timeout: 60000 })
  const W = await page.evaluate(() => { const o = S.runs.get('nis-week-' + weekStart(today())); return { st: o.status, err: o.error, file: o.file, data: o.data, rows: o.rows, list: nisWeekList(), folder: S.settings.nisWeekFolderId } })
  const folderUp = ups.filter((u) => u.mime === 'application/vnd.google-apps.folder'), json = ups.find((u) => /\.json$/.test(u.title)), doc = ups.find((u) => /\.(pdf|html)$/.test(u.title))
  assert(W.st === 'ok' && folderUp.length === 1 && folderUp[0].title === 'התחשבנות ניסים — שבועי' && W.folder === 'F1', 'שמירה שבועית: תיקייה "התחשבנות ניסים — שבועי" נוצרה פעם אחת' + (W.err ? ' (' + W.err + ')' : ''))
  assert(doc && json && doc.parent === 'F1' && json.parent === 'F1' && json.bytes > 500 && W.rows > 0 && W.file.url && W.data.url, 'בדרייב: ' + doc.title.replace(/^.*\./, '') + ' של גמר החשבון + "מאז הנקודה" · JSON עם ' + W.rows + ' שורות')
  assert(/השווה להיום/.test(W.list) && /הקובץ ↗/.test(W.list) && /הנתונים ↗/.test(W.list), 'ברשימה: הקובץ ↗ · הנתונים ↗ · "השווה להיום"')
  ups.length = 0; await page.evaluate(() => nisWeekSave(true)); await page.waitForTimeout(1500)
  assert(!ups.some((u) => u.mime === 'application/vnd.google-apps.folder'), 'שמירה שנייה — לאותה תיקייה (לא נוצרת חדשה)')
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 2, '390px בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות' + (errs.length ? ': ' + errs[0] : ''))
  console.log('\n✓ הכל עבר')
} finally {
  await page.evaluate(async ([TX, C, saved, savedLoss, savedFolder, EXP, HOLD]) => {
    const extra = nisPoints().flatMap((p) => (p.paid || []).filter((x) => !x.linked).map((x) => x.txId))
    for (const id of [...Object.values(TX), ...extra, HOLD + '-x']) await write('transactions/' + id, { deletedAt: stamp() }, 'update').catch(() => {})
    await write('expenses/' + EXP, { deletedAt: stamp() }, 'update').catch(() => {}); await write('clients/' + HOLD, { deletedAt: stamp() }, 'update').catch(() => {})
    await write('clients/' + C, { deletedAt: stamp() }, 'update').catch(() => {})
    await write('settings/main', { nisPoints: saved, lossSharing: savedLoss, nisWeekFolderId: savedFolder }, 'update').catch(() => {})
    const o = S.runs.get('nis-week-' + weekStart(today())); if (o) await write('runs/' + o.id, { deletedAt: stamp() }, 'update').catch(() => {})
  }, [TX, C, saved, savedLoss, savedFolder, EXP, HOLD]).catch(() => {})
  await b.close()
}
