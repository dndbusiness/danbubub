/**
 * כל המסמכים כיחידה אחת (דן 3/12): כרטיס לקוח ← מסמכי לקוח (דרייב מדומה דרך /api/crm/mcp + /api/crm/drive) →
 *   📦 PDF אחד (2 PDF-ים + תמונה, לפי סדר הקטגוריות) — הכפול לא נכנס ומסומן "כפולים" · 🖨 הדפס הכל · 💾 PDF אחד לדרייב ·
 *   🤖 קובץ MD לקלוד (פרטים + טקסט מכל מסמך) · 🔍 מצא כפולים. pdf-lib מ-node_modules (ה-CDN חסום כאן), pdf.js מדומה. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import { PDFDocument, StandardFonts } from 'pdf-lib'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const mkPdf = async (n, label) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (let i = 0; i < n; i++) d.addPage([595, 842]).drawText(label + ' p' + (i + 1), { x: 50, y: 780, size: 18, font: f }); return Buffer.from(await d.save()) }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAFklEQVR4nGP8z8DwnwEJMDEwMDAwAAAhCAEDF0xOygAAAABJRU5ErkJggg==', 'base64')
const RUN = Date.now().toString(36), C = 'e2e-pack-' + RUN, FOLD = 'FOLD_' + RUN, INC = 'INC_' + RUN
const BYTES = { P1: await mkPdf(2, 'payslip'), P2: null, P3: await mkPdf(3, 'tax'), IMG: PNG }; BYTES.P2 = BYTES.P1
const DRIVE = {
  [FOLD]: [{ id: INC, title: 'הכנסות', mimeType: 'application/vnd.google-apps.folder' }, { id: 'IMG', title: 'תעודת זהות.png', mimeType: 'image/png', modifiedTime: '2026-11-01T10:00:00Z' }, { id: 'P3', title: 'שומה 2025.pdf', mimeType: 'application/pdf', modifiedTime: '2026-11-02T10:00:00Z' }],
  [INC]: [{ id: 'P1', title: 'תלוש 10-2026.pdf', mimeType: 'application/pdf', modifiedTime: '2026-11-03T10:00:00Z' }, { id: 'P2', title: 'תלוש 10-2026 (1).pdf', mimeType: 'application/pdf', modifiedTime: '2026-11-04T10:00:00Z' }],
}
const PDFJS_STUB = 'window.pdfjsLib = { GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: async () => ({ getTextContent: async () => ({ items: [{ str: "שכר ברוטו 15,000 ₪ — טקסט מתוך מסמך הבדיקה" }] }) }) }) }) };'

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/**', (r) => r.fulfill({ path: 'node_modules/pdf-lib/dist/pdf-lib.min.js', contentType: 'application/javascript' }))
await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/**', (r) => r.fulfill({ body: PDFJS_STUB, contentType: 'application/javascript' }))
let uploaded = null
await ctx.route('**/api/crm/mcp', async (r) => {
  const { server, tool, input } = JSON.parse(r.request().postData() || '{}'); if (server !== 'Google Drive') return r.continue()
  if (tool === 'search_files') { const m = String(input.query || '').match(/parentId = '([^']+)'/); return r.fulfill({ json: { payload: { files: m ? DRIVE[m[1]] || [] : [] } } }) }
  if (tool === 'download_file_content') { const buf = BYTES[input.fileId]; return buf ? r.fulfill({ json: { payload: { id: input.fileId, content: buf.toString('base64') } } }) : r.fulfill({ status: 404, json: {} }) }
  return r.fulfill({ json: { payload: {} } })
})
await ctx.route('**/api/crm/drive**', async (r) => {
  const u = new URL(r.request().url())
  if (r.request().method() === 'GET') { const buf = BYTES[u.searchParams.get('id')]; return buf ? r.fulfill({ body: buf, contentType: 'application/octet-stream' }) : r.fulfill({ status: 404, json: { message: 'nf' } }) }
  return r.fulfill({ json: { url: BASE + '/__e2e_upload' } })
})
await ctx.route('**/__e2e_upload', async (r) => { uploaded = r.request().postDataBuffer(); return r.fulfill({ json: { id: 'UP_' + RUN, name: 'merged.pdf' } }) })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const st = () => page.locator('#docPackSt').textContent()
const waitSt = (re) => page.waitForFunction((re) => new RegExp(re).test(document.getElementById('docPackSt')?.textContent || ''), re.source, { timeout: 60000 })
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready && S.mcp', null, { timeout: 60000 })
  await page.evaluate(([C, FOLD]) => write('clients/' + C, { id: C, name: 'לקוח איחוד Test', phone: '0521110000', division: 'finance', stage: 'signed_collecting_docs', driveFolder: FOLD, createdAt: stamp(), log: [] }), [C, FOLD])
  await page.waitForFunction((C) => S.clients.has(C), C)
  await page.evaluate((C) => go('client', C), C); await page.waitForSelector('[data-docpack="pdf"]', { timeout: 60000 })
  assert((await page.locator('section.docs').textContent()).includes('כל המסמכים כיחידה אחת'), 'בכרטיס: "כל המסמכים כיחידה אחת" + הכפתורים')

  step('📦 PDF אחד')
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-docpack="pdf"]')])
  const pdf = await PDFDocument.load(readFileSync(await dl.path()))
  await waitSt(/ירד/)
  assert(pdf.getPageCount() === 2 + 3 + 1, 'PDF אחד: 2 + 3 עמודים + תמונה = ' + pdf.getPageCount() + ' עמודים (התלוש הכפול לא נכנס)')
  /* Chromium בלי ממשק מחזיר "download" לשם קובץ בעברית מ-blob; בכרום רגיל השם נשמר — בודקים את השם בשורת הסטטוס */
  assert(/ירד: מסמכים — לקוח איחוד Test — \d{4}-\d{2}-\d{2}\.pdf/.test(await st()) && /3 מסמכים · 6 עמודים/.test(await st()) && /1 כפולים — הועברו ל"כפולים"/.test(await st()), 'שם הקובץ + הסיכום: ' + await st())
  await page.waitForFunction((C) => (S.clients.get(C).docCats || {}).P2 === 'dup', C)
  assert(/כפולים\s*1/.test(await page.locator('.dchips').textContent()), 'התלוש השני בקטגוריה "כפולים" (בדרייב לא זז)')
  assert(/סומנו 1 מסמכים כפולים: תלוש 10-2026 \(1\)\.pdf/.test((await page.evaluate((C) => S.clients.get(C).log[0].text, C))), 'ביומן הלקוח')

  step('💾 PDF אחד לדרייב')
  await page.click('[data-docpack="drive"]'); await waitSt(/נשמר בתיקיית הלקוח/)
  assert(uploaded && (await PDFDocument.load(uploaded)).getPageCount() === 6, 'הועלה לתיקיית הלקוח — 6 עמודים')

  step('🤖 קובץ MD לקלוד')
  const [dm] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-docpack="md"]')])
  const md = readFileSync(await dm.path(), 'utf8')
  assert(/^# מסמכי לקוח — לקוח איחוד Test/.test(md) && md.includes('- טלפון: 0521110000') && /## 1\. תלוש 10-2026\.pdf/.test(md) && md.includes('- סוג: הכנסות') && md.includes('שכר ברוטו 15,000') && md.includes('https://drive.google.com/file/d/P1/view'), 'MD: פרטים, כל מסמך עם סוג, קישור וטקסט')
  assert(md.includes('(תמונה — הטקסט לא חולץ') && !md.includes('תלוש 10-2026 (1).pdf'), 'MD: תמונה מסומנת, הכפול לא בפנים')

  step('🖨 הדפס הכל')
  /* Chromium בלי ממשק קורס בהדפסת PDF מתוך iframe — כאן תופסים את הקריאה להדפסה ובודקים את ה-PDF שנשלח אליה */
  await page.evaluate(() => { window.__printed = null; printPdfBytes = (b) => { window.__printed = b.length } })
  await page.click('[data-docpack="print"]'); await waitSt(/נפתחה הדפסה/)
  assert((await page.evaluate(() => window.__printed)) > 1000, 'נשלח PDF מאוחד להדפסה')

  step('🔍 מצא כפולים — עם הכפול')
  await page.click('[data-docpack="dups"]'); await waitSt(/כפולים|אין מסמכים כפולים/)
  assert(/נמצאו 1 כפולים: תלוש 10-2026 \(1\)\.pdf/.test(await st()), 'בדיקה חוזרת: ' + await st())
  step('מסומן → רק המסומנים')
  await page.evaluate(() => { S.docSel = new Set(['P3']); render() }); await page.waitForTimeout(300)
  assert((await page.locator('section.docs').textContent()).includes('1 מסומנים:'), '"1 מסומנים"')
  const [d2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-docpack="pdf"]')])
  assert((await PDFDocument.load(readFileSync(await d2.path()))).getPageCount() === 3, 'רק השומה — 3 עמודים')
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nכל המסמכים כיחידה אחת — הכל עבר ✓')
} finally {
  await page.evaluate((C) => write('clients/' + C, { deletedAt: stamp() }, 'update'), C).catch(() => {})
  await b.close()
}
