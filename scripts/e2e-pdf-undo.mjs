/**
 * בדיקת קצה-לקצה — עורך ה-PDF, דן 13/12 ("שיחקה תוכנות שאני משתמש בהן"): ↶ ביטול / ↷ ביצוע שוב (כפתורים + Ctrl+Z / Ctrl+Y) ·
 *   ⬛ השחרה (מספר חשבון — נמחק מהקובץ, מלבן שחור במקומו) · גופן וצבע חופשי לטקסט חדש. נתונים סינתטיים.
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-pdf-undo.mjs
 * (המבנה והטופס — כמו e2e-pdfedit.mjs):
 *   טופס בעברית ואנגלית → טפסים ← ✏️ עורך PDF (מהמחשב) → לחיצה על שם קיים = עריכה במקום → תיבת טקסט חדשה →
 *   ✨ שדות ריקים → לחיצה על ריבוע הסימון = ✓ → מחיקת אזור → שמירה כקובץ חדש →
 *   בקובץ שנשמר: השם החדש, בלי הישן (נמחק מהקובץ, לא רק כוסה), הטקסט שנוסף, והטקסט באזור שנמחק — לא קיים.
 *   צילומים ב-390 / 768 / 1280 (הנחיה 24). נתונים סינתטיים בלבד.
 *
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-pdfedit.mjs
 *   PDFJS_DIR=<תיקייה עם pdf.min.js ו-pdf.worker.min.js 3.11.174> — כשאין גישה ל-cdnjs · E2E_OUT=<תיקייה לצילומים>
 */
import { chromium } from 'playwright'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import * as mupdf from 'mupdf'
import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const OUT = process.env.E2E_OUT ?? null
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }

