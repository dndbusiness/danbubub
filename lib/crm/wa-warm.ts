/**
 * חימום לידים — עצירה כשהליד עונה (דן 2/12). הכללים: lib/rules/wa-warm.ts. השליחה: lib/jobs/wa-warm.ts.
 * כל תשובה מהליד עוצרת את הרצף ופותחת משימה לאחראי על החימום (rule_key ייחודי — הנחיה 18). "הסר" → לא שולחים לו יותר.
 */
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { isOptOut, warmAnswer, warmCfg, type WarmCfg, type WarmState } from '@/lib/rules/wa-warm'

type Doc = Record<string, unknown>
const WHY: Record<string, string> = { replied: 'ענה', optout: 'ביקש הסרה', stage: 'הליד נסגר', done: 'נשלחו כל ההודעות', manual: 'נעצר ידנית', declined: 'ענה "לא" — הועבר ל"פרטי כל מטרה"' }
/* דן 8/12: "ליד שאמר כן — לקטגוריה ליד A עבר חימום וואטסאפ · מי שלא הגיב נשאר בסטטוס שלו · מי שרשם לא — לקטגוריה פרטי כל מטרה" */
export const WA_CAT = { hot: 'A — עבר חימום וואטסאפ', any: 'פרטי כל מטרה' } as const

export async function warmSettings(): Promise<WarmCfg> {
  const [r] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`.catch(() => [])
  return warmCfg(r?.data?.warm as Partial<WarmCfg>)
}

/** עצירה + רישום ביומן הליד. ענה → משימה "לחזור" לאחראי על החימום */
export async function stopWarm(leadId: string, lead: Doc, why: 'replied' | 'optout' | 'stage' | 'done' | 'declined', now: Date, cfg?: WarmCfg, text?: string, ans?: 'yes' | 'no' | null): Promise<void> {
  const w = lead.warm as WarmState | undefined; if (!w || !(w.on || (why === 'replied' || why === 'optout' || why === 'declined') && recentDone(w, now))) return
  const at = now.toISOString(), log = Array.isArray(lead.log) ? lead.log : []
  const patch: Doc = { warm: { ...w, on: false, stopWhy: why, stoppedAt: at }, updatedAt: at,
    log: [...log, { at, by: 'whatsapp', who: 'חימום', text: '🔥 חימום נעצר — ' + WHY[why] + (text ? ': "' + text.slice(0, 120) + '"' : ''), auto: true }] }
  if (why === 'optout') patch.waOptOut = true
  if (ans === 'yes') { patch.waCat = 'hot'; patch.waCatAt = at; (patch.log as Doc[]).push({ at, by: 'whatsapp', who: 'חימום', text: '🔥 ענה "כן" — ' + WA_CAT.hot, auto: true }) }
  if (why === 'declined') { patch.waCat = 'any'; patch.waCatAt = at }
  await writeDoc('leads/' + leadId, 'update', patch)
  if (why !== 'replied') return
  const c = cfg ?? await warmSettings(), tid = 'warmr-' + leadId.replace(/[^\w.\-]/g, '_').slice(0, 120)
  const [ex] = await sql<{ n: number }[]>`select count(*)::int n from crm_docs where coll = 'tasks' and doc_id = ${tid}`
  if (!ex?.n) await writeDoc('tasks/' + tid, 'set', { id: tid, ruleKey: 'warm-reply:' + leadId, auto: true, leadId, title: (ans === 'yes' ? '🔥 ענה "כן" — ליד A שעבר חימום, לחזור: ' : '🔥 ענה לחימום בוואטסאפ — לחזור: ') + String(lead.name ?? ''),
    notes: text ? 'כתב: ' + text.slice(0, 300) : '', resp: c.owner || (lead.resp as string) || 'dan', due: at.slice(0, 10), priority: 'high', status: 'open', createdAt: at, createdBy: 'whatsapp', division: (lead.division as string) || 'finance' })
}

/** נשלחה ההודעה האחרונה ברצף (או הודעת "אין מענה" היחידה) לפני פחות מ-7 ימים — תשובה עדיין נחשבת "ענה לחימום" (דן 8/12) */
const recentDone = (w: WarmState, now: Date) => !w.on && w.stopWhy === 'done' && !!w.stoppedAt && now.getTime() - Date.parse(w.stoppedAt) < 7 * 864e5
/** הודעה נכנסת מליד (webhook): אם הוא בחימום (או סיים אותו בשבוע האחרון) — עוצרים / פותחים משימה */
export async function warmInbound(leadId: string, text: string, now: Date): Promise<string | null> {
  const [r] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'leads' and doc_id = ${leadId} and deleted_at is null`
  const w = r?.data?.warm as WarmState | undefined; if (!r || !w || !(w.on || recentDone(w, now))) return null
  const ans = isOptOut(text) ? null : warmAnswer(text), why = isOptOut(text) ? 'optout' : ans === 'no' ? 'declined' : 'replied'
  await stopWarm(leadId, r.data, why, now, undefined, text, ans); return why
}
