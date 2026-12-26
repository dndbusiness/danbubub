/**
 * "היום שלי" של דן (דן 26/12): נחתמו היום / מתחילת החודש · נגבה היום / השבוע / החודש · צפי לסגירת חודש · לידים שנכנסו / טופלו היום ולפי נציג → לחיצה = השורות
 * · כפתורים: 🧭 ההחלטות שלי (מסך נפרד + היסטוריה) · 📅 יומן · 🔴 דחופות · ☀️ תקציר בוקר · "עוד ▾" שומר את כל השאר · 390px. נתונים סינתטיים; מנקה אחריו.
 */
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
const BASE = 'http://localhost:3000'
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]))
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) process.exitCode = 1 }
const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 })
await page.waitForTimeout(1500); await page.evaluate(() => { document.getElementById('layer').innerHTML = '' })
const T = 'e2eday' + Date.now().toString(36)
await page.evaluate(async (T) => {
  await write('clients/' + T + 'c', { id: T + 'c', name: 'חתם היום', division: 'finance', status: 'open', stage: 'signed_collecting_docs', signDate: today(), fee: 12000, createdAt: stamp(), updatedAt: stamp() })
  await write('transactions/' + T + 't', { id: T + 't', nature: 'income', division: 'finance', date: today(), net: 5000, gross: 5900, clientId: T + 'c', createdAt: stamp() })
  await write('leads/' + T + 'l', { id: T + 'l', name: 'ליד היום', phone: '0501112223', division: 'finance', stage: 'contacted', createdAt: stamp(), origin: { sup: 'אלכס' }, log: [{ at: stamp(), by: 'rami', text: 'שוחחנו' }] })
  await new Promise((r) => setTimeout(r, 1200)); S.division = 'finance'; go('day')
}, T)
await page.waitForTimeout(800)
const txt = await page.textContent('main')
ok(/נחתמו היום/.test(txt) && /נגבה השבוע/.test(txt) && /צפי לסגירת חודש/.test(txt), 'ריבועי כסף')
ok(/לידים שנכנסו היום/.test(txt) && /לידים שטופלו היום/.test(txt), 'ריבועי לידים')
ok(!/הודעות ללקוחות — ממתינות לאישור/.test(txt.split('עוד ▾')[0]), 'הודעות ללקוחות לא למעלה')
await page.click('[data-ddrill="finance:signToday"]'); await page.waitForTimeout(300)
ok(/חתם היום/.test(await page.textContent('#layer')), 'נחתמו היום → הלקוח')
await page.evaluate(() => { document.getElementById('layer').innerHTML = '' })
await page.click('[data-ddrill="finance:colToday"]'); await page.waitForTimeout(300)
ok(/חתם היום/.test(await page.textContent('#layer')) && /5,900/.test(await page.textContent('#layer')), 'נגבה היום → התקבול')
await page.evaluate(() => { document.getElementById('layer').innerHTML = '' })
const repBtn = await page.locator('[data-ddrill^="rep:"]').allTextContents(); console.log('reps', JSON.stringify(repBtn))
ok(repBtn.length >= 1, 'לפי נציג')
await page.click('[data-danopen="urgent"]'); await page.waitForTimeout(300); ok(/משימות דחופות להיום/.test(await page.textContent('main')), 'משימות דחופות')
await page.click('[data-danopen="morning"]'); await page.waitForTimeout(500); ok(/תקציר בוקר/.test(await page.textContent('main')), 'תקציר בוקר')
await page.click('[data-go="decisions"]'); await page.waitForTimeout(400)
ok(/ההחלטות שלי/.test(await page.textContent('main')), 'מסך ההחלטות')
await page.click('[data-dechist]'); await page.waitForTimeout(300); ok(/לממתינות/.test(await page.textContent('main')), 'היסטוריה')
await page.evaluate(() => go('day')); await page.waitForTimeout(300)
await page.click('details[data-danmore] > summary'); await page.waitForTimeout(200)
await page.evaluate(() => render()); await page.waitForTimeout(200)
ok(await page.evaluate(() => document.querySelector('details[data-danmore]').open), '"עוד" נשאר פתוח אחרי רענון')
await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(300)
ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, '390px')
await page.setViewportSize({ width: 1280, height: 900 }); await page.evaluate(() => { S.f.danMore = false; S.f.danOpen = ''; render(); window.scrollTo(0, 0) }); await page.waitForTimeout(300)
ok(!errs.length, 'בלי שגיאות ' + errs.join('|'))
await page.evaluate(async (T) => { await write('clients/' + T + 'c', { deletedAt: stamp() }, 'update'); await write('transactions/' + T + 't', { deletedAt: stamp() }, 'update'); await write('leads/' + T + 'l', { deletedAt: stamp() }, 'update') }, T)
await b.close()
