/**
 * vc_check — ידני (דן 21/12: "למה לא סונכרן מלא מול המרכזייה כמו שהגדרנו"). לא משנה כלום.
 * מה מגיע מוויאסנטר (CDR / כרטיס קופץ), אילו שלוחות יש בחשבון (GetExtensions), למי מהמשתמשים מוגדרת שלוחה,
 * וכמה שיחות ב-7 ימים לא שויכו לעובד. הלוג של GitHub ציבורי: ספירות ודגלים בלבד — בלי שמות, שלוחות או טלפונים.
 */
import { sql } from '@/lib/db'
import { crmSettings } from '@/lib/crm/auth'
import { repMap } from '@/lib/rules/voicenter'
import { parseCdr } from '@/lib/rules/voicenter-cdr'
import { repKeyOf } from '@/lib/crm/voicenter'
import { webhookSecrets } from '@/lib/crm/voicenter-http'
import { runJob } from './run'

type Doc = Record<string, unknown>
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()

export async function vcCheckJob() {
  return runJob('vc_check', async () => {
    const st = (await crmSettings()) as Doc
    const users = ((st.users as Doc[] | undefined) ?? []).filter((u) => !u.deletedAt)
    const map = repMap(st as never)
    const [cdr] = await sql<{ last: string | null; first: string | null; n: number; n7: number; n24: number; bad: number }[]>`select max(data->>'receivedAt') as last, min(data->>'receivedAt') as first, count(*)::int as n,
        count(*) filter (where (data->>'receivedAt')::timestamptz > now() - interval '7 days')::int as n7,
        count(*) filter (where (data->>'receivedAt')::timestamptz > now() - interval '24 hours')::int as n24,
        count(*) filter (where (data->>'processed')::boolean is false)::int as bad
      from crm_docs where coll = 'vcEvents' and deleted_at is null and data->>'kind' = 'cdr'`
    const [pop] = await sql<{ last: string | null; n: number }[]>`select max(data->>'receivedAt') as last, count(*)::int as n from crm_docs where coll = 'vcEvents' and deleted_at is null and data->>'kind' = 'popup'`
    const evs = await sql<{ payload: Doc }[]>`select data->'payload' as payload from crm_docs where coll = 'vcEvents' and deleted_at is null and data->>'kind' = 'cdr'
      and (data->>'receivedAt')::timestamptz > now() - interval '14 days' order by data->>'receivedAt' desc limit 3000`
    const now = new Date()
    let parsed = 0, matched = 0, noRep = 0, withExt = 0, c2c = 0, withUserVar = 0
    const types: Record<string, number> = {}, dirs: Record<string, number> = {}
    const unmatchedIds = new Set<string>(), byUser: Record<string, number> = {}
    for (const e of evs) {
      const c = parseCdr(e.payload ?? {}, now)
      if ('error' in c) continue
      parsed++
      const t = /click2call/i.test(c.type) ? 'click2call' : /dialer|productive/i.test(c.type) ? 'dialer' : /queue/i.test(c.type) ? 'queue' : c.type ? 'other' : 'none'
      types[t] = (types[t] ?? 0) + 1; dirs[c.dir] = (dirs[c.dir] ?? 0) + 1
      if (t === 'click2call') c2c++
      if (c.custom.var_userId) withUserVar++
      if (c.ext) withExt++
      const by = repKeyOf(c, map)
      if (by) { matched++; byUser[by] = (byUser[by] ?? 0) + 1 }
      else if (!c.ext && !c.rep && !c.repCode) noRep++
      else unmatchedIds.add(norm(c.ext || c.repCode || c.rep))
    }
    /* השלוחות בחשבון — כמו /api/voicenter/extensions */
    let pbx: { ok: boolean; total: number; named: number; nameMatchesUser: number; error?: string } = { ok: false, total: 0, named: 0, nameMatchesUser: 0 }
    const code = process.env.VOICENTER_CODE
    if (code) {
      try {
        const r = await fetch('https://monitor.voicenter.co.il/Comet/api/GetExtensions?code=' + encodeURIComponent(code), { signal: AbortSignal.timeout(10000) })
        const j = await r.json().catch(() => null) as unknown
        const arr = Array.isArray(j) ? j : j && typeof j === 'object' ? (Object.values(j as Doc).find(Array.isArray) as unknown[] | undefined) ?? [] : []
        const objs = arr.filter((x): x is Doc => !!x && typeof x === 'object')
        const names = objs.map((o) => { const k = Object.keys(o).find((x) => /name/i.test(x)); return k ? norm(o[k]) : '' })
        const userNames = users.flatMap((u) => [norm(u.label), norm(u.username), norm(String(u.label ?? '').split(/\s+/)[0])]).filter((x) => x.length > 1)
        pbx = { ok: r.ok, total: objs.length, named: names.filter(Boolean).length, nameMatchesUser: names.filter((n) => n && userNames.some((u) => n.includes(u) || u.includes(n))).length,
          ...(r.ok ? {} : { error: 'http ' + r.status }), ...(objs.length ? {} : { keys: j && typeof j === 'object' ? Object.keys(j as Doc).slice(0, 12) : typeof j } as never) }
      } catch (e) { pbx = { ...pbx, error: (e as Error).message.slice(0, 120) } }
    }
    const per = users.map((u) => ({ key: String(u.resp || norm(u.username)), role: String(u.role ?? ''), hasExt: !!String(u.ext ?? '').trim(), code: !!process.env['VOICENTER_CODE_' + String(u.resp || u.username || '').toUpperCase()], calls14: byUser[String(u.resp || norm(u.username))] ?? 0 }))
    return { rowsTouched: 0, detail: {
      server: { code: !!code, userCodes: Object.keys(process.env).filter((k) => /^VOICENTER_CODE_[A-Z0-9_]+$/.test(k) && process.env[k]).map((k) => k.slice(15).toLowerCase()), webhook: webhookSecrets().length > 0 },
      cdr, popup: pop, ownerExt: !!String(st.ownerExt ?? '').trim(), manualMap: Object.keys((st.voicenterReps as Doc | undefined) ?? {}).length,
      last14: { parsed, matched, unmatched: parsed - matched - noRep, noRep, distinctUnmatchedIds: unmatchedIds.size, withExt, c2c, withUserVar, types, dirs },
      users: per, pbx,
    } }
  })
}
