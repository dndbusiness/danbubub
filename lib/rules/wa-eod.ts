/**
 * 🌙 סיכום סוף יום בוואטסאפ (דן 9/12) — פונקציות טהורות: ההגדרות, הנוסח של כל חלק, וקריאת התשובה.
 * "כל יום ב-20:00 · מחולק לחלקים · מסוגנן, נוח לקריאה ולא דחוס · הודעה אחת; אם לא הגבתי 10 דק׳ — עוד אחת; 'המשך' — הבאה מיד, לא מוגבל בזמן ·
 *  ניסים מקבל גם". החלקים: 1 משימות פתוחות · 2 מה בוצע היום · 3 מכירות ושיווק · 4 כספים · 5 תעדוף למחר (עונים בסדר: 1 3 5 8).
 * הנתונים: lib/crm/wa-eod.ts (מהמסד). השליחה: הג'וב wa_eod. tests/wa-eod.test.ts
 */
/* דן 9/12 (2): "הדס — רק סיכום יום תפעול: מה בוצע / לא בוצע וסדר יום ודברים דחופים למחר, בלי שיווק ובלי כספים. ב-17:30 שואל אותה מתי לסכם
   (עד 20:00 הכי מאוחר), והיא עונה; לקראת השעה — תזכורת, ובשעה — ההודעות". opsTo = מי מקבל את הגרסה התפעולית */
export interface EodCfg { on: boolean; time: string; to: string[]; gapMin: number; opsTo: string[]; opsTime: string; opsLatest: string }
const HM = /^([01]\d|2[0-3]):[0-5]\d$/
/** טכני בלבד תמיד — לא מקבלים את הסיכום המלא (שיווק וכספים) */
export const EOD_TECH = ['hadas']
export function eodCfg(s: Partial<EodCfg> | null | undefined): EodCfg {
  const x = s || {}, t = HM.test(String(x.time ?? '')) ? String(x.time) : '20:00'
  /* דן 14/12: הדס — תמיד סגירת יום תפעולית בלבד. גם אם סומנה בסיכום המלא — עוברת לתפעול, לא לכספים */
  const to0 = Array.isArray(x.to) && x.to.length ? x.to.map(String).filter(Boolean) : ['dan', 'nissim'], to = to0.filter((k) => !EOD_TECH.includes(k))
  const opsTo = [...new Set([...(Array.isArray(x.opsTo) ? x.opsTo.map(String) : ['hadas']), ...to0.filter((k) => EOD_TECH.includes(k))])].filter((k) => k && !to.includes(k))
  const opsTime = HM.test(String(x.opsTime ?? '')) ? String(x.opsTime) : '17:30', opsLatest0 = HM.test(String(x.opsLatest ?? '')) ? String(x.opsLatest) : '20:00'
  return { on: x.on !== false, time: t, to, gapMin: Math.min(120, Math.max(1, Math.round(Number(x.gapMin) || 10))), opsTo, opsTime, opsLatest: opsLatest0 < opsTime ? opsTime : opsLatest0 }
}
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))
const toHm = (m: number) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
export const hmMinus = (hm: string, min: number) => toHm(Math.max(0, toMin(hm) - min))
/**
 * "מתי נסכם?" — "עכשיו" / "18:30" / "18" / "6 וחצי" / "בעוד חצי שעה" / "בעוד 40 דק׳". אחרי latest → latest (clamped). עבר → עכשיו. null = לא הבנתי.
 */
