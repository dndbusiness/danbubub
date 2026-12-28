/**
 * 🎨 מראה חדש — חלק ה (דן 28/12: "תעבוד גם על הנראות לפי התיאורים"). מראה בלבד, מאחורי אותו מתג. נתונים סינתטיים בלבד.
 * כבוי = כמו קודם (בלי הפס, בלי הטורים) · "אצל כולם": פס כהה ב"היום שלי" עם הברכה, המספר הגדול והשורות · כרטיס לקוח: כותרת כהה עם המצב ו"שינוי מצב",
 * כסף ופרטים בטור הצד (אותם שדות ואותן פעולות כמו כשהמתג כבוי) · תפריט "שינוי מצב" לא נחתך · הצפייה לא כותבת · 390 / 768 / 1280 / 1440, בהיר וכהה
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const ok = (c, m) => { if (!c) { console.error('✗ ' + m); process.exitCode = 1 } else console.log('✓ ' + m) }
const cookie = (k, r, l) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance'], l, e: Date.now() + 36e5 })).toString('base64url'); return encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const RUN = Date.now().toString(36), CID = 'e2enle-c-' + RUN
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Jerusalem' }); await ctx.addCookies([{ name: 'harel_crm_user', value: cookie('dan', 'owner', 'דן'), url: BASE }])
const P = await ctx.newPage(), errs = []; P.on('pageerror', (e) => errs.push(e.message)); P.on('dialog', (d) => d.accept())
await P.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
await P.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await P.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 90000 })
const sw = async (v) => { await P.evaluate((v) => write('settings/main', { newLook: v }, 'update'), v); await P.waitForFunction((v) => S.settings.newLook === v, v); await P.evaluate(() => render()); await P.waitForTimeout(200) }
const card = async () => { await P.evaluate((c) => go('client', c), CID); await P.waitForSelector('.chead'); await P.waitForTimeout(250) }
/* כל שדה ופעולה בכרטיס — להשוואה כבוי / דלוק: שום יכולת לא נעלמת */
const acts = () => P.evaluate(() => [...new Set([...document.querySelectorAll('main button, main a, main input, main select, main textarea')].map((e) => e.id || [...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => a.name + '=' + a.value).join('|')).filter(Boolean))])
let had
try {
  had = await P.evaluate(() => S.settings.newLook ?? null)
  await P.evaluate(async (cid) => { const T = today()
    await write('clients/' + cid, { id: cid, division: 'finance', name: 'בדיקה Test מראה', phone: '0529990077', status: 'open', stage: 'execution', approval: 'approved', resp: 'dan', fee: 3600, product: '', proc: { type: 'private', step: 'execution', hist: {} }, submissions: [{ bank: 'קרן בדיקה', status: 'approved' }], log: [], createdAt: stamp() }, 'set')
    await write('tasks/' + cid, { id: cid, title: 'משימת בדיקה', due: T, status: 'open', resp: 'dan', priority: 'normal', clientId: cid, division: 'finance', createdAt: stamp() }, 'set') }, CID)
  await P.waitForFunction((c) => S.clients.has(c), CID)
  await sw('off'); await P.evaluate(() => go('day')); await P.waitForTimeout(250)
  ok(!(await P.$('.nlband')), 'מתג כבוי — אין פס כהה ב"היום שלי"')
  await card(); ok(!(await P.$('.nlcg')) && !(await P.$('.nlmoney')) && !!(await P.$('#cMoney')), 'מתג כבוי — כרטיס הלקוח כמו קודם')
  const a0 = await acts()
  await sw('all'); await P.evaluate(() => { window.__w = 0; const o = window.write; window.__o = o; window.write = (...a) => { if (a[0] !== 'private/eodFin') window.__w++; /* צילום סוף היום של מסך הכספים — קיים מקודם */ return o(...a) } })
  const before = await P.evaluate((c) => JSON.stringify(S.clients.get(c)), CID)
  await card(); const a1 = await acts(), lost = a0.filter((x) => !a1.includes(x))
  ok(lost.length === 0, 'כל השדות והפעולות שבכרטיס הישן קיימים גם בחדש (' + a0.length + ')' + (lost.length ? ' — חסרים: ' + lost.join(', ') : ''))
  ok(await P.evaluate(() => !!document.querySelector('.chead #nlTop #nlState') && !!document.querySelector('.nlcs #cMoney') && !!document.querySelector('.nlcs #nlDetails')), 'המצב בכותרת · כסף ופרטים בטור הצד')
  ok(await P.evaluate(() => { const a = document.querySelector('.nlca').getBoundingClientRect(), s = document.querySelector('.nlcs').getBoundingClientRect(); return s.right <= a.left && Math.abs(s.top - a.top) < 4 }), '1440: שני טורים, מתחילים באותו גובה')
  await P.click('#nlTop .nlMenu summary'); await P.waitForTimeout(150)
  ok(await P.evaluate(() => [...document.querySelectorAll('.nlGrid button')].every((e) => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('button') === e })), 'תפריט "שינוי מצב" — כל האפשרויות גלויות ולחיצות')
  for (const [w, dark] of [[390, 0], [768, 0], [1280, 0], [1440, 0], [390, 1], [1440, 1]]) {
    await P.setViewportSize({ width: w, height: 900 }); await P.emulateMedia({ colorScheme: dark ? 'dark' : 'light' })
    for (const v of ['day', 'client', 'leads', 'clients', 'tasks', 'money']) {
      if (v === 'client') await card(); else { await P.evaluate((v) => go(v), v); await P.waitForTimeout(250) }
      const o = await P.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(o <= 1, w + (dark ? ' כהה' : '') + ' ' + v + ' — בלי גלישה לרוחב')
      if (v === 'day') ok(await P.evaluate(() => !!document.querySelector('.nlband .nlhero .nlbig') && !!document.querySelector('.nlband .nlrows') && !!document.querySelector('.nlband [data-act="mailMorning"]')), w + ' — הפס: ברכה, כפתורים, מספר גדול ושורות')
      if (process.env.SHOTS) await P.screenshot({ path: process.env.SHOTS + '/nle-' + v + '-' + w + (dark ? 'd' : '') + '.png' })
    }
  }
  ok((await P.evaluate(() => window.__w)) === 0 && before === await P.evaluate((c) => JSON.stringify(S.clients.get(c)), CID), 'הצפייה לא כותבת והלקוח לא השתנה')
  ok(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs[0] : ''))
} finally {
  await P.evaluate(async ([c, h]) => { if (window.__o) window.write = window.__o; await write('settings/main', { newLook: h ?? 'off' }, 'update'); await write('clients/' + c, { deletedAt: stamp() }, 'update').catch(() => {}); await write('tasks/' + c, { deletedAt: stamp() }, 'update').catch(() => {}) }, [CID, had]).catch((e) => console.error(e.message))
  await b.close()
}
