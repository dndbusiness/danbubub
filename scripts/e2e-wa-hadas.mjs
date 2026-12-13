/**
 * בדיקת קצה-לקצה — דן 13/12: "הדס לא תהיה חשופה לכלל הנתונים — רק דברים טכניים, בלי כספים, בוואטסאפ".
 *   השרת (/api/crm/sync): הדס לא מקבלת את השיחה עם הנייד של דן (סיכום היום עם הכספים) — כן מקבלת שיחה עם לקוח ואת השיחה שלה.
 *   דן מקבל הכל. ניסים (שותף) — כמו דן. נתונים סינתטיים, מסד מקומי.
 *   BASE_URL=http://localhost:3000 node scripts/e2e-wa-hadas.mjs
 */
import postgres from 'postgres'
import { readFileSync, existsSync } from 'node:fs'
import { createHmac } from 'node:crypto'
const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); throw new Error(m) } console.log(`✓ ${m}`) }
const sql = postgres(env.DATABASE_URL), RUN = Date.now().toString(36)
const DAN = '0500000' + RUN.slice(-3).replace(/\D/g, '1').padStart(3, '1'), HADAS = '0530000' + String(Date.now()).slice(-3), CLIENT = '0540000' + String(Date.now() + 7).slice(-3)
const intl = (p) => '972' + p.slice(1)
const cookie = (k, r) => { const p0 = Buffer.from(JSON.stringify({ k, r, d: ['finance', 'realestate'], l: k, e: Date.now() + 36e5 })).toString('base64url'); return 'harel_crm_user=' + encodeURIComponent(p0 + '.' + createHmac('sha256', 'harel-crm-user-v1:' + (env.SECRETS_KEY || env.APP_PASSWORD || '')).update(p0).digest('base64url')) }
const msgs = async (k, r) => { let after = 0, out = []; for (let i = 0; i < 40; i++) { const j = await (await fetch(BASE + '/api/crm/sync?after=' + after, { headers: { cookie: cookie(k, r) } })).json(); out = out.concat(j.changes || []); if (!j.more) break; after = j.seq } return out.filter((c) => c.coll === 'waMsgs' && String(c.id).includes(RUN)) }
let oldSettings = null
try {
  const [st] = await sql`select data from crm_docs where coll = 'settings' and doc_id = 'main'`; oldSettings = st?.data ?? null
  await sql`update crm_docs set data = data || ${sql.json({ ownerPhone: DAN, notifyPhones: { ...((oldSettings && oldSettings.notifyPhones) || {}), hadas: HADAS } })}, seq = nextval('crm_docs_seq') where coll = 'settings' and doc_id = 'main'`
  const put = (id, phone, text, extra = {}) => sql`insert into crm_docs (coll, doc_id, data) values ('waMsgs', ${id}, ${sql.json({ id, dir: 'out', phone: intl(phone), text, at: new Date().toISOString(), ...extra })})`
  await put('eod-dan-' + RUN, DAN, '💰 כספים: יתרה בבנק 120,000 ₪', { by: 'wa-eod' })
  await put('cli-' + RUN, CLIENT, 'שלום, חסר תלוש מאוקטובר')
  await put('eod-hadas-' + RUN, HADAS, '🌙 סגירת יום — הדס')
  const H = (await msgs('hadas', 'admin')).map((c) => c.id), D = (await msgs('dan', 'owner')).map((c) => c.id), N = (await msgs('nissim', 'partner')).map((c) => c.id)
  assert(!H.includes('eod-dan-' + RUN), 'הדס לא מקבלת את השיחה עם הנייד של דן (סיכום יום עם כספים)')
  assert(H.includes('cli-' + RUN) && H.includes('eod-hadas-' + RUN), 'הדס כן מקבלת: שיחה עם לקוח, והשיחה שלה')
  assert(D.length === 3, 'דן מקבל את שלושתן')
  assert(N.includes('eod-dan-' + RUN), 'ניסים (שותף) — כמו דן')
  console.log('\nהדס בוואטסאפ — רק שיחות עבודה, בלי השיחות הפנימיות עם הכספים — הכל עבר')
} catch (e) { console.error(e); process.exitCode = 1 }
finally {
  await sql`update crm_docs set deleted_at = now(), seq = nextval('crm_docs_seq') where coll = 'waMsgs' and doc_id like ${'%' + RUN} and deleted_at is null`
  if (oldSettings) await sql`update crm_docs set data = ${sql.json(oldSettings)}, seq = nextval('crm_docs_seq') where coll = 'settings' and doc_id = 'main'`
  await sql.end()
}