export function parseWhen(text: string, nowHm: string, latest: string): { now: true } | { at: string; clamped: boolean } | null {
  const t = String(text ?? '').trim().replace(/[׳']/g, '').replace(/\s+/g, ' ')
  if (/^(עכשיו|כן|יאללה|אפשר עכשיו|now|מיד|בוא|בואו)[!. ]*$/i.test(t)) return { now: true }
  const now = toMin(nowHm), fin = (m: number) => { const L = toMin(latest); if (m <= now) return { now: true as const }; return m > L ? { at: latest, clamped: true } : { at: toHm(m), clamped: false } }
  let m = t.match(/^בעוד\s*(חצי שעה|שעה וחצי|שעה|רבע שעה|שעתיים|(\d{1,3})\s*(דקות|דק|דקה)?)$/)
  if (m) return fin(now + (m[1] === 'חצי שעה' ? 30 : m[1] === 'שעה וחצי' ? 90 : m[1] === 'שעה' ? 60 : m[1] === 'רבע שעה' ? 15 : m[1] === 'שעתיים' ? 120 : Number(m[2])))
  m = t.match(/^(?:ב[-־]?\s*|בשעה\s*)?(\d{1,2})(?:[:.](\d{2}))?(\s*וחצי|\s*ורבע)?$/)
  if (!m) return null
  let h = Number(m[1]), mi = m[2] ? Number(m[2]) : m[3] ? (m[3].includes('וחצי') ? 30 : 15) : 0
  if (h > 23 || mi > 59) return null
  if (h < 12 && h * 60 + mi < now) h += 12
  return fin(h * 60 + mi)
}
export const askWhenText = (label: string, latest: string) => '🌙 *היי ' + label + ', מתחילים לסגור את היום*\n\nמתי נסכם?\n• *עכשיו* — מתחילים\n• או שעה, למשל *18:30* (עד ' + latest + ' הכי מאוחר)\n\n_בלי תשובה — נתחיל בעוד 10 דקות_'
export const whenAck = (w: { at: string; clamped: boolean }) => '👍 נסכם ב-*' + w.at + '*' + (w.clamped ? ' (הכי מאוחר)' : '') + '. אזכיר לך 10 דקות לפני.'
/** משימה שנוספה בסיכום לאיש צוות אחר — הודעה אליו (דן 9/12: "הדס גם יכולה להכניס לנו משימות") */
export const newTaskText = (from: string, text: string) => '📌 *משימה חדשה מ' + from + '* — למחר\n' + text + '\n\n_במערכת ← משימות_'
export const remindText = (at: string) => '⏰ *תזכורת:* ב-' + at + ' סוגרים את היום — עוד 10 דקות. כדאי לסמן במערכת מה בוצע.'

export interface EodPerson { key: string; label: string; open: number; overdue: number; today: number; top: string[] }
export interface EodCampaign { k: string; leads: number; calls: number; effective: number; signed: number }
export interface EodShift { label: string; in: string; out: string | null; hours: number; capped: boolean }
export interface EodFin {
  bank: { amount: number; date: string } | null; signedMonth: { n: number; fee: number }; incomeMonth: number
  exp: number | null; incSure: number | null; incLikely: number | null; endBal: number | null; snapAt: string | null
}
export interface EodTask { n: number; id: string; title: string; due: string | null }
export interface EodData {
  day: string; me: { key: string; label: string }
  people: EodPerson[]
  done: { total: number; byPerson: { label: string; n: number }[] }
  advanced: string[]; submitted: string[]; approved: string[]
  leads: { today: number; byChannel: { k: string; n: number }[]; newUntreated: number }
  calls: { out: number; effective: number }
  campaigns: EodCampaign[]
  signedToday: { name: string; fee: number }[]
  pipeline: { n: number; fee: number }; approvedPipe: { n: number; fee: number }
  shift: EodShift[]
  fin: EodFin
  tasks: EodTask[]; moreTasks: number
  myDone?: string[]; myMissed?: string[]; myAdvanced?: string[]
}

export const MAX_SHIFT_H = 9
/** שעות במשמרת — עד 9 (דן: "שעות עבודה רק 9 שעות, לא יותר מזה") */
export function shiftHours(inAt: string, endAt: string): { hours: number; capped: boolean } {
  const h = Math.max(0, (Date.parse(endAt) - Date.parse(inAt)) / 3600e3)
  return h > MAX_SHIFT_H ? { hours: MAX_SHIFT_H, capped: true } : { hours: Math.round(h * 100) / 100, capped: false }
}

const ils = (v: number) => Math.round(v).toLocaleString('en-US') + ' ₪'
const hhmm = (h: number) => Math.floor(h) + ':' + String(Math.round((h - Math.floor(h)) * 60)).padStart(2, '0')
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) + '%' : '—')
const DOW = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'שבת']
export const dayHead = (day: string) => { const d = new Date(day + 'T12:00:00Z'); return (d.getUTCDay() === 6 ? 'שבת' : 'יום ' + DOW[d.getUTCDay()]) + ' ' + d.getUTCDate() + '/' + (d.getUTCMonth() + 1) }
const list = (rows: string[], max: number) => rows.slice(0, max).map((r) => '• ' + r).join('\n') + (rows.length > max ? '\n_ועוד ' + (rows.length - max) + '_' : '')
export const PARTS = 5
const foot = (i: number, gap: number) => i < PARTS ? '\n\n_↩️ עונים *המשך* לחלק הבא · או שיגיע לבד בעוד ' + gap + ' דק׳_' : ''
const head = (i: number, title: string) => title + '  _(' + i + '/' + PARTS + ')_'

