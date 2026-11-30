/**
 * Green-API — שליחת וואטסאפ (SPEC §9 שלב 5). רק התחבורה; התור, ה-retry והלוג ב-lib/jobs/outbox.ts.
 * מפתחות בסביבת השרת בלבד (הנחיה 15 — אין סודות ב-DB).
 *
 * הכתובת (דן 30/11): לכל מופע יש שרת משלו — 4 הספרות הראשונות של המזהה: מופע 7107665937 → https://7107.api.greenapi.com.
 * הכתובת הכללית api.green-api.com לא משרתת מופעים חדשים. GREEN_API_HOST גובר (למשל לשרת מדומה בבדיקות).
 */
export interface GreenApiConfig { host: string; idInstance: string; token: string }

export function greenHost(idInstance: string, override?: string): string {
  if (override) return override.replace(/\/+$/, '')
  const p = String(idInstance).replace(/\D/g, '').slice(0, 4)
  return p.length === 4 ? `https://${p}.api.greenapi.com` : 'https://api.green-api.com'
}

export function greenApiConfig(env: Record<string, string | undefined> = process.env): GreenApiConfig | null {
  if (!env.GREEN_API_ID_INSTANCE || !env.GREEN_API_TOKEN) return null
  const idInstance = env.GREEN_API_ID_INSTANCE.trim()
  return { host: greenHost(idInstance, env.GREEN_API_HOST), idInstance, token: env.GREEN_API_TOKEN.trim() }
}

/** 972501234567 / 0501234567 → 972501234567@c.us ; מזהה קבוצה נשאר כמו שהוא. */
export function toChatId(target: string): string {
  if (target.includes('@')) return target
  let d = target.replace(/\D/g, '')
  if (d.startsWith('0')) d = '972' + d.slice(1)
  return `${d}@c.us`
}

const url = (cfg: GreenApiConfig, method: string) => `${cfg.host}/waInstance${cfg.idInstance}/${method}/${cfg.token}`

/** שליחת הודעה אחת. זורק בכשל — ה-retry ב-flushOutbox. מחזיר idMessage (לשידוך סטטוסים: נמסר / נקרא) */
export async function sendWhatsApp(cfg: GreenApiConfig, target: string, message: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const res = await fetchImpl(url(cfg, 'sendMessage'), {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chatId: toChatId(target), message }),
  })
  if (!res.ok) throw new Error(`Green-API ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const data = (await res.json().catch(() => ({}))) as { idMessage?: string }
  return data.idMessage ?? 'sent'
}

/** מצב המופע (authorized = מחובר לטלפון) + המספר המחובר — לבדיקה מהמסך */
export async function greenState(cfg: GreenApiConfig, fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; state: string; phone: string | null; error?: string }> {
  try {
    const r = await fetchImpl(url(cfg, 'getStateInstance'), { signal: AbortSignal.timeout(10000) })
    if (!r.ok) return { ok: false, state: 'error', phone: null, error: `Green-API ${r.status}` + (r.status === 401 || r.status === 403 ? ' — המזהה או הטוקן לא נכונים' : '') }
    const s = (await r.json().catch(() => ({}))) as { stateInstance?: string }
    let phone: string | null = null
    const w = await fetchImpl(url(cfg, 'getWaSettings'), { signal: AbortSignal.timeout(10000) }).catch(() => null)
    if (w?.ok) { const j = (await w.json().catch(() => ({}))) as { phone?: string; wid?: string }; phone = String(j.phone || j.wid || '').replace(/\D/g, '') || null }
    return { ok: s.stateInstance === 'authorized', state: s.stateInstance ?? 'unknown', phone }
  } catch (e) { return { ok: false, state: 'error', phone: null, error: (e as Error).message } }
}

/* ── חיבור אוטומטי (דן 30/11: "שהכל יתחבר אוטומטית"): כתובת ה-webhook וסוגי ההתראות נקבעים מהשרת, בלי להזין ידנית ── */
export const GREEN_HOOK_FLAGS = { incomingWebhook: 'yes', outgoingWebhook: 'yes', outgoingMessageWebhook: 'yes', outgoingAPIMessageWebhook: 'yes', stateWebhook: 'yes' } as const
/** מה צריך לשנות בהגדרות המופע כדי שההודעות יגיעו ל-CRM; null = כבר מחובר */
export function greenHookPatch(cur: Record<string, unknown> | null | undefined, url: string): Record<string, string> | null {
  const c = cur ?? {}, patch: Record<string, string> = {}
  if (String(c.webhookUrl ?? '') !== url) patch.webhookUrl = url
  for (const [k, v] of Object.entries(GREEN_HOOK_FLAGS)) if (String(c[k] ?? '') !== v) patch[k] = v
  return Object.keys(patch).length ? patch : null
}
export async function greenEnsureWebhook(cfg: GreenApiConfig, hookUrl: string, fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; changed: boolean; error?: string }> {
  try {
    const g = await fetchImpl(url(cfg, 'getSettings'), { signal: AbortSignal.timeout(10000) })
    if (!g.ok) return { ok: false, changed: false, error: `getSettings ${g.status}` }
    const patch = greenHookPatch((await g.json().catch(() => ({}))) as Record<string, unknown>, hookUrl)
    if (!patch) return { ok: true, changed: false }
    const r = await fetchImpl(url(cfg, 'setSettings'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch), signal: AbortSignal.timeout(10000) })
    const j = (await r.json().catch(() => ({}))) as { saveSettings?: boolean }
    return r.ok && j.saveSettings !== false ? { ok: true, changed: true } : { ok: false, changed: false, error: `setSettings ${r.status}` }
  } catch (e) { return { ok: false, changed: false, error: (e as Error).message } }
}
