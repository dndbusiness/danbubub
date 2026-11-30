import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { sql } from '@/lib/db'

export const dynamic = 'force-dynamic'

/** הר-אל השקעות כמערכת נפרדת: פריסה שנייה מאותו קוד עם CRM_EDITION=invest ומסד משלה (docs/INVEST.md) */
const INVEST = process.env.CRM_EDITION === 'invest'
/** דן 30/11: "ללא הקשר להראל" — השם של מערכת השקעות (CRM_BRAND ב-Vercel) */
const BRAND = INVEST ? (process.env.CRM_BRAND || '').trim() || 'הר-אל השקעות' : 'הר-אל'

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** בשלב השכפול: פס קבוע שאומר מאיזה גיבוי הנתונים, ושמה שמשנים כאן נדרס בעדכון הבא. */
async function mirrorBanner(): Promise<{ banner: string; mode: 'live' | 'mirror' }> {
  const rows = await sql<{ key: string; value: unknown }[]>`select key, value from settings where key in ('crm_mode', 'crm_mirror_last')`.catch(() => [])
  const mode = rows.find((r) => r.key === 'crm_mode')?.value
  if (mode === 'live') return { banner: '', mode: 'live' }
  const last = rows.find((r) => r.key === 'crm_mirror_last')?.value as { exportedAt?: string; at?: string } | undefined
  const when = last?.exportedAt ?? last?.at
  const label = when ? new Date(when).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'עוד לא נקלט גיבוי'
  return { mode: 'mirror', banner: '<div id="mirrorBar" role="status" style="position:fixed;inset-inline:0;bottom:0;z-index:9999;background:var(--expected-bg,#FFFBEB);color:var(--text,#111827);' +
    'border-top:1px solid var(--expected,#F59E0B);font:13px/1.4 Heebo,Arial,sans-serif;padding:6px 12px;text-align:center">' +
    '<b>מצב שכפול</b> · הנתונים מהגיבוי של ' + esc(label) + ' · עובדים עדיין בדף ב-Claude — מה שמשנים כאן נדרס בעדכון הבא' +
    ' · <label style="text-decoration:underline;cursor:pointer">עדכן מקובץ גיבוי<input type="file" accept=".json,.gz,application/json,application/gzip" hidden ' +
    'onchange="var f=this.files[0];if(!f)return;this.parentNode.firstChild.textContent=\'מעדכן…\';fetch(\'/api/crm/import\',{method:\'POST\',body:f}).then(function(r){return r.json()}).then(function(j){alert(j.total!=null?(\'עודכן: \'+j.written+\' רשומות השתנו, \'+j.removed+\' נמחקו\'):(j.message||\'השכפול נכשל\'));location.reload()})"></label>' +
    // המעבר: מכאן והלאה השרת הוא המקור — הפס נעלם, השכפול מהדף ב-Claude נעצר
    ' · <a href="#" style="color:inherit;font-weight:600" onclick="event.preventDefault();if(!confirm(\'לעבור לעבוד מכאן?\\nמהרגע הזה המערכת הזו היא המקור: לא מעדכנים יותר מהדף ב-Claude, וגיבוי משם לא ידרוס את מה שנעשה כאן.\\nלפני כן — לייבא את הגיבוי האחרון מהדף ב-Claude.\'))return;' +
    'fetch(\'/api/crm/mode\',{method:\'POST\',headers:{\'content-type\':\'application/json\'},body:\'{&quot;mode&quot;:&quot;live&quot;}\'}).then(function(r){if(!r.ok)throw 0;location.reload()}).catch(function(){alert(\'המעבר נכשל — נסו שוב\')})">עוברים לעבוד מכאן</a></div>' }
}

/**
 * ה-CRM — אותו דף שרץ ב-Claude (crm/harel-crm.html), כאן עם crm-shim.js שמספק לו
 * את מה ש-Claude סיפק: מסד נתונים, משתמש, Gmail/Drive והורדות — מול השרת.
 */