/** חמשת החלקים — כל אחד הודעה נפרדת */
export function eodParts(d: EodData, gapMin = 10): string[] {
  /* 1 — משימות פתוחות: שלי ושל הצוות */
  const ppl = d.people.filter((p) => p.open)
  const p1 = '🌙 *סיכום יום — ' + dayHead(d.day) + '*\n\n' + head(1, '📋 *משימות פתוחות*') + '\n\n' +
    (ppl.length ? ppl.map((p) => '*' + (p.key === d.me.key ? 'שלך' : p.label) + '* — ' + p.open + ' פתוחות' + (p.overdue ? ' · ⚠️ ' + p.overdue + ' באיחור' : '') + (p.today ? ' · ' + p.today + ' להיום' : '') +
      (p.key !== d.me.key && p.top.length ? '\n' + list(p.top, 3) : '')).join('\n\n') : 'אין משימות פתוחות 🎉') +
    (ppl.some((p) => p.key === d.me.key) ? '\n\n_הרשימה המלאה שלך — בחלק 5, לתעדוף למחר_' : '') + foot(1, gapMin)
  /* 2 — מה בוצע היום */
  const p2 = head(2, '✅ *מה בוצע היום*') + '\n\n' +
    '*משימות שבוצעו:* ' + d.done.total + (d.done.byPerson.length ? '\n' + d.done.byPerson.map((x) => x.label + ' ' + x.n).join(' · ') : '') +
    (d.advanced.length ? '\n\n📈 *תיקים שהתקדמו* (' + d.advanced.length + ')\n' + list(d.advanced, 8) : '') +
    (d.submitted.length ? '\n\n📨 *הוגשו לגופים* (' + d.submitted.length + ')\n' + list(d.submitted, 8) : '') +
    (d.approved.length ? '\n\n✔️ *אישורים* (' + d.approved.length + ')\n' + list(d.approved, 8) : '') +
    (!d.done.total && !d.advanced.length && !d.submitted.length && !d.approved.length ? '\n\nלא נרשמה התקדמות היום.' : '') + foot(2, gapMin)
  /* 3 — מכירות ושיווק */
  const sumFee = d.signedToday.reduce((a, x) => a + x.fee, 0)
  const p3 = head(3, '📣 *מכירות ושיווק*') + '\n\n' +
    '*לידים היום:* ' + d.leads.today + (d.leads.byChannel.length ? '\n' + d.leads.byChannel.slice(0, 5).map((x) => x.k + ' ' + x.n).join(' · ') : '') +
    '\n*חדשים שטרם טופלו:* ' + d.leads.newUntreated +
    '\n\n📞 *שיחות היום:* ' + d.calls.out + ' יצאו · ' + d.calls.effective + ' אפקטיביות (' + pct(d.calls.effective, d.calls.out) + ')' +
    (d.campaigns.length ? '\n\n🎯 *לפי קמפיין — מתחילת החודש*\n' + d.campaigns.slice(0, 6).map((c) => '• *' + c.k + '* — ' + c.leads + ' לידים · ' + c.calls + ' שיחות · ' + c.effective + ' אפקטיביות · ' + c.signed + ' חתמו (' + pct(c.signed, c.leads) + ')').join('\n') : '') +
    '\n\n🤝 *נסגרו היום:* ' + d.signedToday.length + (d.signedToday.length ? ' · ' + ils(sumFee) + '\n' + list(d.signedToday.map((x) => x.name + ' — ' + ils(x.fee)), 8) : '') +
    '\n\n🎡 *בגלגל (פוטנציאל):* ' + d.pipeline.n + ' תיקים · ' + ils(d.pipeline.fee) +
    '\n🏁 *עברו אישור עקרוני:* ' + d.approvedPipe.n + ' · ' + ils(d.approvedPipe.fee) +
    '\n\n⏱ *במשמרת היום*' + (d.shift.length ? '\n' + d.shift.map((s) => '• ' + s.label + ' — ' + s.in + '–' + (s.out || 'עדיין במשמרת') + ' · ' + hhmm(s.hours) + ' ש׳' + (s.capped ? ' (מקסימום 9)' : '')).join('\n') : '\nאף אחד לא החתים היום') + foot(3, gapMin)
  /* 4 — כספים */
  const f = d.fin
  const p4 = head(4, '💰 *כספים*') + '\n\n' +
    '🏦 *מצב החשבון:* ' + (f.bank ? ils(f.bank.amount) + ' _(עדכון ' + f.bank.date.slice(8, 10) + '/' + Number(f.bank.date.slice(5, 7)) + ')_' : 'לא עודכן — הגדרות ← יתרת בנק') +
    '\n\n*נחתמו החודש:* ' + f.signedMonth.n + ' עסקאות · ' + ils(f.signedMonth.fee) +
    '\n*נכנס החודש:* ' + ils(f.incomeMonth) +
    '\n\n*עד סוף החודש*' + (f.snapAt ? ' _(צפי נכון ל-' + f.snapAt + ')_' : '') + (f.exp == null ? '\nהצפי מתעדכן כשנכנסים למערכת — היום עוד לא נכנסו, אז אין צפי עדכני' :
      '\n• צפי הוצאות: ' + ils(f.exp) +
      '\n• צפי הכנסות: ' + ils(f.incSure ?? 0) + ' ודאי' + (f.incLikely ? ' · עוד ' + ils(f.incLikely) + ' בפוטנציאל' : '') +
      '\n• סה״כ הכנסות החודש (נכנס + ודאי): ' + ils(f.incomeMonth + (f.incSure ?? 0)) +
      (f.endBal != null ? '\n• *יתרה צפויה בסוף החודש:* ' + ils(f.endBal) + (f.endBal < 0 ? ' ⚠️' : '') : '')) + foot(4, gapMin)
  /* 5 — תעדוף למחר */
  const p5 = head(5, '🗓 *תעדוף למחר — המשימות הפתוחות שלך*') + '\n\n' +
    (d.tasks.length ? d.tasks.map((t) => t.n + ' - ' + t.title).join('\n') + (d.moreTasks ? '\n_ועוד ' + d.moreTasks + ' במערכת_' : '') +
      '\n\n✍️ *שלח את הסדר למחר*, למשל:\n1\n3\n5\n8' +
      '\n\n_לא חובה:_\n`3: קודם לאסוף תלושים` — שלבי ביצוע למשימה 3\n`+ ניסים: להתקשר לכהן` — משימה חדשה (לך או לעובד)' : 'אין לך משימות פתוחות 🎉\n\n_אפשר להוסיף:_ `+ ניסים: להתקשר לכהן`')
  return [p1, p2, p3, p4, p5]
}

