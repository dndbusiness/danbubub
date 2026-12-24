/**
 * רמי (דן 21/12: "המשתמש של רמי לא פעיל · להזין לו את כל הלידים 'אין מענה' הרבה זמן של ניסים ·
 * כל מה שנכנס ורוצה הלוואה עד 100K — אוטומטית לרמי בשיוך · להעביר לו עכשיו").
 *   rami_check — ידני: מצב המשתמש בשרת + כמה לידים יעברו (בלי לשנות כלום)
 *   rami_na    — ידני: "אין מענה" של ניסים בלי פעולה של אדם 7 ימים ומעלה → רמי
 *   rami_auto  — כל 15 דק׳ (וגם בכניסת ליד מה-API): ליד חדש שביקש עד leadMax (ברירת מחדל 100K) → רמי
 * כל העברה נרשמת ביומן הליד עם ממי עבר (respPrev) — אפשר להחזיר. מה שחוזר נכתב בלוג הציבורי של GitHub: ספירות בלבד.
 */
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { roleOf, divsOf, editionAllows } from '@/lib/crm/auth'
import { autoRepPick, lastHumanAct, noAnswerPick, repKey } from '@/lib/rules/lead-pick'
import { runJob } from './run'

type Doc = Record<string, unknown>
const NA_IDLE_DAYS = 7
/** מאיזה תאריך השיוך האוטומטי חל — כל דצמבר (דן: "להעביר לו עכשיו") */
export const RAMI_AUTO_SINCE = '2026-12-01'