/** מסד ריק (פריסה ראשונה): מסך אחד עם כפתור שמקים את הסכימה — /api/setup/db. */
const SETUP_PAGE = '<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + (INVEST ? BRAND : 'הר-אל') + ' — הקמה</title></head>' +
  '<body style="font:16px/1.6 Heebo,Arial,sans-serif;max-width:520px;margin:12vh auto;padding:0 16px;color:#111827;background:#F6F7F9">' +
  '<h1 style="font-size:22px">מסד הנתונים עוד לא מוקם</h1><p>המערכת מחוברת למסד ריק. לחיצה אחת מקימה את הטבלאות ובודקת שההגנות שלהן עובדות.</p>' +
  '<button id="go" style="font:inherit;padding:10px 18px;border-radius:10px;border:0;background:#111827;color:#fff;cursor:pointer">הקמת מסד הנתונים</button><p id="st" role="status"></p>' +
  '<script>document.getElementById("go").onclick=function(){var b=this,st=document.getElementById("st");b.disabled=true;st.textContent="מקים… (עד דקה)";' +
  'fetch("/api/setup/db",{method:"POST"}).then(function(r){return r.json()}).then(function(j){if(j.ok||j.code==="already_exists"){st.textContent="הוקם ✓ טוען…";location.reload()}else{st.textContent="נכשל: "+(j.message||"");b.disabled=false}})' +
  '.catch(function(){st.textContent="נכשל — בדקו חיבור ונסו שוב";b.disabled=false})}</script></body></html>'

export async function GET() {
  const [ready] = await sql<{ ok: boolean }[]>`select to_regclass('public.crm_docs') is not null as ok`.catch(() => [{ ok: true }])
  if (!ready?.ok) return new Response(SETUP_PAGE, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
  const [raw, { banner, mode }] = await Promise.all([readFile(join(process.cwd(), 'crm', 'harel-crm.html'), 'utf8'), mirrorBanner()])
  // מזהי התיקיות בדרייב לא בריפו (ציבורי) — נכנסים כאן מסביבת השרת. ריק = הדף משתמש ב-settings או בשורש הדרייב.
  const id = (v: string | undefined) => (v && /^[A-Za-z0-9_-]{10,80}$/.test(v) ? v : '')
  /* מערכת השקעות: גם הכותרת שמוצגת עד שהדף נטען — השם שלה, בלי מתג פתרונות / השקעות */
  const page = (INVEST ? raw.replace('<title>הר-אל CRM</title>', '<title>' + esc(BRAND) + '</title>')
      .replace('<span class="brand"><span class="bt"><b>הר-אל</b></span></span>', '<span class="brand"><span class="bt"><b>' + esc(BRAND) + '</b></span></span>')
      .replace('aria-label="חטיבה" id="divs">', 'aria-label="חטיבה" id="divs" hidden>') : raw).replace("'__CRM_BACKUP_FOLDER__'", `'${id(process.env.CRM_BACKUP_FOLDER)}'`).replace("'__CRM_SCAN_FOLDER__'", `'${id(process.env.CRM_SCAN_FOLDER)}'`)
  // בלי </head><body>: כמו המעטפת של Claude — ה-title/style/script של הדף נשארים ב-head, והגוף נפתח באלמנט הראשון שלו
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' +
    '<link rel="manifest" href="' + (INVEST ? '/api/crm/manifest' : '/crm-manifest.webmanifest') + '"><meta name="theme-color" content="#071D26">' +
    '<link rel="icon" href="/crm-icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/crm-apple-touch-icon.png">' +
    '<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="' + esc(BRAND) + '">' +
    // מצב המערכת לדף: לפני המעבר (mirror) הדף בשרת לא מסנכרן טבלאות ולא מגבה — הדף ב-Claude עושה את זה
    // הגרסה שרצה (Vercel ממלא את ה-SHA) — מוצגת בכספים, כדי לדעת בדיוק איזו גרסה דן רואה
    '<script>window.__CRM_MODE=' + JSON.stringify(mode) + ';window.__CRM_EDITION=' + JSON.stringify(INVEST ? 'invest' : 'harel') + ';window.__CRM_BRAND=' + JSON.stringify(INVEST ? BRAND : '') + ';window.__CRM_VERSION=' + JSON.stringify(String(process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7)) + '</script><script src="/crm-shim.js"></script>' + page + banner
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
}