/** הגרסה התפעולית (הדס): 2 חלקים — מה בוצע / לא בוצע היום · דיווח וסדר למחר. בלי שיווק ובלי כספים */
export function opsParts(d: EodData, gapMin = 10): string[] {
  const done = d.myDone ?? [], missed = d.myMissed ?? [], adv = d.myAdvanced ?? []
  const f = (i: number) => i < 2 ? '\n\n_↩️ עונים *המשך* לחלק הבא · או שיגיע לבד בעוד ' + gapMin + ' דק׳_' : ''
  const p1 = '🌙 *סגירת יום — ' + d.me.label + ' · ' + dayHead(d.day) + '*  _(1/2)_\n\n' +
    '✅ *מה בוצע היום* (' + done.length + ')' + (done.length ? '\n' + list(done, 12) : '\nעוד לא סומנו משימות כבוצעו היום') +
    (adv.length ? '\n\n📈 *תיקים שקידמת* (' + adv.length + ')\n' + list(adv, 8) : '') +
    '\n\n⏳ *לא נעשה מהיום* (' + missed.length + ')' + (missed.length ? '\n' + list(missed, 12) : '\nהכל בוצע 🎉') + f(1)
  const p2 = '🗓 *סגירת יום — דיווח וסדר למחר*  _(2/2)_\n\n' +
    (d.tasks.length ? d.tasks.map((t) => t.n + ' - ' + t.title).join('\n') + (d.moreTasks ? '\n_ועוד ' + d.moreTasks + ' במערכת_' : '') +
      '\n\n✍️ *מה בוצע:* `3 בוצע`\n*סדר למחר* — המספרים לפי הסדר, למשל:\n1\n4\n2' +
      '\n\n_לא חובה:_\n`2: חסר תלוש מהלקוח` — הערה / שלבי ביצוע\n`+ דן: לאשר את התוכנית של לוי` — משימה לדן / לניסים / לכל אחד בצוות\n`+ להתקשר לבנק` — משימה לעצמך' : 'אין משימות פתוחות 🎉\n\n_אפשר להוסיף:_ `+ להתקשר לבנק`')
  return [p1, p2]
}