// pdf-lib (fontkit) הופך בעצמו מחרוזת עברית — כותבים את הטקסט הלוגי (בלי ספרות בתוך עברית), והוא יוצא בסדר הנכון
async function form() {
  const d = await PDFDocument.create(); d.registerFontkit(fontkit)
  const he = await d.embedFont(readFileSync(path.join('assets', 'fonts', 'liberation', 'LiberationSans-Regular.ttf')), { subset: true })
  const hv = await d.embedFont(StandardFonts.Helvetica)
  const p = d.addPage([595.28, 841.89])
  const right = (t, x, y, size = 12) => p.drawText(t, { x: x - he.widthOfTextAtSize(t, size), y, size, font: he })
  right('בקשה לבדיקת זכאות', 545, 790, 16)
  right('שם הלווה: ישראל ישראלי', 545, 740)
  p.drawText('Account No. 12345 — Bank Hapoalim', { x: 50, y: 700, size: 11, font: hv, color: rgb(0.1, 0.2, 0.6) })
  right('תאריך:', 545, 660, 11); p.drawLine({ start: { x: 360, y: 658 }, end: { x: 500, y: 658 }, thickness: 0.7 })
  p.drawRectangle({ x: 535, y: 620, width: 10, height: 10, borderWidth: 0.8, borderColor: rgb(0, 0, 0) }); right('אני מאשר את התנאים', 528, 621, 11)
  right('הערה פנימית שצריך למחוק', 545, 560, 11)
  return Buffer.from(await d.save())
}
const textOf = (bytes) => { const doc = mupdf.Document.openDocument(bytes, 'application/pdf'); try { return doc.loadPage(0).toStructuredText('').asText() } finally { doc.destroy() } }
// mupdf מחזיר שורת עברית בסדר לוגי או חזותי לפי הקובץ — בודקים את שתיהן
const has = (t, s) => t.replace(/\s+/g, ' ').includes(s) || t.replace(/\s+/g, ' ').includes([...s].reverse().join(''))

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
if (process.env.PDFJS_DIR) await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/**', (r) => r.fulfill({ body: readFileSync(path.join(process.env.PDFJS_DIR, r.request().url().includes('worker') ? 'pdf.worker.min.js' : 'pdf.min.js'), 'utf8'), contentType: 'text/javascript' }))
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage()
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const errs = []; page.on('pageerror', (e) => errs.push(e.message))
const shot = async (name) => { if (!OUT) return; mkdirSync(OUT, { recursive: true }); for (const w of [390, 768, 1280]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, `pdfedit-${name}-${w}.png`) }) } await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(250) }
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || ''))
  await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(() => go('forms')); await page.waitForSelector('input[data-pxup]', { state: 'attached' })
  await page.setInputFiles('input[data-pxup]', { name: 'טופס לבדיקה.pdf', mimeType: 'application/pdf', buffer: await form() })
  await page.waitForFunction(() => S.px && S.px.A && document.querySelectorAll('#pxEd .pxs').length > 3, null, { timeout: 30000 })
  await page.waitForTimeout(600)
  let box = await page.locator('#pxEd .pg').first().boundingBox(); const P = await page.evaluate(() => S.px.A.pages[0])
  const at = (x, y) => [box.x + x / P.w * box.width, box.y + y / P.h * box.height]
  const rebox = async () => { box = await page.locator('#pxEd .pg').first().boundingBox() } /* סרגל הבחירה משנה גובה — העמוד זז */
  const st = () => page.evaluate(() => ({ adds: S.px.adds.map((a) => a.kind + ':' + (a.text || '')), undo: !document.querySelector('[data-px="hundo"]').disabled, redo: !document.querySelector('[data-px="hredo"]').disabled }))
  assert((await st()).undo === false, 'בפתיחה: אין מה לבטל (הכפתור כבוי)')

  step('טקסט חדש → ↶ ביטול → נעלם → ↷ ביצוע שוב → חוזר')
  await page.click('#pxEd [data-pxt="text"]')
  await page.mouse.click(...at(300, 400)); await page.keyboard.type('אושר לבדיקה'); await page.waitForTimeout(900)
  await page.keyboard.press('Escape'); await page.waitForTimeout(200)
  assert((await st()).adds.includes('text:אושר לבדיקה') && (await st()).undo, 'נוספה תיבת טקסט, ↶ דולק')
  await page.click('#pxEd [data-px="hundo"]'); await page.waitForTimeout(200)
  let s1 = await st(); assert(!s1.adds.some((x) => x.includes('אושר')) && s1.redo, 'אחרי ↶: התיבה נעלמה, ↷ דולק')
  await page.click('#pxEd [data-px="hredo"]'); await page.waitForTimeout(200)
  s1 = await st(); assert(s1.adds.includes('text:אושר לבדיקה') && !s1.redo, 'אחרי ↷: התיבה חזרה')

  step('Ctrl+Z / Ctrl+Y במקלדת (מחוץ לתיבת הקלדה) · מחיקת תיבה ← Ctrl+Z מחזיר אותה')
  await page.click('#pxEd [data-pxt="check"]'); await rebox(); await page.mouse.click(...at(100, 330)); await page.waitForTimeout(200)
  await page.keyboard.press('Escape'); await page.locator('#pxEd .pdfbar b').click(); await page.waitForTimeout(100)
  assert((await st()).adds.some((x) => x.startsWith('check')), '✓ נוסף: ' + JSON.stringify(await st()))
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200)
  assert(!(await st()).adds.some((x) => x.startsWith('check')), 'Ctrl+Z — ה-✓ בוטל')
  await page.keyboard.press('Control+y'); await page.waitForTimeout(200)
  assert((await st()).adds.some((x) => x.startsWith('check')), 'Ctrl+Y — ה-✓ חזר')
  await page.click('#pxEd .pxa.k-check'); await page.click('#pxEd [data-px="del"]'); await page.waitForTimeout(200)
  assert(!(await st()).adds.some((x) => x.startsWith('check')), 'נמחק בכפתור "מחק"')
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200)
  assert((await st()).adds.some((x) => x.startsWith('check')), 'Ctrl+Z אחרי מחיקה — חזר')

  step('גופן וצבע חופשי לטקסט החדש')
  await page.click('#pxEd .pxa.k-text .pxt'); await page.waitForTimeout(200)
  await page.waitForSelector('#pxFam', { timeout: 5000 })
  await page.selectOption('#pxFam', 'serif'); await page.waitForTimeout(150)
  await page.$eval('#pxColorPick', (el) => { el.value = '#0a7a3d'; el.dispatchEvent(new Event('change', { bubbles: true })) }); await page.waitForTimeout(150)
  const tx = await page.evaluate(() => { const a = S.px.adds.find((x) => x.kind === 'text'); return { family: a.family, color: a.color, ff: getComputedStyle(document.querySelector('#pxEd .pxa.k-text')).fontFamily } })
  assert(tx.family === 'serif' && tx.color === '#0a7a3d' && /HE-serif/.test(tx.ff), 'גופן "רשמי" וצבע ירוק — גם בתצוגה: ' + tx.ff)

  step('⬛ השחרה על מספר החשבון')
  const acc = P.spans.find((x) => x.text.startsWith('Account No. 12345'))
  await page.click('#pxEd [data-pxt="redact"]'); await rebox()
  await page.mouse.move(...at(acc.rect[0] - 2, acc.rect[1] - 2)); await page.mouse.down(); await page.mouse.move(...at(acc.rect[2] + 2, acc.rect[3] + 2), { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(200)
  assert((await st()).adds.some((x) => x.startsWith('redact')) && await page.locator('#pxEd .pxa.k-redact').count() === 1, 'מלבן השחרה במסמך')
  await shot('redact')

  step('שמירה: מספר החשבון נמחק מהקובץ, מלבן שחור במקומו, הטקסט החדש בגופן ובצבע שנבחרו')
  await page.click('#pxEd [data-px="save"]')
  await page.waitForFunction(() => /נשמר ✓/.test(document.querySelector('#pxSel')?.textContent || ''), null, { timeout: 60000 })
  const href = await page.getAttribute('#pxSel a.btn', 'href'), bytes = await (await page.request.get(BASE + href)).body(), t = textOf(bytes)
  assert(!t.includes('12345') && !t.includes('Hapoalim'), 'מספר החשבון לא בקובץ (גם לא בהעתקה / חיפוש)')
  assert(has(t, 'אושר לבדיקה'), 'הטקסט שנוסף בקובץ')
  const doc = mupdf.Document.openDocument(bytes, 'application/pdf'), pix = doc.loadPage(0).toPixmap(mupdf.Matrix.scale(2, 2), mupdf.ColorSpace.DeviceRGB, false)
  const cx = Math.round((acc.rect[0] + acc.rect[2]) / 2 * 2), cy = Math.round((acc.rect[1] + acc.rect[3]) / 2 * 2), smp = pix.getPixels(), o = (cy * pix.getWidth() + cx) * pix.getNumberOfComponents()
  assert(smp[o] < 30 && smp[o + 1] < 30 && smp[o + 2] < 30, 'במקום — מלבן שחור (' + [smp[o], smp[o + 1], smp[o + 2]].join(',') + ')'); doc.destroy()
  const A = await (await page.request.post(BASE + '/api/crm/pdf/analyze', { data: { src: { file: href.split('/').pop() } } })).json()
  const nt = A.pages[0].spans.find((x) => x.text === 'אושר לבדיקה')
  assert(nt && nt.color === '#0a7a3d' && nt.family === 'serif', 'בקובץ: "אושר לבדיקה" בירוק ובגופן רשמי (' + (nt && nt.color) + ' ' + (nt && nt.family) + ')')
  assert(await page.evaluate(() => document.querySelector('[data-px="hundo"]').disabled), 'אחרי השמירה: ההיסטוריה מתחילה מחדש על הקובץ החדש')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nעורך PDF — ביטול / ביצוע שוב, השחרה, גופן וצבע — הכל עבר')
} catch (e) { console.error(e); process.exitCode = 1 }
finally { await b.close() }
