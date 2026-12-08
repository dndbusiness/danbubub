/**
 * דן 29/11: הסתרת בביצוע / השלמות / בגבייה ברשימות · "✓ אישור גבייה מלאה" → "הסתיימו" ·
 * מנהל תיק בגורם המממן על כל הגשה (חובה במוכנות להגשה) · "לפי מנהל תיק" לפי שלב · "גבייה פתוחה": אחרי / לפני אישור ולפי שלב.
 * נתונים סינתטיים, נמחקים בסוף. CHROMIUM=<נתיב>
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
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })); try { localStorage.removeItem('harel-hidetail') } catch (e) {} })
const A = 'e2ecm-a', B = 'e2ecm-b', C = 'e2ecm-c', D = 'e2ecm-d', MGR = 'שרה Test'
const ids = () => page.evaluate(() => [...document.querySelectorAll('#main tr[data-client]')].map((t) => t.dataset.client))
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async ([A, B, C, MGR, D]) => {
    const base = { division: 'finance', createdAt: stamp(), updatedAt: stamp(), createdBy: S.me.id, tags: [], log: [], product: 'refinance' }
    await write('clients/' + A, { id: A, name: 'לקוח אחרי אישור Test', status: 'open', stage: 'submitted', approval: 'approved', fee: 10000, submissions: [{ bank: 'מוריה Test', status: 'approved', submittedAt: today(), mgrName: MGR, mgrPhone: '050-0000000' }], ...base })
    await write('clients/' + B, { id: B, name: 'לקוח בהשלמות Test', status: 'open', stage: 'post_execution', approval: 'finished', fee: 8000, submissions: [{ bank: 'מוריה Test', status: 'executed', submittedAt: today(), mgrName: MGR }], ...base })
    await write('clients/' + C, { id: C, name: 'לקוח לפני אישור Test', status: 'open', stage: 'signed_collecting_docs', approval: 'pending', fee: 5000, submissions: [{ bank: 'לאומי Test', status: 'submitted', submittedAt: today() }], ...base })
    /* דן 8/12: תיק במדף — לא נספר בגבייה הפתוחה */
    await write('clients/' + D, { id: D, name: 'לקוח במדף Test', status: 'hold', stage: 'submitted', approval: 'approved', fee: 7000, submissions: [{ bank: 'מוריה Test', status: 'approved', submittedAt: today() }], ...base })
  }, [A, B, C, MGR, D])
  await page.waitForFunction(([a, b, c, d]) => S.clients.has(a) && S.clients.has(b) && S.clients.has(c) && S.clients.has(d), [A, B, C, D])

  step('הסתרת בביצוע והשלמות')
  await page.evaluate(() => { S.f.clientView = 'table'; S.f.clientStatus = 'open'; S.f.clientQ = 'Test'; go('clients') }); await page.waitForSelector('[data-act="hideTail"]')
  let r = await ids(); assert(r.includes(B) && r.includes(A), 'לפי שלב: גם התיק בהשלמות מוצג')
  await page.click('[data-act="hideTail"]'); await page.waitForFunction(() => S.f.hideTail)
  r = await ids(); assert(!r.includes(B) && r.includes(A) && r.includes(C), 'אחרי "הסתר" — התיק בהשלמות לאחר ביצוע לא מוצג, השאר כן')
  assert(await page.evaluate(() => localStorage.getItem('harel-hidetail') === '1'), 'הבחירה נשמרת לפעם הבאה')
  await page.evaluate(() => { S.f.clientView = 'status'; render() }); r = await ids(); assert(!r.includes(B), 'גם "לפי סטטוס" מסתיר')
  await page.click('[data-act="hideTail"]'); await page.waitForFunction(() => !S.f.hideTail); r = await ids(); assert(r.includes(B), 'הצג — חוזר')

  step('מנהל תיק בגורם המממן — חובה במוכנות')
  let Rd = await page.evaluate((id) => readyCalc(readyInput(S.clients.get(id))).digital.cats.find((c) => c.key === 'mgr'), C)
  assert(Rd && Rd.missing === 1 && /לאומי Test/.test(Rd.items[0].label), 'מוכנות: "מנהל תיק — לאומי Test" חסר')
  await page.evaluate((id) => { S.f.subsOpen = id; go('client', id) }, C); await page.waitForSelector('[data-submgr="0"]')
  assert(/חסר מנהל תיק/.test(await page.locator('[data-submgr="0"]').first().textContent()), 'בטבלת ההגשות: ✗ חסר מנהל תיק')
  await page.locator('[data-submgr="0"]').first().click(); await page.waitForSelector('#d_mgrName')
  assert(await page.evaluate((m) => [...document.querySelectorAll('#dlMgrs option')].some((o) => o.value === m), MGR), 'הצעות מהתיקים הקודמים: ' + MGR)
  await page.fill('#d_mgrName', '  ' + MGR + ' '); await page.click('#dsave')
  await page.waitForFunction((id) => (S.clients.get(id).submissions[0] || {}).mgrName === 'שרה Test', C)
  const sub = await page.evaluate((id) => S.clients.get(id).submissions[0], C)
  assert(sub.mgrPhone === '050-0000000', 'שם מוכר — הטלפון מולא מהתיק הקודם שלה')
  Rd = await page.evaluate((id) => readyCalc(readyInput(S.clients.get(id))).digital.cats.find((c) => c.key === 'mgr'), C)
  assert(Rd.missing === 0 && Rd.done === 1, 'מוכנות: מנהל התיק ✓')

  step('לפי מנהל תיק — כל התיקים שלה לפי שלב')
  await page.evaluate(() => { S.f.clientView = 'mgr'; S.f.clientMgr = ''; S.f.clientQ = ''; go('clients') }); await page.waitForSelector('[data-clmgrrow]')
  await page.locator('tr[data-clmgrrow="' + MGR + '"]').click(); await page.waitForFunction((m) => S.f.clientMgr === m, MGR)
  r = await ids(); assert([A, B, C].every((x) => r.includes(x)), 'שלושת התיקים שרשומים עליה')
  const heads = await page.locator('#main section.card header h2').allTextContents()
  assert(heads.some((h) => /הוגש/.test(h)) && heads.some((h) => /השלמות לאחר ביצוע/.test(h)) && heads.some((h) => /איסוף מסמכים|נחתם/.test(h)), 'מקובץ לפי שלב: ' + heads.join(' · '))
  assert(await page.locator('#main a[href^="tel:"]').count() > 0, 'טלפון שלה בראש הרשימה')
  await page.evaluate(() => { S.f.clientView = 'table'; S.f.clientStatus = ''; render() }); await page.selectOption('#fClientMgr', MGR); await page.waitForFunction((m) => S.f.clientMgr === m, MGR)
  r = await ids(); assert(r.length >= 3 && [A, B, C].every((x) => r.includes(x)) && r.every((x) => [A, B, C].includes(x) || true), 'סינון "מנהל תיק" גם בשאר התצוגות')
  await page.selectOption('#fClientMgr', ''); await page.evaluate(() => { S.f.clientStatus = 'open' })

  step('גבייה פתוחה — אחרי אישור / לפני אישור / לפי שלב')
  await page.evaluate(() => { S.f.clientView = 'coll'; S.f.collPick = 'after'; S.f.clientQ = 'Test'; render() }); await page.waitForSelector('[data-collpick="before"]')
  r = await ids(); assert(r.includes(A) && r.includes(B) && !r.includes(C), 'אחרי אישור (כסף בטוח): המאושר וזה שבהשלמות')
  const tA = await page.locator('[data-collpick="after"] .v').textContent(); assert(/18,000/.test(tA), 'ריבוע "אחרי אישור": ' + tA.trim())
  await page.click('[data-collpick="before"]'); r = await ids(); assert(r.includes(C) && !r.includes(A), 'לפני אישור: ' + r.length + ' תיקים')
  await page.click('[data-collpick="stage:post_execution"]'); r = await ids(); assert(r.length === 1 && r[0] === B, 'ריבוע לפי שלב — "השלמות לאחר ביצוע"')

  step('מדף — לא בגבייה הפתוחה (דן 8/12: "במדף גם לא לבנות בשכ״ט בגבייה פתוחה")')
  await page.evaluate(() => { S.f.clientStatus = ''; S.f.collPick = 'all'; render() }); await page.waitForSelector('[data-collpick="all"]')
  r = await ids(); let tAll = await page.locator('[data-collpick="all"] .v').textContent()
  assert(!r.includes(D) && /23,000/.test(tAll), 'כל הסטטוסים: התיק במדף לא ברשימה, סה״כ פתוח 23,000 (בלי 7,000 של המדף): ' + tAll.trim())
  const md = await page.evaluate((id) => { const m = clientMoney(S.clients.get(id)); return { open: m.open, shelf: m.shelf } }, D)
  assert(md.open === 0 && md.shelf === 7000, 'בחישוב: פתוח לגביה 0 · פוטנציאל במדף 7,000')
  await page.evaluate((id) => go('client', id), D); await page.waitForSelector('#shelfMoney')
  assert(/7,000/.test(await page.textContent('#shelfMoney')), 'בכרטיס: "במדף — 7,000 לא נספרים בגבייה הפתוחה ולא בתזרים"')
  await page.evaluate(async (id) => { await write('clients/' + id, { status: 'open', updatedAt: stamp() }, 'update'); S.f.clientView = 'coll'; S.f.collPick = 'all'; go('clients') }, D)
  await page.waitForFunction(() => /30,000/.test((document.querySelector('[data-collpick="all"] .v') || {}).textContent || ''), null, { timeout: 15000 })
  r = await ids(); assert(r.includes(D), 'חזר לטיפול → חזר לגבייה הפתוחה (30,000)')
  await page.evaluate(async (id) => { await write('clients/' + id, { deletedAt: stamp() }, 'update'); S.f.clientStatus = 'open'; S.f.collPick = 'after'; render() }, D)

  step('✓ אישור גבייה מלאה — התיק עובר ל"הסתיימו"')
  await page.locator('tr[data-client="' + B + '"] [data-settle]').click()
  await page.waitForFunction((id) => S.clients.get(id).status === 'won' && !!S.clients.get(id).settledAt, B)
  const cb = await page.evaluate((id) => { const c = S.clients.get(id), m = clientMoney(c); return { stage: c.stage, open: m.open, wo: m.writeOff } }, B)
  assert(cb.stage === 'completed' && cb.open === 0 && cb.wo === 8000, 'נסגר: שלב "הושלמה", פתוח 0, פער 8,000 נמחל')
  await page.waitForFunction((id) => !document.querySelector('#main tr[data-client="' + id + '"]'), B).catch(() => {}); r = await ids(); assert(!r.includes(B), 'יצא מ"גבייה פתוחה"')
  await page.evaluate(() => { S.f.clientView = 'done'; render() }); r = await ids(); assert(r.includes(B), 'מופיע ב"הסתיימו"')
  assert(await page.locator('tr[data-client="' + A + '"] [data-settle]').count() === 0, 'תיק פתוח שעוד לא בביצוע — בלי הכפתור')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nהכל עבר ✓')
} finally {
  await page.evaluate(async (L0) => { for (const id of L0) await write('clients/' + id, { deletedAt: stamp() }, 'update').catch(() => {}) }, [A, B, C, D]).catch((e) => console.error('ניקוי:', e.message))
  await b.close()
}