/** "המשך" — החלק הבא מיד */
export const isContinue = (t: string) => /^\s*(המשך|הבא|הבאה|תמשיך|המשך בבקשה|עוד|next|continue)\s*[.!👍]*\s*$/i.test(String(t ?? ''))

export interface EodPriority { order: number[]; notes: { n: number; text: string }[]; adds: { who: string | null; text: string }[]; done: number[] }
/**
 * התשובה לחלק 5: מספרים (שורה / פסיק / רווח) = הסדר · "3: טקסט" / "3 - טקסט" = שלבי ביצוע למשימה 3 (והיא בסדר) · "+ ניסים: טקסט" / "+ טקסט" = משימה חדשה.
 * staff: שמות העובדים (תווית → מפתח) לזיהוי "למי". null = זו לא תשובת תעדוף.
 */
export function parsePriority(text: string, count: number, staff: { key: string; label: string }[]): EodPriority | null {
  const lines = String(text ?? '').split(/\n/).map((l) => l.trim()).filter(Boolean); if (!lines.length) return null
  const out: EodPriority = { order: [], notes: [], adds: [], done: [] }, push = (n: number) => { if (n >= 1 && n <= count && !out.order.includes(n)) out.order.push(n) }
  for (const l of lines) {
    if (/^[+➕]/.test(l)) {
      const body = l.replace(/^[+➕]\s*(משימה( חדשה)?\s*[:-]?\s*)?/, '').trim(); if (!body) continue
      const m = body.match(/^(?:ל)?([^:：\-–]{2,20})\s*[:：\-–]\s*(.+)$/), who = m ? staff.find((s) => norm(s.label) === norm(m[1]!) || norm(s.label).split(' ')[0] === norm(m[1]!) || s.key === norm(m[1]!)) : null
      out.adds.push(who ? { who: who.key, text: m![2]!.trim() } : { who: null, text: body }); continue
    }
    const m = l.match(/^(\d{1,3})\s*[-–:.)]?\s*(.*)$/)
    if (m && m[2] && /^(בוצע|בוצעה|בוצעו|נעשה|נעשתה|סיימתי|done|✓|✔️?|v)[.!]*$/i.test(m[2].trim())) { const n = Number(m[1]); if (n < 1 || n > count) return null; if (!out.done.includes(n)) out.done.push(n); continue }
    if (m && m[2] && !/^[\d\s,،.\-–]+$/.test(m[2])) { const n = Number(m[1]); if (n < 1 || n > count) return null; push(n); out.notes.push({ n, text: m[2].trim() }); continue }
    const nums = l.split(/[\s,،.\-–]+/).filter(Boolean); if (!nums.every((x) => /^\d{1,3}$/.test(x))) return null
    for (const x of nums) push(Number(x))
  }
  return out.order.length || out.adds.length || out.done.length ? out : null
}
const norm = (s: string) => String(s ?? '').replace(/[״"׳']/g, '').replace(/^ל(?=\S{2,})/, '').trim().toLowerCase().replace('נסים', 'ניסים')

/** האישור אחרי התעדוף */
export function priorityAck(tasks: EodTask[], p: EodPriority, labels: Record<string, string>, me: string): string {
  const by = new Map(tasks.map((t) => [t.n, t]))
  return (p.done.length ? '✔️ *סומנו כבוצעו*\n' + p.done.map((n) => '• ' + (by.get(n)?.title ?? '')).join('\n') + '\n\n' : '') +
    (p.order.length || !p.done.length ? '✅ *סדר העדיפויות למחר*\n' + (p.order.length ? p.order.map((n, i) => (i + 1) + '. ' + (by.get(n)?.title ?? '')).join('\n') : '—') : '') +
    (p.notes.length ? '\n\n📝 שלבי ביצוע נוספו ל: ' + p.notes.map((x) => x.n).join(', ') : '') +
    (p.adds.length ? '\n\n➕ *משימות חדשות*\n' + p.adds.map((a) => '• ' + (a.who && a.who !== me ? (labels[a.who] || a.who) + ': ' : '') + a.text).join('\n') : '') +
    '\n\n_המשימות האלה למחר, בסדר הזה — ב"היום שלי" במערכת_'
}
