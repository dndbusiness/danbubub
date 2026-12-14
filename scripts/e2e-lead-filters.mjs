/**
 * בדיקת קצה-לקצה — דן 14/12: "סינון בלידים של אפטר יו לפני שיחה — סכום מבוקש מעל 100K, והאם יש הלוואות נוספות".
 *   לידים ← סינון ומיון ← "סכום מבוקש" (מעל 100K / 150K / 200K / לא ידוע) + "הלוואות נוספות" (יש / אין / לא ידוע) — מ"הכר את הלקוח".
 *   יחד עם "מקור" = אפטר יו. נתונים סינתטיים. 390px.
 *   BASE_URL=http://localhost:3000 CHROMIUM=/opt/pw-browsers/chromium node scripts/e2e-lead-filters.mjs
 */
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const step = (s) => console.log(`→ ${s}`)
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const RUN = Date.now().toString(36), T = String(Date.now()).slice(-6)
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Jerusalem' })
const p0 = Buffer.from(JSON.stringify({ k: 'dan', r: 'owner', d: ['finance', 'realestate'], l: 'דן', e: Date.now() + 36e5 })).toString('base64url')
await ctx.addCookies([{ name: 'harel_crm_user', value: encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')), url: BASE }])
const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message))
await page.addInitScript(() => { sessionStorage.setItem('harel-unlock', String(Date.now() + 36e5)); sessionStorage.setItem('harel-user', JSON.stringify({ resp: 'dan', label: 'דן' })) })
/* 4 לידים של אפטר יו: 250K + הלוואות · 180K בלי הלוואות · 80K + חוץ בנקאי · בלי פרטים */
const L = [['big', 'גדול הלוואות', { request: { amount: '250000' }, balLoans: '60000' }], ['mid', 'בינוני נקי', { request: { amount: '180,000' }, balLoans: '0', balNonbank: '', balMortgage: '0' }],
  ['small', 'קטן חוץ בנקאי', { request: { amount: '80000' }, oblNonbank: '1200' }], ['none', 'בלי פרטים', null]].map(([k, n, ik], i) => ({ id: 'e2elf-' + k + '-' + RUN, name: n + ' ' + RUN, phone: '05' + (i + 2) + '0' + T + i, ik }))
const shown = () => page.evaluate((ids) => ids.filter((id) => document.querySelector('[data-lead="' + id + '"]')).map((id) => id.split('-')[1]).join(','), L.map((x) => x.id))
const pick = async (sel, v) => { await page.selectOption(sel, v); await page.waitForTimeout(250) }
try {
  await page.goto(BASE + '/crm?key=' + encodeURIComponent(env.APP_PASSWORD || ''))
  await page.waitForFunction('typeof S !== "undefined" && S.ready', null, { timeout: 60000 })
  await page.evaluate(async (L) => { for (const x of L) { await write('leads/' + x.id, { id: x.id, name: x.name, phone: x.phone, source: 'manual', marketer: 'אפטר יו', channel: 'אפטר יו', division: 'finance', stage: 'new', createdAt: stamp(), updatedAt: stamp() }); if (x.ik) await write('intakes/' + x.id, { id: x.id, leadId: x.id, ...x.ik, updatedAt: stamp() }) } }, L)
  await page.waitForFunction((n) => [...S.leads.values()].filter((l) => l.id.startsWith('e2elf-') && l.id.endsWith(n)).length === 4, RUN)
  await page.evaluate((RUN) => { S.division = 'finance'; S.f.leadView = 'list'; S.f.leadSt = 'all'; S.f.leadSort = null; S.f.leadGrade = null; S.f.leadAmt = null; S.f.leadLoans = null; S.f.leadQ = RUN; go('leads') }, RUN)
  await page.waitForSelector('#fLeadAmt', { state: 'attached', timeout: 15000 })
  assert(await shown() === 'big,mid,small,none', 'בלי סינון: 4 הלידים של אפטר יו')

  step('סכום מבוקש מעל 100K')
  await pick('#fLeadAmt', '100'); assert(await shown() === 'big,mid', 'מעל 100K: 250K ו-180K (גם "180,000" עם פסיק)')
  await pick('#fLeadAmt', '200'); assert(await shown() === 'big', 'מעל 200K: רק 250K')
  await pick('#fLeadAmt', 'none'); assert(await shown() === 'none', 'לא ידוע: הליד בלי פרטים')

  step('הלוואות נוספות + שילוב עם הסכום')
  await pick('#fLeadAmt', '')
  await pick('#fLeadLoans', 'yes'); assert(await shown() === 'big,small', 'יש הלוואות: בנק / חוץ בנקאי (גם החזר חודשי בלי יתרה)')
  await pick('#fLeadLoans', 'no'); assert(await shown() === 'mid', 'אין הלוואות: מה שמולא באפס')
  await pick('#fLeadLoans', 'none'); assert(await shown() === 'none', 'לא ידוע: לא מולא כלום על הלוואות')
  await pick('#fLeadLoans', 'yes'); await pick('#fLeadAmt', '100'); assert(await shown() === 'big', 'מעל 100K + יש הלוואות = רק "גדול הלוואות"')
  const lab = await page.evaluate(() => [...document.querySelectorAll('#fLeadAmt option, #fLeadLoans option')].map((o) => o.textContent).join(' | '))
  assert(/מעל 100K \(\d+\)/.test(lab) && /יש הלוואות \(\d+\)/.test(lab), 'בכל אפשרות — כמה לידים: ' + lab.slice(0, 90))
  assert(/2 פעילים/.test(await page.textContent('details.lfilt summary')), 'הכותרת: "2 פעילים"')
  const chan = await page.evaluate(() => [...document.querySelectorAll('#fLeadChan option')].map((o) => o.value))
  assert(chan.includes('אפטר יו'), 'במקור — "אפטר יו" (אפשר לשלב: מקור + סכום + הלוואות)')
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= 392), '390px — בלי גלילה לרוחב')
  assert(!errs.length, 'בלי שגיאות בדף' + (errs.length ? ': ' + errs.join(' | ') : ''))
  console.log('\nסינון לידים לפי סכום מבוקש והלוואות נוספות — הכל עבר')
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  await page.evaluate(async (L) => { for (const x of L) { await write('leads/' + x.id, { deletedAt: stamp() }, 'update').catch(() => {}) } }, L).catch(() => {})
  await b.close()
}
