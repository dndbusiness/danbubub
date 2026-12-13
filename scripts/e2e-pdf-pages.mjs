/**
 * בדיקת קצה-לקצה — עורך ה-PDF, דן 13/12 ("לחתום, לתקן, לסדר, לשלוח חזרה"): סידור עמודים (→ / ←) · ↶ מחזיר את הסדר ·
 *   מספור עמודים · שמירה = הסדר החדש + "1 / 3" בכל עמוד · 📄 עמודים לקובץ נפרד ("2-3") · ✉️ שלח במייל (sendMail מדומה בדף). נתונים סינתטיים.
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium PDFJS_DIR=<pdf.js 3.11.174> node scripts/e2e-pdf-pages.mjs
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
  const d = await PDFDocument.create(), hv = await d.embedFont(StandardFonts.Helvetica)
  for (const t of ['PAGE-A', 'PAGE-B', 'PAGE-C']) { const p = d.addPage([595.28, 841.89]); p.drawText(t, { x: 60, y: 760, size: 20, font: hv }) }
  return Buffer.from(await d.save())
}
const pagesText = (bytes) => { const doc = mupdf.Document.openDocument(bytes, 'application/pdf'); try { return Array.from({ length: doc.countPages() }, (_, i) => doc.loadPage(i).toStructuredText('').asText().replace(/\s+/g, ' ').trim()) } finally { doc.destroy() } }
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
  await page.setInputFiles('input[data-pxup]', { name: 'שלושה עמודים.pdf', mimeType: 'application/pdf', buffer: await form() })
  await page.waitForFunction(() => S.px && S.px.A && S.px.order && S.px.A.pages.length === 3, null, { timeout: 30000 })
  await page.waitForTimeout(500)

  step('עמודים ← העמוד השלישי ראשון (→ פעמיים) · התצוגה מתעדכנת')
  await page.click('#pxEd [data-px="pages"]')
  await page.click('#pxEd [data-pxmv="2|-1"]'); await page.click('#pxEd [data-pxmv="2|-1"]')
  let o = await page.evaluate(() => ({ order: S.px.order.join(','), css: [...document.querySelectorAll('#pxEd .pg')].map((g) => g.style.order).join(','), first: document.querySelector('#pxPagesBar [data-pxpage]').dataset.pxpage }))
  assert(o.order === '2,0,1' && o.css === '1,2,0' && o.first === '2', 'הסדר: 3, 1, 2 — ברשימה ובתצוגה (' + o.order + ')')
  await page.locator('#pxEd .pdfbar b').click(); await page.keyboard.press('Control+z'); await page.waitForTimeout(250)
  assert(await page.evaluate(() => S.px.order.join(',')) === '0,2,1', 'Ctrl+Z מחזיר צעד אחד אחורה (לפני ההזזה השנייה): 1, 3, 2')
  await page.keyboard.press('Control+y'); await page.waitForTimeout(250)
  assert(await page.evaluate(() => S.px.order.join(',')) === '2,0,1', 'Ctrl+Y — שוב 3, 1, 2')
  await page.check('#pxPnum'); await page.waitForTimeout(150)
  assert(await page.evaluate(() => S.px.pnum && /שינויים/.test(document.querySelector('#pxSel').textContent)), 'מספור עמודים דולק')

  step('שמירה: הקובץ בסדר החדש, עם "1 / 3" … "3 / 3"')
  await page.click('#pxEd [data-px="save"]')
  await page.waitForFunction(() => /נשמר ✓/.test(document.querySelector('#pxSel')?.textContent || ''), null, { timeout: 60000 })
  const href = await page.getAttribute('#pxSel a.btn', 'href'), T = pagesText(await (await page.request.get(BASE + href)).body())
  assert(T.length === 3 && T[0].includes('PAGE-C') && T[1].includes('PAGE-A') && T[2].includes('PAGE-B'), 'סדר העמודים בקובץ: ' + T.map((t) => t.match(/PAGE-\w/)[0]).join(', '))
  assert(T[0].includes('1 / 3') && T[1].includes('2 / 3') && T[2].includes('3 / 3'), 'מספור בכל עמוד: ' + T.map((t) => (t.match(/\d \/ \d/) || ['—'])[0]).join(' · '))
  assert(await page.evaluate(() => S.px.order.join(',') === '0,1,2' && !S.px.pnum && document.querySelector('[data-px="hundo"]').disabled), 'העורך ממשיך על הקובץ החדש, מאופס')

  step('✉️ שלח במייל — הקובץ שנשמר מצורף')
  await page.evaluate(() => { window.__mails = []; window.sendMail = async (m) => { window.__mails.push({ to: m.to, subject: m.subject, kind: m.kind, files: m.attachments.map((a) => [a.filename, a.mimeType, a.content.length]) }); return { ok: true } } })
  page.once('dialog', (d) => d.accept('client@example.com'))
  await page.click('#pxSel [data-px="mail"]')
  await page.waitForFunction(() => window.__mails.length === 1, null, { timeout: 15000 })
  const ml = await page.evaluate(() => window.__mails[0])
  assert(ml.to[0] === 'client@example.com' && ml.kind === 'pdfedit' && ml.files[0][1] === 'application/pdf' && ml.files[0][2] > 1000 && /\(ערוך\)/.test(ml.files[0][0]), 'נשלח: ' + ml.files[0][0] + ' (' + Math.round(ml.files[0][2] * 0.75 / 1024) + 'KB)')

  step('📄 עמודים לקובץ נפרד: "2-3" → קובץ עם 2 עמודים, המסמך בעורך לא השתנה')
  await page.click('#pxEd [data-px="pages"]').catch(() => {}); if (!(await page.$('#pxPagesBar'))) await page.click('#pxEd [data-px="pages"]')
  page.once('dialog', (d) => d.accept('2-3'))
  await page.click('#pxEd [data-px="split"]')
  await page.waitForFunction(() => /קובץ נפרד נשמר ✓/.test(document.querySelector('#pxSel')?.textContent || ''), null, { timeout: 60000 })
  const h2 = await page.getAttribute('#pxSel a.btn', 'href'), nm = await page.textContent('#pxSel bdi'), T2 = pagesText(await (await page.request.get(BASE + h2)).body())
  assert(T2.length === 2 && T2[0].includes('PAGE-A') && T2[1].includes('PAGE-B') && /\(עמודים 2-3\)/.test(nm), 'הקובץ הנפרד: ' + nm + ' — ' + T2.map((t) => t.match(/PAGE-\w/)[0]).join(', '))
  assert(await page.evaluate(() => S.px.A.pages.length === 3 && !/עמודים 2-3/.test(S.px.name)), 'המסמך בעורך נשאר עם 3 עמודים')
  await shot('pages')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nעורך PDF — סידור, מספור, פיצול, שליחה במייל — הכל עבר')
} catch (e) { console.error(e); process.exitCode = 1 }
finally { await b.close() }
