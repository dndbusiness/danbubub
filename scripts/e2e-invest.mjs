/**
 * דן 29/11: הר-אל השקעות כמערכת נפרדת — מקצה לקצה על שתי מערכות אמיתיות:
 *   הראשית (BASE, ברירת מחדל :3000) → הוצאות קבועות של השקעות לפתרונות מ-12/2026 (בלי מה שהורד הסימון) → ייצוא השקעות לקובץ
 *   → מערכת השקעות (INVEST_BASE, ברירת מחדל :3001 — מסד ריק, CRM_EDITION=invest) → הקמת מסד → טעינת הקובץ (גיבוי מלא נדחה) →
 *   רק השקעות, החלוקה החדשה (5 עסקאות, מעל 35K נטו — חצי לחברה) → בראשית: "השקעות עברה" → לא מוצגת → החזרה.
 *
 *   השרת השני: DATABASE_URL=<מסד ריק> CRM_EDITION=invest APP_PASSWORD=invest-local SECRETS_KEY=invest-local-secret npx next start -p 3001
 * נתונים סינתטיים; בראשית נמחקים בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync, writeFileSync, mkdtempSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000', IBASE = process.env.INVEST_BASE ?? 'http://localhost:3001'
const IPW = process.env.INVEST_PASSWORD ?? 'invest-local'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const cookie = (secret, url) => { const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
  return { name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + secret).update(p0).digest('base64url')), url } }
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
await ctx.addCookies([cookie(env.SECRETS_KEY || env.APP_PASSWORD || '', BASE)])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push('ראשית: ' + e.message)); page.on('dialog', (d) => d.accept())
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const C1 = 'e2einv-deal1', C2 = 'e2einv-deal2', CF = 'e2einv-fin', LD = 'e2einv-lead', E1 = 'e2einv-exp1', E2 = 'e2einv-exp2', T1 = 'e2einv-tx1', T2 = 'e2einv-tx2'
let saved = null
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  saved = await page.evaluate(() => JSON.parse(JSON.stringify({ investMoved: S.settings.investMoved ?? null, investUrl: S.settings.investUrl ?? null, partnersRE: S.settings.partnersRE ?? null })))
  await page.evaluate(async (a) => {
    const [C1, C2, CF, LD, E1, E2, T1, T2] = a, base = { createdAt: stamp(), updatedAt: stamp(), createdBy: S.me.id, tags: [], log: [] }
    await write('settings/main', { partnersRE: ['דן', 'אביב'] }, 'update')
    await write('clients/' + C1, { id: C1, name: 'עסקת נדל״ן גדולה Test', division: 'realestate', status: 'won', fee: 40000, re: { closedAt: '2026-10-01' }, ...base })
    await write('clients/' + C2, { id: C2, name: 'עסקת נדל״ן קטנה Test', division: 'realestate', status: 'won', fee: 20000, re: { closedAt: '2026-11-01' }, ...base })
    await write('clients/' + CF, { id: CF, name: 'משכנתא Test', division: 'finance', status: 'open', stage: 'submitted', fee: 9000, ...base })
    await write('leads/' + LD, { id: LD, name: 'ליד נדל״ן Test', division: 'realestate', phone: '0500000001', status: 'new', ...base })
    await write('transactions/' + T1, { id: T1, nature: 'income', division: 'realestate', clientId: C1, date: '2026-10-05', net: 40000, vatMode: 'excl', ...base })
    await write('transactions/' + T2, { id: T2, nature: 'income', division: 'realestate', clientId: C2, date: '2026-11-05', net: 20000, vatMode: 'excl', ...base })
    await write('expenses/' + E1, { id: E1, name: 'תוכנת נדל״ן Test', amount: 300, frequency: 'monthly', day: 5, division: 'realestate', from: '2026-01', active: true, ...base })
    await write('expenses/' + E2, { id: E2, name: 'שילוט ישן Test', amount: 900, frequency: 'monthly', day: 5, division: 'realestate', from: '2026-01', active: true, ...base })
  }, [C1, C2, CF, LD, E1, E2, T1, T2])
  await page.waitForFunction((a) => a.every((id) => S.clients.has(id) || S.expenses.has(id) || S.transactions.has(id) || S.leads.has(id)), [C1, C2, CF, LD, E1, E2, T1, T2])

  step('1. הוצאות קבועות של השקעות → פתרונות מ-12/2026 (בלי מה שלא רלוונטי)')
  await page.evaluate(() => go('settings')); await page.waitForSelector('#investSep')
  await page.locator('[data-invexp="' + E2 + '"]').uncheck(); await page.waitForFunction((id) => (S.f.invExpSkip || {})[id] === true, E2)
  assert(/העבר \d+ לפתרונות/.test(await page.locator('[data-act="invMoveExp"]').textContent()), 'כפתור ההעברה סופר רק את המסומנות')
  await page.click('[data-act="invMoveExp"]'); await page.waitForFunction((id) => S.expenses.has('mv-' + id) && (S.expenses.get(id) || {}).until === '2026-11', E1, { timeout: 15000 }).catch(() => {})
  const mv = await page.evaluate(([e1, e2]) => ({ cp: S.expenses.get('mv-' + e1), orig: S.expenses.get(e1), skip: S.expenses.get(e2), dup: S.expenses.has('mv-' + e2) }), [E1, E2])
  assert(mv.cp.division === 'finance' && mv.cp.from === '2026-12' && mv.cp.approved === true && mv.cp.amount === 300, 'בפתרונות: מ-12/2026, מאושרת (נכנסת לחלוקה עם ניסים)')
  assert(mv.orig.until === '2026-11' && mv.orig.movedTo === 'mv-' + E1 && mv.orig.division === 'realestate', 'בהשקעות: נספרת עד 11/2026')
  assert(!mv.dup && !mv.skip.movedTo, 'מה שהורד הסימון — נשאר בהשקעות')
  const fc = await page.evaluate((e1) => { const P = pnl('realestate'), r = (m) => (P.find((x) => x.month === m) || { tpl: [] }).tpl || []; return { nov: r('2026-11').some((x) => x.id === e1), dec: r('2026-12').some((x) => x.id === e1) } }, E1)
  assert(fc.nov && !fc.dec, 'רווח והפסד של השקעות: בנובמבר כן, בדצמבר לא')
  await page.click('[data-act="invMoveExp"]').catch(() => {}); assert(await page.evaluate(() => live(S.expenses).filter((e) => /^mv-e2einv/.test(e.id)).length) === 1, 'לחיצה שנייה — לא מכפילה')

  step('2–3. כתובת + ייצוא השקעות לקובץ')
  await page.fill('#fInvestUrl', IBASE.replace('http://', 'https://')); await page.locator('#fInvestUrl').dispatchEvent('change'); await page.waitForFunction(() => !!S.settings.investUrl)
  const res = await page.request.get(BASE + '/api/crm/backup?scope=invest'); assert(res.ok(), 'ייצוא: ' + res.status())
  const dump = JSON.parse(gunzipSync(await res.body()).toString('utf8'))
  assert(dump.scope === 'invest' && dump.collections.clients[C1] && !dump.collections.clients[CF] && dump.collections.leads[LD], 'בקובץ: עסקאות ולידים של השקעות, בלי לקוח של פתרונות')
  assert(!('partnersFin' in dump.settings) && !('finSplit' in dump.settings), 'בקובץ: בלי ניסים ובלי חלוקת פתרונות')
  const dir = mkdtempSync(join(tmpdir(), 'inv-')), file = join(dir, 'harel-invest.json.gz'); writeFileSync(file, await res.body())

  step('מערכת השקעות: מסד ריק → הקמה → טעינת הקובץ')
  const ictx = await b.newContext({ viewport: { width: 390, height: 844 } }), ip = await ictx.newPage(); ip.on('pageerror', (e) => errs.push('השקעות: ' + e.message)); ip.on('dialog', (d) => d.accept())
  await ip.goto(IBASE + '/?key=' + encodeURIComponent(IPW)); await ip.goto(IBASE + '/crm') /* שער המשרד: ?key= על נתיב מוגן קובע את העוגייה */
  if (await ip.locator('#go').count()) { await ip.click('#go'); await ip.waitForFunction(() => typeof S !== 'undefined' || /הוקם/.test(document.body.textContent), null, { timeout: 90000 }).catch(() => {}); await ip.waitForTimeout(1500) }
  const full = await ip.request.post(IBASE + '/api/crm/import', { data: Buffer.from(JSON.stringify({ app: 'harel-crm', collections: { clients: { x: { name: 'פתרונות' } } } })) })
  assert(full.status() === 400 && /ייצוא השקעות/.test((await full.json()).message), 'גיבוי מלא של הר-אל — נדחה כאן')
  const imp = await ip.request.post(IBASE + '/api/crm/import', { data: readFileSync(file) }); const ij = await imp.json()
  assert(imp.ok() && ij.written > 0, 'נטען: ' + ij.written + ' מסמכים')
  const imp2 = await (await ip.request.post(IBASE + '/api/crm/import', { data: readFileSync(file) })).json(); assert(imp2.written === 0, 'טעינה שנייה של אותו קובץ = 0 שינויים')
  await ictx.addCookies([cookie(process.env.INVEST_SECRET ?? 'invest-local-secret', IBASE)])
  await ip.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
  await ip.goto(IBASE + '/crm'); await ip.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await ip.waitForFunction(() => document.getElementById('divs').hidden, null, { timeout: 15000 }).catch(() => {})
  const st = await ip.evaluate(() => ({ title: document.title, div: S.division, divs: S.allowedDivs, sw: document.getElementById('divs').hidden, re: S.clients.size }))
  /* דן 30/11: "ללא הקשר להראל" — השם מ-CRM_BRAND (ברירת מחדל: השקעות נדל״ן), ואין "הר-אל" על המסך */
  assert(st.title === (process.env.CRM_BRAND || 'הר-אל השקעות') && !/הר-אל(?! השקעות)/.test(await ip.locator('body').innerText()) && st.div === 'realestate' && st.divs.join() === 'realestate' && st.sw, 'רק השקעות, בלי "הר-אל" במסך: ' + JSON.stringify(st))
  await ip.evaluate(() => { S.f.money = 'settle'; go('money') }); await ip.waitForSelector('#main tr[data-client]')
  const D = await ip.evaluate(() => { const D = invSplitData(); return { rows: D.rows.map((r) => [r.name, r.company, r.shares]), tot: D.tot } })
  assert(D.rows.length === 2 && D.rows[0][1] === 20000 && D.rows[0][2]['דן'] === 10000 && D.rows[1][1] === 0 && D.rows[1][2]['אביב'] === 10000, 'החלוקה: הגדולה (40K) — 20K לחברה, 10K כל אחד; הקטנה (20K) — 10K כל אחד')
  assert(/חלוקת העסקאות/.test(await ip.locator('#main').textContent()) && !/33\/33\/33/.test(await ip.locator('#main section.card').first().textContent()), 'מסך ההתחשבנות — החלוקה החדשה, לא 33/33/33')
  const w = await ip.evaluate(() => document.documentElement.scrollWidth); assert(w <= 390, '390px בלי גלילה לרוחב')
  await ip.screenshot({ path: join(dir, 'invest-390.png'), fullPage: true })
  await ip.locator('#main tr[data-client]').first().click(); await ip.waitForFunction(() => S.view.tab === 'client'); assert(true, 'לחיצה על עסקה — פותחת את הכרטיס')

  step('4. בראשית: "השקעות עברה" → לא מוצגת כאן → החזרה')
  await page.evaluate(() => go('settings')); await page.waitForSelector('[data-act="invMoved"]'); await page.click('[data-act="invMoved"]')
  await page.waitForFunction(() => S.allowedDivs.join() === 'finance' && document.getElementById('divs').hidden, null, { timeout: 15000 })
  const hid = await page.evaluate(([c1, cf]) => ({ re: live(S.clients).some((c) => c.id === c1), fin: live(S.clients).some((c) => c.id === cf), sw: document.getElementById('divs').hidden }), [C1, CF])
  assert(!hid.re && hid.fin && hid.sw, 'השקעות לא מוצגת, פתרונות כן, בלי מתג החברות')
  assert(await page.evaluate((c1) => S.clients.has(c1), C1), 'שום דבר לא נמחק')
  await page.click('[data-act="invUnmove"]'); await page.waitForFunction(() => S.allowedDivs.includes('realestate')); assert(true, 'החזרה — השקעות חוזרת')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nהכל עבר ✓  (צילום 390: ' + join(dir, 'invest-390.png') + ')')
} finally {
  await page.evaluate(async ([ids, saved]) => {
    for (const p of ids) await write(p, { deletedAt: stamp() }, 'update').catch(() => {})
    if (saved) await write('settings/main', saved, 'update').catch(() => {})
  }, [['clients/' + C1, 'clients/' + C2, 'clients/' + CF, 'leads/' + LD, 'expenses/' + E1, 'expenses/' + E2, 'expenses/mv-' + E1, 'transactions/' + T1, 'transactions/' + T2], saved]).catch((e) => console.error('ניקוי:', e.message))
  await b.close()
}
