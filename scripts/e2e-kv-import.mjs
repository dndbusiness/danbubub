/**
 * ייבוא מכוורת (דן 30/11): שיווק ← מאגר כוורת ← "בחר קבצים מכוורת" — ייצוא הלידים + יומן ההתקשרויות + דוח דפי הנחיתה (לעיון).
 * קבצים סינתטיים שנוצרים כאן (בלי נתונים אמיתיים) → סיכום לפני הכתיבה → ייבא → לידים של השקעות לפי טלפון, kv-<מספר כרטיס>, סטטוס, מנהל תיק לפי מייל,
 * יומן מכוורת בכרטיס הליד → ריצה שנייה = 0 חדשים. נמחק בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHmac } from 'node:crypto'
import XLSX from 'xlsx'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = String(Date.now()).slice(-6), ph = (k) => '0549' + RUN.slice(0, 2) + String(k).padStart(4, '0')
const dir = mkdtempSync(join(tmpdir(), 'kv-'))
const book = (aoa, name, type = 'xlsx') => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Sheet 1'); const f = join(dir, name); writeFileSync(f, XLSX.write(wb, { type: 'buffer', bookType: type })); return f }
const leadsF = book([['שם כרטיס', 'שעת שליחה', 'טלפונים', 'סטטוס', 'מקור הגעה', 'מנהל תיק', 'תאריך שינוי סטטוס אחרון'],
  ['בדיקה כוורת אחת /// 9' + RUN + '1', '29/11/2026 10:00', ph(1), 'תואמה פגישת זום', 'קמפיין בדיקה', 'דש דש ד kv-e2e-dan@example.com 050', '30/11/2026 09:00'],
  ['בדיקה כוורת שתיים /// 9' + RUN + '2', '28/11/2026 10:00', ph(2), 'אין מענה 3', 'קמפיין בדיקה', 'אא אא א other@example.com', '29/11/2026 09:00'],
  ['בדיקה כוורת שלוש /// 9' + RUN + '3', '27/11/2026 10:00', ph(3), 'לא מעוניין לשמוע', '', '', '28/11/2026 09:00'],
  ['כפול /// 9' + RUN + '4', '', ph(1), 'חדש', '', '', ''], ['בלי טלפון /// 9' + RUN + '5', '', '', 'חדש', '', '', '']], 'leads.xls', 'biff8')
const logF = book([['תאריך', 'כרטיס', 'עובד', 'פולו', 'תוכן', 'מבצע הפגישה', 'סטטוס הרשמה', 'סטטוס'],
  ['30/11/26 15:26', 'בדיקה כוורת אחת /// בדיקה כוורת אחת', 'הדס', '', 'קבענו זום ליום ראשון ' + RUN, '', '', ''], ['30/11/26 15:20', 'שיחה ' + ph(2) + ' /// שיחה ' + ph(2), 'ישי', '', '', '', '', ''],
  ['29/11/26 11:00', 'שיחה ' + ph(2) + ' /// x', 'ישי', '', 'לא ענה', '', '', '']], 'log.xlsx')
const repF = book([['לידים לפי דפי נחיתה -סה"כ התקבלו3///לקוחות0'], ['שם', 'כמות הלידים', 'לקוחות'], ['קמפיין בדיקה', 3, 0]], 'report.xls', 'biff8')

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && process.env.KV_DEBUG) console.log('console:', m.text().slice(0, 300)) })
/* SheetJS מ-cdnjs — בסביבה בלי רשת מגישים את העותק המקומי */
await page.route(/cdnjs\.cloudflare\.com\/ajax\/libs\/xlsx\//, (r) => r.fulfill({ contentType: 'application/javascript', body: readFileSync('node_modules/xlsx/dist/xlsx.full.min.js', 'utf8') }))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
let saved = null
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  saved = await page.evaluate(() => S.settings.ownerEmail || '')
  await page.evaluate(() => write('settings/main', { ownerEmail: 'kv-e2e-dan@example.com' }, 'update')); await page.waitForFunction(() => S.settings.ownerEmail === 'kv-e2e-dan@example.com')

  step('שיווק ← מאגר כוורת ← בחר קבצים (3 קבצים יחד)')
  await page.evaluate(() => { S.division = 'realestate'; S.f.mkt = 'pool'; S.f.mktDiv = 'realestate'; go('marketing') }); await page.waitForSelector('#kvImport')
  await page.setInputFiles('#kvFiles', [leadsF, logF, repF]); await page.waitForSelector('#dsave')
  const sum = await page.locator('#layer').textContent()
  assert(/לידים חדשים\s*3/.test(sum) && /2 טלפון כפול|1 טלפון כפול/.test(sum) && /1 בלי טלפון/.test(sum), 'סיכום: 3 חדשים · כפול ובלי טלפון לא נכנסים')
  assert(/דוח לידים לפי דף נחיתה/.test(sum) && /קמפיין בדיקה/.test(sum), 'הדוח של דפי הנחיתה — לעיון בלבד')
  assert(/דן 1/.test(sum) && /אא 1/.test(sum), 'לפי מנהל תיק: דן (לפי המייל) · "אא" נשמר ככיתוב')
  await page.click('#dsave'); await page.waitForFunction((r) => ['1', '2', '3'].every((k) => S.leads.has('kv-9' + r + k)), RUN, { timeout: 30000 })
  const L1 = await page.evaluate((r) => { const g = (k) => S.leads.get('kv-9' + r + k); return [g(1), g(2), g(3)].map((l) => ({ name: l.name, div: l.division, stage: l.stage, sub: l.sub, resp: l.resp, io: l.importOwner, kv: l.kvStatus, log: (l.kvLog || []).length, kid: l.kaveretId, at: l.createdAt })) }, RUN)
  assert(L1[0].name === 'בדיקה כוורת אחת' && L1[0].div === 'realestate' && L1[0].sub === 're_zoom_set' && L1[0].resp === 'dan' && L1[0].log === 1 && L1[0].kid === '9' + RUN + '1', 'ליד 1: שם בלי מספר הכרטיס, זום נקבע, אחראי דן, יומן לפי השם')
  assert(L1[1].stage === 'noanswer' && !L1[1].resp && L1[1].io === 'אא' && L1[1].log === 1, 'ליד 2: אין מענה · מנהל תיק "אא" כיתוב · יומן לפי הטלפון (רק שורה עם תוכן)')
  assert(L1[2].sub === 're_notint' && L1[2].kv === 'לא מעוניין לשמוע' && L1[0].at === '2026-11-29T08:00:00.000Z', 'ליד 3: לא מעוניין · הסטטוס המקורי נשמר · שעת שליחה בשעון ישראל')

  step('כרטיס הליד: "מכוורת" עם היומן')
  await page.evaluate((r) => go('lead', 'kv-9' + r + '1'), RUN); await page.waitForSelector('text=יומן שיחות מכוורת')
  await page.click('text=יומן שיחות מכוורת'); assert((await page.locator('section:has(h2:text("מכוורת"))').textContent()).includes('קבענו זום ליום ראשון ' + RUN), 'היומן בכרטיס')

  step('ריצה שנייה על אותם קבצים = 0 חדשים')
  await page.evaluate(() => { S.division = 'realestate'; S.f.mkt = 'pool'; go('marketing') }); await page.waitForSelector('#kvImport')
  await page.setInputFiles('#kvFiles', [leadsF, logF]); await page.waitForSelector('#dsave')
  const s2 = await page.locator('#layer').textContent()
  assert(/לידים חדשים\s*0/.test(s2) && /עדכונים\s*0/.test(s2), 'ריצה שנייה: 0 חדשים, 0 עדכונים')
  await page.click('#layer [data-close]')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nייבוא מכוורת — הכל עבר ✓')
} catch (e) { console.error('errs:', errs.join(' | ')); throw e } finally {
  await page.evaluate(async ([r, own]) => { for (const k of ['1', '2', '3']) if (S.leads.has('kv-9' + r + k)) await write('leads/kv-9' + r + k, { deletedAt: stamp() }, 'update')
    if (own !== null) await write('settings/main', { ownerEmail: own }, 'update') }, [RUN, saved]).catch((e) => console.error('ניקוי:', e.message))
  await b.close()
}
