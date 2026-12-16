import { NextResponse } from 'next/server'
import { noMoney, staffAll, type StaffSettings } from '@/lib/rules/wa-docs'
import { staffHasMoney } from '@/lib/crm/auth'
import { canWrite, crmSettings, effectiveSession, sessionPerms } from '@/lib/crm/auth'
import { decideApproval, deleteChat, sendWa } from '@/lib/crm/whatsapp'
import { canApprove } from '@/lib/rules/wa-approve'
import { saveWaDoc } from '@/lib/crm/wa-docs'
import { eodSettings, eodTick } from '@/lib/crm/wa-eod'
import { crmMode } from '@/lib/crm/store'
import { templateBody, templateVars, waConfig } from '@/lib/rules/wa-cloud'
import { cleanTests, serverTests, testWrap } from '@/lib/rules/wa-tests'
import { maskPhone } from '@/lib/rules/sign'
import { greenApiConfig, greenEnsureWebhook, greenState } from '@/lib/outbox/green-api'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
let lastEodTick = 0

/* הודעות בדיקה (דן 5/12: "שישלח לי לוואטסאפ טסטים לבדיקות תהליכים") — רק לנייד של דן, שנקבע בשרת */
async function ownerPhone(): Promise<{ phone: string; warm: unknown }> {
  const st = (await crmSettings()) as { ownerPhone?: string; notifyPhones?: Record<string, string>; warm?: unknown } | null
  return { phone: String(st?.ownerPhone || st?.notifyPhones?.dan || '').trim(), warm: st?.warm ?? null }
}

/**
 * וואטסאפ מהדף. GET → מחובר? · GET ?templates=1 → התבניות המאושרות (מ-Meta, 10 דקות במטמון)
 * POST { phone, leadId?, clientId?, text } — הודעה חופשית (רק בתוך 24 שעות מההודעה האחרונה של הלקוח)
 * POST { phone, …, template: { name, lang, params, body } } — תבנית מאושרת (בכל זמן). הכל דרך תיבת היוצא.
 */
let tplCache: { at: number; list: unknown[] } | null = null
export async function GET(req: Request) {
  const s = await effectiveSession(req); if (!s) return NextResponse.json({ enabled: false }, { status: 401 })
  const cfg = waConfig(), u = new URL(req.url)
  if (u.searchParams.get('tests')) {
    if (s.r !== 'owner') return NextResponse.json({ ok: false, error: 'רק בעלים' }, { status: 403 })
    const o = await ownerPhone()
    return NextResponse.json({ ok: true, to: o.phone ? maskPhone(o.phone) : null, tests: serverTests(new Date().toISOString(), { warm: o.warm as never, me: s.l || 'דן' }) })
  }
  if (!cfg) {
    /* Green-API (דן 30/11): שליחה + קבלה דרך המופע; ?state=1 — בדיקה חיה מול Green-API (מחובר? לאיזה מספר?) */
    const g = greenApiConfig(); if (!g) return NextResponse.json({ enabled: false, reason: 'not_configured' })
    const base = { enabled: true, mode: 'green', webhook: !!process.env.GREEN_API_WEBHOOK_SECRET, templates: false, instance: g.idInstance, host: g.host }
    if (u.searchParams.get('templates')) return NextResponse.json({ templates: [], message: 'ב-Green-API אין תבניות — שולחים הודעה רגילה בכל זמן' })
    if (!u.searchParams.get('state')) return NextResponse.json(base)
    const state = await greenState(g), sec = process.env.GREEN_API_WEBHOOK_SECRET
    /* דן פותח את המערכת → כתובת ה-webhook נקבעת במופע לבד (אם השתנתה / לא הוגדרה) */
    let hook: { ok: boolean; changed: boolean; error?: string } | null = null
    /* רק מהפריסה הראשית (לא מתצוגה מקדימה) — לכתובת הקבועה של האתר */
    if (s.r === 'owner' && sec && state.ok && (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === 'production')) {
      const site = (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : u.origin).replace(/\/+$/, '')
      hook = await greenEnsureWebhook(g, site + '/api/whatsapp/green?key=' + encodeURIComponent(sec))
    }
    return NextResponse.json({ ...base, state, hook })
  }
  if (!u.searchParams.get('templates')) return NextResponse.json({ enabled: true, webhook: !!cfg.appSecret, templates: !!cfg.wabaId })
  if (!cfg.wabaId) return NextResponse.json({ templates: [], message: 'חסר WA_WABA_ID בשרת — בלי זה אי אפשר למשוך את התבניות' })
  if (tplCache && Date.now() - tplCache.at < 10 * 60e3 && !u.searchParams.get('fresh')) return NextResponse.json({ templates: tplCache.list })
  try {
    const r = await fetch(`${cfg.base}/${cfg.version}/${cfg.wabaId}/message_templates?fields=name,language,status,category,components&limit=200`, { headers: { authorization: 'Bearer ' + cfg.token }, signal: AbortSignal.timeout(15000) })
    const j = (await r.json().catch(() => ({}))) as { data?: { name: string; language: string; status: string; category: string; components: unknown }[]; error?: { message?: string } }
    if (!r.ok) return NextResponse.json({ templates: [], message: 'Meta: ' + (j.error?.message || r.status) }, { status: 502 })
    const list = (j.data || []).filter((t) => t.status === 'APPROVED').map((t) => ({ name: t.name, lang: t.language, category: t.category, body: templateBody(t.components), vars: templateVars(t.components) }))
    tplCache = { at: Date.now(), list }; return NextResponse.json({ templates: list })
  } catch (e) { return NextResponse.json({ templates: [], message: (e as Error).message }, { status: 502 }) }
}

