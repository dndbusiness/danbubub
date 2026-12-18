/**
 * מיילים בכרטיס הלקוח (דן 5/12) — מה שרואים. הג'וב (Gmail → כרטיס, סיכום Claude, קבצים לדרייב) — tests/mail-clients.test.ts.
 * כרטיס עם מיילים (מהלקוח, עדכון מגוף, נשלח) → "מיילים": "איפה הדברים עומדים", 🏦 גוף, סיכום, מה לעשות, קבצים, קישור ל-Gmail · גם בליד · 390px. נמחק בסוף. CHROMIUM=<נתיב>
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), C = 'e2eml-c-' + RUN, Ld = 'e2eml-l-' + RUN
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
const M = (id, o) => ({ id, threadId: 't' + id, at: '2026-12-05T0' + id.slice(-1) + ':00:00Z', dir: 'in', from: 'moshe@example.com', to: 'dan@harel.example', subject: '', snippet: '', via: 'email', party: 'client', account: 'dan@harel.example', url: 'https://mail.google.com/mail/#all/t' + id, ...o })
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || '')); await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async ([C, Ld, mails]) => {
    await write('clients/' + C, { id: C, name: 'משה מייליםבדיקה', phone: '0521112233', email: 'moshe@example.com', division: 'finance', stage: 'submitted', status: 'open', createdAt: stamp(), log: [], mails })
    await write('leads/' + Ld, { id: Ld, name: 'ליד מייליםבדיקה', phone: '0521112244', email: 'lead@example.com', division: 'finance', stage: 'contacted', source: 'manual', createdAt: stamp(), log: [], mails: [mails[2]] })
  }, [C, Ld, [M('m3', { from: 'credit@bank.example', subject: 'אישור עקרוני — משה מייליםבדיקה', via: 'name', party: 'lender', summary: 'הבנק אישר עקרונית 900,000 ₪ ל-25 שנה', update: 'אושר עקרונית בבנק', actions: ['לתאם שמאי', 'לשלוח ללקוח'] }),
    M('m2', { dir: 'out', from: 'dan@harel.example', to: 'moshe@example.com', subject: 'רשימת מסמכים', party: 'us', summary: 'נשלחה רשימת מסמכים' }),
    M('m1', { subject: 'Re: תלושים — Salary slips', summary: 'הלקוח שלח 3 תלושים', update: 'התקבלו תלושים', files: ['תלוש 10.pdf', 'תלוש 11.pdf'] })]])
  await page.waitForFunction(([C, Ld]) => S.clients.has(C) && S.leads.has(Ld), [C, Ld])
  step('כרטיס הלקוח ← מיילים')
  await page.evaluate((C) => go('client', C), C); await page.waitForSelector('#clientMails', { timeout: 20000 })
  assert((await page.locator('#clientMails details.mailrow[open]').count()) === 0, 'כל מייל בשורה אחת — הפירוט בלחיצה (דן 18/12)')
  await page.$$eval('#clientMails details.mailrow', (ds) => ds.forEach((d) => { d.open = true }))
  const t = await page.locator('#clientMails').innerText()
  assert(/איפה הדברים עומדים — לפי המיילים/.test(t) && t.includes('אושר עקרונית בבנק') && t.includes('התקבלו תלושים'), 'למעלה: איפה הדברים עומדים (העדכונים האחרונים)')
  assert(t.includes('🏦 גוף') && t.includes('הבנק אישר עקרונית 900,000') && t.includes('לעשות: לתאם שמאי · לשלוח ללקוח'), 'עדכון מהגוף: סיכום + מה לעשות')
  assert(t.includes('↗ נשלח') && t.includes('תלוש 10.pdf, תלוש 11.pdf') && t.includes('Re: תלושים — Salary slips'), 'נשלח · קבצים מצורפים · נושא עם אנגלית בתוך עברית')
  assert((await page.locator('#clientMails a[href="https://mail.google.com/mail/#all/tm3"]').count()) === 1, 'קישור ל-Gmail')
  step('גם בכרטיס הליד')
  await page.evaluate((Ld) => go('lead', Ld), Ld); await page.waitForFunction(() => /Salary slips/.test((document.querySelector('#clientMails') || {}).innerText || '') && !/אישור עקרוני/.test(document.querySelector('#clientMails').innerText), null, { timeout: 20000 })
  assert(true, 'בכרטיס הליד — המייל שלו')
  await page.setViewportSize({ width: 390, height: 900 }); await page.evaluate((C) => go('client', C), C); await page.waitForSelector('#clientMails'); await page.waitForTimeout(300)
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(ov <= 1, 'ב-390px אין גלילה לרוחב (' + ov + ')')
  if (process.env.SHOT) await page.locator('#clientMails').screenshot({ path: process.env.SHOT })
  assert(!errs.length, 'אין שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nמיילים בכרטיס — הכל עבר ✓')
} finally {
  await page.evaluate(async ([C, Ld]) => { for (const p of ['clients/' + C, 'leads/' + Ld]) await write(p, { deletedAt: stamp() }, 'update').catch(() => {}) }, [C, Ld]).catch((e) => console.error('ניקוי:', e.message))
  await b.close()
}