async function load() {
  const [st] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`
  const settings = (st?.data ?? {}) as Doc
  const users = ((settings.users as Doc[] | undefined) ?? [])
  const to = repKey(settings as never)
  const user = users.find((u) => String(u.username ?? '').trim().toLowerCase() === 'rami' || /^רמי(\s|$)/.test(String(u.label ?? '').trim())) ?? null
  return { settings, users, to, user, max: Number(user?.leadMax) || 100000 }
}

const leadsDocs = async (): Promise<Doc[]> => (await sql<{ id: string; data: Doc }[]>`select doc_id as id, data from crm_docs where coll = 'leads' and deleted_at is null and coalesce(data->>'deletedAt', '') = ''`).map((r) => ({ ...r.data, id: r.id }))
const intakesMap = async () => new Map((await sql<{ id: string; data: Doc }[]>`select doc_id as id, data from crm_docs where coll = 'intakes' and deleted_at is null`).map((r) => [r.id, r.data]))

async function assign(l: Doc, to: string, text: string, extra: Doc, at: string) {
  const log = Array.isArray(l.log) ? (l.log as Doc[]) : []
  const entry = { at, by: 'system', who: 'דן', auto: true, text: text + (l.resp ? ' — היה אצל ' + l.resp : '') }
  const desc = log.length >= 2 && String(log[0]?.at ?? '') >= String(log[log.length - 1]?.at ?? '')
  await writeDoc('leads/' + l.id, 'update', { resp: to, respPrev: l.resp ?? null, assignedAt: at, updatedAt: at, ...extra, log: desc ? [entry, ...log] : [...log, entry] }, { by: 'dan', via: 'job:rami' })
}

/** דן 24/12: "למה השעון של רמי לא נכנס כמו כולם" — האם כרטיס השכר שלו מקושר לשעון (כמו attKeyOfEmp בדף). דגלים בלבד */
export function payrollLink(settings: Doc, user: Doc | null, to: string | null) {
  const w1 = (v: unknown) => (String(v ?? '').trim().split(/\s+/)[0] ?? '').toLowerCase()
  const emps = (((settings.payroll as Doc | undefined)?.employees as Doc[] | undefined) ?? []).filter((e) => e.active !== false)
  const firsts = new Set([w1(user?.label), w1(user?.username)].filter(Boolean))
  const byKey = emps.filter((e) => to && (e.attKey === to || e.key === to))
  const byName = emps.filter((e) => !e.attKey && firsts.has(w1(e.name)))
  const e = byKey[0] ?? byName[0] ?? null
  const units = new Set(((e?.components as Doc[] | undefined) ?? []).filter((c) => c.type === 'rate' || c.type === 'tier').map((c) => String(c.unit ?? '')))
  return { emps: emps.length, card: !!e, via: byKey.length ? 'key' : byName.length ? 'name' : 'none', hoursUnit: units.has('hours'), daysUnit: units.has('days'),
    compTypes: [...new Set(((e?.components as Doc[] | undefined) ?? []).map((c) => String(c.type ?? '')))].sort(), labelIsHebrew: /[\u0590-\u05FF]/.test(String(user?.label ?? '')) }
}

/** מצב המשתמש של רמי — דגלים וספירות בלבד (בלי שם, טלפון, מייל או גיבוב) */
export async function ramiCheckJob(asOf: string) {
  return runJob('rami_check', async () => {
    const { settings, users, to, user, max } = await load()
    const u = user ?? {}
    const role = user ? roleOf(user as never) : null
    const sameName = users.filter((x) => String(x.username ?? '').trim().toLowerCase() === 'rami').length
    const team = to ? await sql<{ n: number; del: number }[]>`select count(*) filter (where deleted_at is null and coalesce(data->>'deletedAt','') = '')::int as n, count(*) filter (where deleted_at is not null or coalesce(data->>'deletedAt','') <> '')::int as del from crm_docs where coll = 'team' and data->>'resp' = ${to}` : [{ n: 0, del: 0 }]
    const att = to ? await sql<{ d: string | null; n: number }[]>`select max(data->>'date') as d, count(*)::int as n from crm_docs where coll = 'attendance' and deleted_at is null and data->>'key' = ${to} and data->>'date' >= ${asOf.slice(0, 7) + '-01'}` : [{ d: null, n: 0 }]
    const wrote = to ? await sql<{ at: string | null; n: number }[]>`select max(updated_at)::text as at, count(*)::int as n from crm_docs where written_by = ${to} and updated_at > now() - interval '7 days'`.catch(() => [{ at: null, n: -1 }]) : [{ at: null, n: 0 }]
    const leads = await leadsDocs(), intakes = await intakesMap()
    const mine = to ? leads.filter((l) => l.resp === to) : []
    const na = to ? noAnswerPick(leads, { from: 'nissim', to, asOf, idleDays: NA_IDLE_DAYS }) : []
    const naAll = leads.filter((l) => l.resp === 'nissim' && ['noanswer', 'fin_noanswer_week'].includes(String(l.stage ?? '')) && !l.dupOf && l.division !== 'realestate')
    const auto = to ? autoRepPick(leads, intakes, { to, max, since: RAMI_AUTO_SINCE }) : []
    const ageOf = (l: Doc) => Math.round((Date.parse(asOf + 'T12:00:00Z') - Date.parse(lastHumanAct(l) + 'T12:00:00Z')) / 864e5)
    const bucket = (A: Doc[]) => ({ d0_6: A.filter((l) => ageOf(l) < 7).length, d7_13: A.filter((l) => ageOf(l) >= 7 && ageOf(l) < 14).length, d14_29: A.filter((l) => ageOf(l) >= 14 && ageOf(l) < 30).length, d30: A.filter((l) => ageOf(l) >= 30).length })
    const from: Record<string, number> = {}
    for (const l of auto) from[String(l.resp || 'ללא')] = (from[String(l.resp || 'ללא')] ?? 0) + 1
    return { rowsTouched: 0, detail: {
      user: { found: !!user, sameName, deleted: !!u.deletedAt, role, divs: user ? divsOf(user as never, role as never) : [], hasPassword: !!(u.hash && u.salt), hasPhone: !!String(u.phone ?? '').trim(), hasEmail: !!String(u.email ?? '').trim(),
        keyOk: !!to, leadSup: u.leadSup ? (u.leadSup === 'אפטר יו' ? 'afteru' : 'other') : 'all', leadMax: u.leadMax ?? null, perms: Object.keys((u.perms as Doc | undefined) ?? {}).length, hasExt: !!String(u.ext ?? '').trim(),
        edition: user ? editionAllows(settings as never, { k: to ?? '', r: role as never }) : null, keys: Object.keys(u).filter((k) => !['hash', 'salt', 'phone', 'email', 'label', 'username'].includes(k)).sort() },
      team: team[0], attendanceThisMonth: att[0], writesLast7d: wrote[0], payroll: payrollLink(settings, user, to),
      leads: { his: mine.length, hisOpen: mine.filter((l) => ['new', 'noanswer', 'followup', 'contacted', 'checking', 'thinking', 'meeting', 'proposal'].includes(String(l.stage || 'new'))).length },
      nissimNoAnswer: { all: naAll.length, byIdle: bucket(naAll), willMove: na.length },
      auto: { willMove: auto.length, max, since: RAMI_AUTO_SINCE, from },
    } }
  })
}

/** "אין מענה" של ניסים, בלי פעולה של אדם 7 ימים ומעלה → רמי */
export async function ramiNoAnswerJob(asOf: string) {
  return runJob('rami_na', async () => {
    const { to } = await load()
    if (!to) return { rowsTouched: 0, skipped: 'אין משתמש בשם רמי בהגדרות' }
    const picked = noAnswerPick(await leadsDocs(), { from: 'nissim', to, asOf, idleDays: NA_IDLE_DAYS })
    const at = new Date().toISOString()
    for (const l of picked) await assign(l, to, '↪ הועבר לרמי ("אין מענה" אצל ניסים ' + NA_IDLE_DAYS + '+ ימים בלי טיפול)', { assignedBy: 'dan' }, at)
    return { rowsTouched: picked.length, detail: { moved: picked.length, idleDays: NA_IDLE_DAYS } }
  })
}

/** ליד חדש שביקש עד leadMax → רמי. פעם אחת לליד (repAutoAt); ליד ששויך ידנית (assignedBy) לא נוגעים */
export async function ramiAutoJob() {
  return runJob('rami_auto', async () => {
    const { to, max, settings } = await load()
    if (!to || (settings.ramiAuto as Doc | undefined)?.off) return { rowsTouched: 0, skipped: to ? 'כבוי בהגדרות' : 'אין משתמש בשם רמי בהגדרות' }
    const picked = autoRepPick(await leadsDocs(), await intakesMap(), { to, max, since: RAMI_AUTO_SINCE })
    const at = new Date().toISOString()
    for (const l of picked) await assign(l, to, '↪ שויך לרמי אוטומטית (ביקש עד ' + max.toLocaleString('he-IL') + ' ₪)', { repAutoAt: at }, at)
    return { rowsTouched: picked.length, detail: { moved: picked.length, max } }
  })
}
