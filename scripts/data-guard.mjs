/**
 * 🛡️ "שום מידע לא הולך לאיבוד" (דן 26/12: "לבדוק לפני ואחרי שמספר הלידים, הלקוחות והתקבולים והסכומים זהים").
 *   node scripts/data-guard.mjs snap <קובץ>   — צילום לפני
 *   node scripts/data-guard.mjs cmp  <קובץ>   — אחרי: אותו מספר, אותם סכומים, ואותו תוכן בדיוק (טביעה של כל רשומה) · יציאה 1 אם משהו השתנה
 * רק קריאה. רשומות בדיקה (מזהה שמתחיל ב-e2e) ו-settings לא נספרות. מול מסד אחר: DATABASE_URL=…  · הפלט: ספירות וסכומים בלבד (בלי שמות / טלפונים)
 */
import postgres from 'postgres'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const [cmd, file] = process.argv.slice(2)
if (!['snap', 'cmp'].includes(cmd) || !file) { console.error('שימוש: node scripts/data-guard.mjs snap|cmp <קובץ>'); process.exit(2) }
const env = existsSync('.env.local') ? Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
const sql = postgres(process.env.DATABASE_URL || env.DATABASE_URL, { max: 1, onnotice: () => {} })
const COLLS = ['leads', 'clients', 'transactions', 'intakes', 'expenses', 'tasks', 'tickets', 'approvals', 'campaigns', 'lenders']
async function snap() {
  const rows = await sql`select coll, count(*) filter (where deleted_at is null)::int as live, count(*) filter (where deleted_at is not null)::int as deleted,
      md5(coalesce(string_agg(doc_id || ':' || coalesce(deleted_at::text, '') || ':' || md5(data::text), ',' order by doc_id), '')) as print
    from crm_docs where coll = any(${COLLS}) and doc_id not like 'e2e%' group by coll`
  /* סכום התנועות: gross (כולל מע״מ), ואם אין — amount */
  const [tx] = await sql`select coalesce(sum(case when jsonb_typeof(data->'gross') = 'number' then (data->>'gross')::numeric when jsonb_typeof(data->'amount') = 'number' then (data->>'amount')::numeric else 0 end), 0)::text as amount,
      count(*)::int as n from crm_docs where coll = 'transactions' and deleted_at is null and doc_id not like 'e2e%'`
  const out = { at: new Date().toISOString(), tx: { n: tx.n, amount: tx.amount } }
  for (const c of COLLS) { const r = rows.find((x) => x.coll === c) || { live: 0, deleted: 0, print: '' }; out[c] = { live: r.live, deleted: r.deleted, print: r.print } }
  return out
}
const now = await snap(); await sql.end()
if (cmd === 'snap') { writeFileSync(file, JSON.stringify(now, null, 1)); console.log('📸 נשמר: ' + COLLS.map((c) => c + ' ' + now[c].live).join(' · ') + ' · תקבולים ' + now.tx.n + ' / ' + now.tx.amount) }
else {
  const was = JSON.parse(readFileSync(file, 'utf8')), bad = []
  for (const c of COLLS) { const a = was[c] || {}, b = now[c]; if (a.live !== b.live || a.deleted !== b.deleted) bad.push(c + ': ' + a.live + '→' + b.live + ' (נמחקו ' + a.deleted + '→' + b.deleted + ')'); else if (a.print !== b.print) bad.push(c + ': אותו מספר, אבל תוכן של רשומה קיימת השתנה') }
  if (was.tx.amount !== now.tx.amount || was.tx.n !== now.tx.n) bad.push('סכום התנועות: ' + was.tx.amount + '→' + now.tx.amount)
  if (bad.length) { console.error('✗ השתנה מידע קיים:\n  ' + bad.join('\n  ')); process.exit(1) }
  console.log('✓ זהה לפני ואחרי: ' + COLLS.map((c) => c + ' ' + now[c].live).join(' · ') + ' · תקבולים ' + now.tx.n + ' / ' + now.tx.amount + ' — וכל רשומה קיימת בלי שינוי')
}
