/**
 * הר-אל השקעות כמערכת נפרדת (דן 29/11): פונקציה טהורה שחותכת מגיבוי השרת רק את מה ששייך להשקעות,
 * כדי לטעון אותו פעם אחת במערכת הנפרדת (פרויקט Vercel שני עם CRM_EDITION=invest ומסד משלו).
 *
 * אין סנכרון בין המערכות — קובץ אחד, פעם אחת. אותו קובץ ישמש גם כשכל שותף יקבל מערכת משלו.
 * לא נכנס: פרייבט, סנכרון בנק, שכר, בקשות פיתוח, תיבת יוצא, ריצות — ושום דבר של הר-אל פתרונות.
 * מאגר הכוורת (כל אנשי הקשר שיוצאו מכוורת) — עובר (דן 30/11: "יחד עם הלידים וכל זה").
 */
import type { CrmDoc } from '@/lib/crm/docs.js'

/** אוספים שלא עוברים בכלל */
export const INVEST_SKIP = ['stmts', 'private', 'payroll', 'devRequests', 'outbox', 'runs', 'loginCodes', 'vcEvents', 'aiJobFiles', 'aiJobs', 'leadBills']
/** אוספים של השקעות בלבד — עוברים במלואם */
export const INVEST_COLLS = ['reTx', 'reExpenses', 'rePlanned', 'kaveretPool']
/** הגדרות שעוברות. השאר (ניסים, חלוקת פתרונות, אשראי, ספקים, שמאים, טפסי הגופים…) נשאר בפתרונות */
export const INVEST_SETTINGS = ['lock', 'users', 'ownerId', 'ownerEmail', 'ownerPhone', 'ownerExt', 'office', 'officeDevices', 'vatRate', 'statusSets', 'savedViews',
  'partnersRE', 'reReserve', 'reZoomTarget', 'reLawyer', 'reCfg', 'categories', 'tags', 'sources', 'platforms', 'notifyEmails', 'notifyPhones', 'teamEmails', 'loginEmail',
  'backupEmails', 'dashboards', 'callScripts', 'defaultResp', 'leadNewTask', 'leadTaskModes', 'dayCopyToOwner', 'targets', 'investSplit', 'driveRoots', 'driveFolderId', 'scanFolderId']

interface Row { coll: string; doc_id: string; data: CrmDoc }
type User = { username?: string; resp?: string; role?: string; divs?: string[] }

const keyOf = (u: User) => u.resp || String(u.username ?? '').trim().toLowerCase()
/** מי עובר: רק אביב (מנהל השקעות). דן 30/11: "מערכת פרטית — הוא ואני בלבד" — לא עובדי מוקד, לא ניסים ולא הדס. דן נכנס בסיסמה שלו (lock) */
export const investUser = (u: User) => u.role === 'admin_re'

export function investDump(rows: Row[], exportedAt: string) {
  const live = rows.filter((r) => !INVEST_SKIP.includes(r.coll))
  const main = live.find((r) => r.coll === 'settings' && r.doc_id === 'main')?.data as Record<string, unknown> | undefined
  const users = ((main?.users as User[] | undefined) ?? []).filter(investUser)
  const keys = new Set(['dan', ...users.map(keyOf)])
  const reIds = new Set(live.filter((r) => ['clients', 'leads'].includes(r.coll) && r.data.division === 'realestate').map((r) => r.doc_id))
  const of = (d: CrmDoc, k: string) => (typeof d[k] === 'string' ? (d[k] as string) : '')
  const person = (d: CrmDoc) => ['resp', 'who', 'user', 'userKey', 'by'].map((k) => of(d, k)).find((v) => keys.has(v))
  const take = (r: Row): boolean => {
    if (r.coll === 'settings') return false
    if (INVEST_COLLS.includes(r.coll)) return true
    if (r.data.division === 'realestate') return true
    if (r.data.division === 'finance') return false
    if (reIds.has(r.doc_id) || reIds.has(of(r.data, 'clientId')) || reIds.has(of(r.data, 'leadId'))) return true
    if (r.coll === 'team' || r.coll === 'attendance') return !!person(r.data) || keys.has(r.doc_id)
    /* משימות ויומנים בלי לקוח ובלי חברה — של עובדי השקעות (לא של דן, שעובד בשתיהן) */
    if (r.coll === 'tasks' || r.coll === 'days') { const p = person(r.data); return !!p && p !== 'dan' }
    return false
  }
  const collections: Record<string, Record<string, CrmDoc>> = {}, counts: Record<string, number> = {}
  for (const r of live) if (take(r)) { (collections[r.coll] ??= {})[r.doc_id] = r.data; counts[r.coll] = (counts[r.coll] ?? 0) + 1 }
  const settings: Record<string, unknown> = {}
  for (const k of INVEST_SETTINGS) if (main && k in main) settings[k] = main[k]
  settings.users = users
  return { app: 'harel-crm', scope: 'invest', source: 'server', exportedAt, settings, collections, counts }
}
