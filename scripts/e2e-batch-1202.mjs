/**
 * דן 2/12: (1) 📌 משימה לדן מתנועה / תקבול · (4) ⏰ שעון מעורר במשימה — מסך מלא בשעה, נודניק 10 דק׳, בוצעה ·
 * (2) 🎈 בלונים (גופי מימון ← בלונים): הגיע הזמן / חסר / טופל · 🏠 לקוח נדל״ן שצריך משכנתא → ליד עם תזכורת.
 * נתונים סינתטיים; נמחק בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), TX = 'e2etx-' + RUN, C1 = 'e2ebal-' + RUN, C2 = 'e2ebal2-' + RUN, PH = '0546' + String(Date.now()).slice(-6)
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const made = { tasks: [], leads: [] }
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async ([TX, C1, C2]) => {
    const base = { createdAt: stamp(), updatedAt: stamp(), division: 'finance', status: 'open', stage: 'execution', product: 'refinance', fee: 1000, tags: [], log: [] }
    await write('transactions/' + TX, { id: TX, date: today(), nature: 'income', net: 12345, gross: 14567, vat: 2222, vatMode: 'excl', counterparty: 'תקבול בדיקה ' + TX, division: 'finance', createdAt: stamp() })
    await write('clients/' + C1, { id: C1, name: 'בלון בדיקה ' + C1.slice(-4), ...base, submissions: [{ bank: 'גוף בדיקה', status: 'executed', amount: 600000, transferredAt: addMonths(today(), -10), months: 12, balloon: true }] })
    await write('clients/' + C2, { id: C2, name: 'בלון חסר ' + C2.slice(-4), ...base, submissions: [{ bank: 'גוף אחר', status: 'executed', amount: 300000, balloon: true }] })
  }, [TX, C1, C2])
  await page.waitForFunction(([t, c]) => S.transactions.has(t) && S.clients.has(c), [TX, C2])

  step('1. כספים ← תנועות ← 📌 משימה לדן')
  await page.evaluate((tx) => { S.f.money = 'tx'; S.f.txQ = tx; go('money') }, TX); await page.waitForSelector('[data-txtask="' + TX + '"]')
  await page.click('[data-txtask="' + TX + '"]'); await page.waitForSelector('#layer [name=title]')
  const title = await page.inputValue('#layer [name=title]'), resp = await page.inputValue('#layer [name=resp]')
  assert(/^לבדוק \/ לתקן תקבול: תקבול בדיקה/.test(title) && /12,345/.test(title) && resp === 'dan', 'הטופס ממולא: ' + title + ' · אחראי דן')
  await page.fill('#layer [name=notes]', 'הסכום לא תואם לחשבונית ' + RUN); await page.click('#dsave')
  const tid = await page.waitForFunction((tx) => { const t = live(S.tasks).find((x) => x.txId === tx); return t && t.id }, TX, { timeout: 10000 }).then((h) => h.jsonValue()); made.tasks.push(tid)
  await page.evaluate(() => go('tasks')); await page.waitForSelector('[data-tid="' + tid + '"]')
  assert(await page.locator('[data-tid="' + tid + '"] [data-edittx="' + TX + '"]').count() === 1, 'במשימה: "💰 התנועה ↗" פותח את התנועה')
  await page.click('[data-tid="' + tid + '"] [data-edittx="' + TX + '"]'); await page.waitForSelector('#layer [name=counterparty]')
  assert((await page.inputValue('#layer [name=counterparty]')).includes(TX), 'הלחיצה פותחת את עריכת התנועה'); await page.click('#layer [data-close]')

  step('4. ⏰ שעון מעורר: מסך מלא בשעה · נודניק · בוצעה')
  const hm = await page.evaluate(() => localNow().slice(11, 16))
  await page.evaluate(() => formTask(null)); await page.waitForSelector('#layer [name=alarm]')
  await page.fill('#layer [name=title]', 'להתקשר לרו״ח ' + RUN); await page.fill('#layer [name=time]', hm); await page.check('#layer [name=alarm]'); await page.click('#dsave')
  const aid = await page.waitForFunction((r) => { const t = live(S.tasks).find((x) => x.title === 'להתקשר לרו״ח ' + r); return t && t.alarm && t.id }, RUN, { timeout: 10000 }).then((h) => h.jsonValue()); made.tasks.push(aid)
  await page.evaluate(() => callTick()); await page.waitForSelector('#callpop')
  assert(/הגיעה השעה/.test(await page.locator('#callpop').textContent()) && (await page.locator('#callpop h1').textContent()).includes('להתקשר לרו״ח ' + RUN), 'מסך מלא עם המשימה')
  await page.click('#callpop [data-alarmsnooze]')
  await page.waitForFunction((id) => { const t = S.tasks.get(id); return t && t.time !== null && callMin(callAtOf(t)) - callMin(localNow()) >= 9 }, aid, { timeout: 10000 }); assert(!(await page.locator('#callpop').count()), 'נודניק: השעה זזה ב-10 דקות, המסך נסגר')
  await page.evaluate(async ([id, hm]) => { await write('tasks/' + id, { due: today(), time: hm }, 'update') }, [aid, hm]); await page.waitForFunction(([id, hm]) => S.tasks.get(id).time === hm, [aid, hm])
  await page.evaluate(() => { localStorage.removeItem('harel-callseen'); callTick() }); await page.waitForSelector('#callpop [data-alarmdone]')
  await page.click('#callpop [data-alarmdone]'); await page.waitForFunction((id) => S.tasks.get(id).status === 'done', aid, { timeout: 10000 }); assert(true, '"בוצעה" מהמסך המלא')
  const err = await page.evaluate(() => { formTask(null); const f = document.querySelector('#layer form') || document; return 1 })
  await page.fill('#layer [name=title]', 'בלי שעה'); await page.fill('#layer [name=time]', ''); await page.check('#layer [name=alarm]'); await page.click('#dsave')
  assert(/צריך תאריך ושעה/.test(await page.locator('#derr').textContent()), 'שעון מעורר בלי שעה — לא נשמר'); await page.click('#layer [data-close]')

  step('2. גופי מימון ← 🎈 בלונים')
  await page.evaluate(() => { S.f.lendView = 'balloons'; S.f.balState = ''; go('lenders') }); await page.waitForSelector('[data-balstate]')
  const tbl = await page.locator('main').textContent()
  assert(tbl.includes('בלון בדיקה ' + C1.slice(-4)) && /הגיע הזמן — להציע מחזור/.test(tbl), 'בלון שנגמר בעוד חודשיים — "הגיע הזמן"')
  assert(tbl.includes('בלון חסר ' + C2.slice(-4)) && /חסר תאריך \/ חודשים/.test(tbl), 'בלון בלי תאריך העברה — "חסר"')
  await page.click('[data-refitask="' + C1 + '|0"]'); await page.waitForFunction((c) => S.clients.get(c).refi && S.clients.get(c).refi[0] && S.clients.get(c).refi[0].done, C1, { timeout: 10000 })
  made.tasks.push(...await page.evaluate((c) => live(S.tasks).filter((t) => t.clientId === c).map((t) => t.id), C1))
  await page.waitForFunction((c) => !document.querySelector('[data-refitask="' + c + '|0"]'), C1); assert(true, 'משימה נפתחה — הבלון עבר ל"טופל"')

  step('🏠 נדל״ן ← משכנתא')
  await page.evaluate(() => { S.f.lendView = 'remort'; render() }); await page.waitForSelector('[data-act="reMortNew"]'); await page.click('[data-act="reMortNew"]')
  await page.fill('#layer [name=name]', 'רוכש נדלן ' + RUN); await page.fill('#layer [name=phone]', PH); await page.fill('#layer [name=project]', 'מגדלי הים'); await page.fill('#layer [name=amount]', '1200000'); await page.click('#dsave')
  const lid = await page.waitForFunction((p) => { const l = live(S.leads).find((x) => x.phone === p); return l && l.id }, PH, { timeout: 10000 }).then((h) => h.jsonValue()); made.leads.push(lid)
  const L = await page.evaluate((id) => { const l = S.leads.get(id); return { st: l.stage, fu: l.followUp, ch: l.channel, rm: l.reMortgage, v: l.value } }, lid)
  assert(L.st === 'followup' && L.ch === 'הר-אל נדל״ן' && L.rm.project === 'מגדלי הים' && L.v === 1200000 && /^\d{4}-\d\d-\d\d$/.test(L.fu), 'ליד בפתרונות עם תזכורת: ' + JSON.stringify(L))
  await page.waitForFunction((n) => document.querySelector('main').textContent.includes(n), 'רוכש נדלן ' + RUN); assert(true, 'ברשימת "נדל״ן ← משכנתא"')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nדן 2/12 (משימה מתנועה, שעון מעורר, בלונים, נדל״ן ← משכנתא) — הכל עבר ✓')
} finally {
  await page.evaluate(async ([TX, C1, C2, m]) => {
    for (const p of ['transactions/' + TX, 'clients/' + C1, 'clients/' + C2, ...m.tasks.map((t) => 'tasks/' + t), ...m.leads.map((l) => 'leads/' + l), ...live(S.tasks).filter((t) => m.leads.includes(t.leadId)).map((t) => 'tasks/' + t.id)]) await write(p, { deletedAt: stamp() }, 'update').catch(() => {})
  }, [TX, C1, C2, made]).catch((e) => console.error('ניקוי:', e.message))
  await b.close()
}