export async function POST(req: Request) {
  const s = await effectiveSession(req); if (!s) return NextResponse.json({ ok: false, error: 'צריך להיכנס' }, { status: 401 })
  if (!canWrite(s, 'leads', sessionPerms(s, s.r === 'owner' ? null : await crmSettings()))) return NextResponse.json({ ok: false, error: 'אין הרשאה' }, { status: 403 })
  const b = (await req.json().catch(() => null)) as { action?: string; msgId?: string; items?: unknown; phone?: string; leadId?: string; clientId?: string; text?: string; dedup?: string; template?: { name: string; lang?: string; params?: string[]; body?: string } } | null
  /* דן 17/12: הודעה אוטומטית ללקוח שממתינה לאישור — דן / רמי / ניסים / הדס מאשרים (אפשר לערוך) או מדלגים */
  if (b && (b.action === 'approve' || b.action === 'skipApprove')) {
    const st = await crmSettings()
    if (!canApprove(s, st as never)) return NextResponse.json({ ok: false, error: 'רק דן, רמי, ניסים או הדס מאשרים הודעות ללקוחות' }, { status: 403 })
    const id = String((b as { id?: string }).id ?? ''); if (!/^ap-[0-9a-f]{24}$/.test(id)) return NextResponse.json({ ok: false, error: 'מזהה לא תקין' }, { status: 400 })
    const r = await decideApproval(id, b.action === 'approve' ? 'send' : 'skip', s.k, typeof b.text === 'string' ? b.text.slice(0, 3500) : null, new Date())
    return NextResponse.json(r, { status: r.ok ? 200 : 409 })
  }
  /* בעלים: רישום האפליקציה ל-webhooks של חשבון הוואטסאפ (POST /{waba}/subscribed_apps) — פעם אחת אחרי ההגדרה */
  if (b && b.action === 'subscribe') {
    if (s.r !== 'owner') return NextResponse.json({ ok: false, error: 'רק בעלים' }, { status: 403 })
    const cfg = waConfig(); if (!cfg || !cfg.wabaId) return NextResponse.json({ ok: false, error: 'חסרים WA_CLOUD_TOKEN / WA_WABA_ID בשרת' }, { status: 412 })
    const r = await fetch(`${cfg.base}/${cfg.version}/${cfg.wabaId}/subscribed_apps`, { method: 'POST', headers: { authorization: 'Bearer ' + cfg.token }, signal: AbortSignal.timeout(15000) }).catch(() => null)
    const j = (await r?.json().catch(() => ({}))) as { success?: boolean; error?: { message?: string } } | undefined
    return NextResponse.json(r?.ok && j?.success ? { ok: true } : { ok: false, error: 'Meta: ' + (j?.error?.message || (r ? r.status : 'אין חיבור')) }, { status: r?.ok ? 200 : 502 })
  }
  /* עדכונים לבעלים (דן 30/11: "כמו במייל — עדכונים דחופים, פתיחת יום, סגירת יום"): לנייד של דן בלבד — המספר נקבע בשרת, לא בדף */
  if (b && b.action === 'owner') {
    const st = (await crmSettings()) as { ownerPhone?: string; notifyPhones?: Record<string, string>; waOwnerOff?: boolean } | null
    if (st?.waOwnerOff) return NextResponse.json({ ok: true, skipped: 'off' })
    const to = String(st?.ownerPhone || st?.notifyPhones?.dan || '').trim(); if (!to) return NextResponse.json({ ok: false, error: 'אין נייד של דן בהגדרות' }, { status: 412 })
    const text = String(b.text ?? '').trim().slice(0, 3500); if (!text) return NextResponse.json({ ok: false, error: 'אין מה לשלוח' }, { status: 400 })
    const r = await sendWa({ phone: to, text, by: s.k, dedup: b.dedup ? 'owner:' + String(b.dedup).slice(0, 200) : undefined }, new Date())
    return NextResponse.json(r, { status: r.ok || r.status === 'queued' ? 200 : 422 })
  }
  /* הודעה לאיש צוות (דן 14/12: "ליד רותח מרמי לניסים") — רק למספר של איש צוות שמוגדר בהגדרות, לא למספר חופשי. בלי סכומים למי שטכני בלבד */
  if (b && b.action === 'staffNotify') {
    const st = (await crmSettings()) as never, key = String((b as { to?: string }).to ?? ''), to = staffAll(st as StaffSettings).find((x) => x.key === key)
    if (!to) return NextResponse.json({ ok: false, error: 'אין נייד ל' + key + ' בהגדרות' }, { status: 412 })
    const text0 = String(b.text ?? '').trim().slice(0, 3500); if (!text0) return NextResponse.json({ ok: false, error: 'אין מה לשלוח' }, { status: 400 })
    const r = await sendWa({ phone: to.phone, text: staffHasMoney(st, key) ? text0 : noMoney(text0), by: 'wa-notify', dedup: b.dedup ? 'notify:' + key + ':' + String(b.dedup).slice(0, 200) : undefined }, new Date())
    return NextResponse.json(r, { status: r.ok || r.status === 'queued' || r.dup ? 200 : 422 })
  }
  /* 🌙 דופק מהדף (כל דקה כשה-CRM פתוח אחרי 17:00) — כי התזמון של GitHub מאחר בשעות. אותה פעולה כמו הג'וב wa_eod; כפילויות נחסמות בתיבת היוצא */
  if (b && b.action === 'eodTick') {
    const t = Date.now(); if (t - lastEodTick < 45e3) return NextResponse.json({ ok: true, skipped: 'throttle' })
    lastEodTick = t; if ((await crmMode()) !== 'live') return NextResponse.json({ ok: true, skipped: 'mirror' })
    const r = await eodTick(new Date()); return NextResponse.json({ ok: true, started: r.started.length, advanced: r.advanced.length })
  }
  /* 🌙 סיכום סוף היום — "שלח לי עכשיו" (דן 9/12): רק לעצמי, ורק מי שברשימת המקבלים; ממשיך בחלקים כמו ב-20:00 */
  if (b && b.action === 'eodNow') {
    const cfg = await eodSettings(); if (s.r !== 'owner' && !cfg.to.includes(s.k)) return NextResponse.json({ ok: false, error: 'רק מי שמקבל את הסיכום' }, { status: 403 })
    const r = await eodTick(new Date(), { force: true, only: s.k })
    return NextResponse.json(r.started.length ? { ok: true, ...r } : { ok: false, error: r.skipped[s.k] || 'לא נשלח', ...r }, { status: r.started.length ? 200 : 422 })
  }
  /* מחיקת שיחה — לדן בלבד (דן 8/12) */
  if (b && b.action === 'deleteChat') {
    if (s.r !== 'owner' || s.k !== 'dan') return NextResponse.json({ ok: false, error: 'רק דן יכול למחוק שיחות' }, { status: 403 })
    const r = await deleteChat(String(b.phone ?? '')); return NextResponse.json(r, { status: r.ok ? 200 : 400 })
  }
  /* הודעות בדיקה: לנייד של דן בלבד, אחת אחרי השנייה, דרך תיבת היוצא. לא ללקוח ולא לכרטיס */
  if (b && b.action === 'test') {
    if (s.r !== 'owner') return NextResponse.json({ ok: false, error: 'רק בעלים' }, { status: 403 })
    const o = await ownerPhone(); if (!o.phone) return NextResponse.json({ ok: false, error: 'אין נייד של דן בהגדרות (הגדרות ← התראות)' }, { status: 412 })
    const T = cleanTests(b.items); if (!T.length) return NextResponse.json({ ok: false, error: 'לא נבחרו הודעות' }, { status: 400 })
    const now = new Date(), run = Math.floor(now.getTime() / 60e3); let sent = 0, failed = 0, dup = 0; const errors: string[] = []
    for (const [i, t] of T.entries()) {
      const r = await sendWa({ phone: o.phone, text: testWrap(i + 1, T.length, t), by: 'wa-test', dedup: 'test:' + t.key + ':' + run }, now)
      if (r.dup) dup++; else if (r.ok || r.status === 'queued') sent++; else { failed++; if (r.error && !errors.includes(r.error)) errors.push(r.error) }
    }
    return NextResponse.json({ ok: failed === 0, sent, dup, failed, to: maskPhone(o.phone), ...(errors.length ? { error: errors.join(' · ') } : {}) }, { status: failed && !sent ? 422 : 200 })
  }
  /* דן 5/12: מסמך שהגיע בוואטסאפ ולא נשמר בשום כרטיס — "שמור בכרטיס" במסך הוואטסאפ: לקוח (או ליד) → דרייב + כרטיס + הצעת סוג */
  if (b && b.action === 'saveDoc') {
    const msgId = String(b.msgId ?? ''), cid = b.clientId ? String(b.clientId) : null, lid = !cid && b.leadId ? String(b.leadId) : null
    if (!msgId || (!cid && !lid)) return NextResponse.json({ ok: false, error: 'חסר מסמך או כרטיס' }, { status: 400 })
    const r = await saveWaDoc(msgId, cid ? 'clients' : 'leads', (cid ?? lid)!, s.k, new Date())
    return NextResponse.json(r, { status: r.ok ? 200 : 422 })
  }
  if (!b || !b.phone) return NextResponse.json({ ok: false, error: 'חסר מספר' }, { status: 400 })
  const r = await sendWa({ phone: b.phone, leadId: b.leadId ?? null, clientId: b.clientId ?? null, text: b.text, template: b.template ?? null, by: s.k }, new Date())
  return NextResponse.json(r, { status: r.ok || r.status === 'queued' ? 200 : 422 })
}
