/**
 * סקירת מסמכים ודוח אשראי אוטומטיים — מה שרואים בכרטיס (דן 5/12). הג'וב עצמו (דרייב + Claude) — tests/doc-review.test.ts.
 * תוצאה של הג'וב בתיק (סינתטית) → בכרטיס: "נסקר אוטומטית", ממתינים, קישור למסמך המסכם · דוח אשראי שנמצא בתיקייה נמשך לבד לסריקה (מהדרייב, פעם אחת)
 * · "סקור עכשיו" פונה לשרת. דרייב מדומה דרך /api/crm/mcp. נמחק בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), C = 'e2eda-' + RUN, FOLD = 'FOLD_e2eda_' + RUN + '_abcdefghijkl'
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')
const DRIVE = { [FOLD]: [{ id: 'P1', title: 'תלוש 11-2026.pdf', mimeType: 'application/pdf', modifiedTime: '2026-11-03T10:00:00Z' }, { id: 'CR1', title: 'דוח נתוני אשראי.pdf', mimeType: 'application/pdf', modifiedTime: '2026-11-04T10:00:00Z' }] }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
await ctx.route('**/api/crm/mcp', async (r) => {
  const { server, tool, input } = JSON.parse(r.request().postData() || '{}'); if (server !== 'Google Drive') return r.continue()
  if (tool === 'search_files') { const m = String(input.query || '').match(/parentId = '([^']+)'/); return r.fulfill({ json: { payload: { files: m ? DRIVE[m[1]] || [] : [] } } }) }
  if (tool === 'download_file_content') return r.fulfill({ json: { payload: { id: input.fileId, content: PDF.toString('base64'), mimeType: 'application/pdf' } } })
  return r.fulfill({ json: { payload: {} } })
})
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready && S.mcp', null, { timeout: 60000 })
  /* הסריקה עצמה (Claude) — לא בבדיקה הזו: תופסים את הקריאה לסריקת דוח האשראי */
  await page.evaluate(() => { window.__rep = []; window.repUpload = async (cid, f, who) => { window.__rep.push({ cid, name: f.name, id: f.driveId, size: f.size, type: f.type, who }) } })
  await page.evaluate(async ([C, FOLD]) => {
    await write('clients/' + C, { id: C, name: 'לקוח סקירה אוטומטית Test', phone: '0521110099', division: 'finance', stage: 'signed_collecting_docs', status: 'open', driveFolder: FOLD, createdAt: stamp(), log: [] })
    await write('intakes/' + C, { id: C, clientId: C, createdAt: stamp(),
      docReview: { auto: true, at: stamp(), by: 'auto', items: [{ id: 'P1', title: 'תלוש 11-2026.pdf', cat: 'income', auto: true, rev: '2026-11-03T10:00:00Z', type: 'תלוש שכר', owner: 'לקוח', period: '11/2026', facts: ['נטו 12,400 ₪'], amounts: [], issues: [], summary: 'תלוש תקין' }],
        analysis: 'ניתוח: חסר דוח אשראי', analysisAt: stamp(), summaryDoc: { id: 'SUM1', url: 'https://docs.google.com/document/d/SUM1/edit', at: stamp() } },
      docReviewScan: { at: stamp(), files: 2, pending: 1 }, repAuto: { fileId: 'CR1', title: 'דוח נתוני אשראי.pdf', mimeType: 'application/pdf', at: stamp() } })
  }, [C, FOLD])
  await page.waitForFunction((C) => S.clients.has(C) && S.intakes.has(C), C)

  step('נכנסים לכרטיס → דוח האשראי שנמצא בתיקייה נמשך לבד לסריקה')
  await page.evaluate((C) => go('client', C), C)
  await page.waitForFunction(() => window.__rep.length === 1, null, { timeout: 20000 })
  const rep = await page.evaluate(() => window.__rep[0])
  assert(rep.cid === C && rep.id === 'CR1' && rep.name === 'דוח נתוני אשראי.pdf' && rep.size === PDF.length && rep.who === 0, 'נשלח לסריקת דוח האשראי: הקובץ מהדרייב, בשם שלו, ללווה הראשון')
  await page.evaluate((C) => { render(); go('client', C) }, C); await page.waitForTimeout(800)
  assert((await page.evaluate(() => window.__rep.length)) === 1, 'פעם אחת — רענון לא מושך שוב')

  step('מסמכי לקוח ← סקירת מסמכים: מה נסקר אוטומטית, מה ממתין, המסמך המסכם')
  await page.waitForSelector('[data-act="docReviewNow"]', { state: 'attached', timeout: 60000 })
  await page.locator('summary', { hasText: 'סקירת מסמכים וניתוח תיק' }).first().click()
  assert(/🤖 אוטומטי/.test(await page.locator('summary', { hasText: 'סקירת מסמכים וניתוח תיק' }).first().innerText()), 'בכותרת הסקירה: 🤖 אוטומטי')
  const line = await page.locator('[data-act="docReviewNow"]').locator('xpath=..').innerText()
  assert(/נסקר אוטומטית/.test(line) && /1 ממתינים לקריאה/.test(line) && /המסמך המסכם בתיקייה/.test(line) && /דוח אשראי נמצא בתיקייה/.test(line), 'השורה: ' + line.replace(/\s+/g, ' ').slice(0, 200))
  assert((await page.locator('a[href="https://docs.google.com/document/d/SUM1/edit"]').count()) === 1, 'קישור למסמך המסכם')
  step('"סקור עכשיו" → השרת עונה (כאן בלי גוגל / Claude — עם הסיבה)')
  const [resp] = await Promise.all([page.waitForResponse((r) => r.url().includes('/api/crm/doc-review')), page.click('[data-act="docReviewNow"]')])
  const j = await resp.json(); assert(resp.status() === 200 && 'read' in j, 'השרת ענה: ' + JSON.stringify(j).slice(0, 120))
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nסקירת מסמכים ודוח אשראי אוטומטיים — הכל עבר ✓')
} finally {
  await page.evaluate(async (C) => { for (const p of ['clients/' + C, 'intakes/' + C]) await write(p, { deletedAt: stamp() }, 'update').catch(() => {}) }, C).catch((e) => console.error('ניקוי:', e.message))
  await b.close()
}
