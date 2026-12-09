/**
 * 🌙 סיכום סוף יום בוואטסאפ (דן 9/12) — פונקציות טהורות: ההגדרות, הנוסח של כל חלק, וקריאת התשובה.
 * "כל יום ב-20:00 · מחולק לחלקים · מסוגנן, נוח לקריאה ולא דחוס · הודעה אחת; אם לא הגבתי 10 דק׳ — עוד אחת; 'המשך' — הבאה מיד, לא מוגבל בזמן ·
 *  ניסים מקבל גם". החלקים: 1 משימות פתוחות · 2 מה בוצע היום · 3 מכירות ושיווק · 4 כספים · 5 תעדוף למחר (עונים בסדר: 1 3 5 8).
 * הנתונים: lib/crm/wa-eod.ts (מהמסד). השליחה: הג'וב wa_eod. tests/wa-eod.test.ts
 */
export interface EodCfg { on: boolean; time: string; to: string[]; gapMin: number }
export function eodCfg(s: Partial<EodCfg> | null | undefined): EodCfg {
  const x = s || {}, t = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(x.time ?? '')) ? String(x.time) : '20:00'
  const to = Array.isArray(x.to) && x.to.length ? x.to.map(String).filter(Boolean) : ['dan', 'nissim']
  return { on: x.on !== false, time: t, to, gapMin: Math.min(120, Math.max(1, Math.round(Number(x.gapMin) || 10))) }
}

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

/** "המשך" — החלק הבא מיד */
export const isContinue = (t: string) => /^\s*(המשך|הבא|הבאה|תמשיך|המשך בבקשה|עוד|next|continue)\s*[.!👍]*\s*$/i.test(String(t ?? ''))

export interface EodPriority { order: number[]; notes: { n: number; text: string }[]; adds: { who: string | null; text: string }[] }
/**
 * התשובה לחלק 5: מספרים (שורה / פסיק / רווח) = הסדר · "3: טקסט" / "3 - טקסט" = שלבי ביצוע למשימה 3 (והיא בסדר) · "+ ניסים: טקסט" / "+ טקסט" = משימה חדשה.
 * staff: שמות העובדים (תווית → מפתח) לזיהוי "למי". null = זו לא תשובת תעדוף.
 */
export function parsePriority(text: string, count: number, staff: { key: string; label: string }[]): EodPriority | null {
  const lines = String(text ?? '').split(/\n/).map((l) => l.trim()).filter(Boolean); if (!lines.length) return null
  const out: EodPriority = { order: [], notes: [], adds: [] }, push = (n: number) => { if (n >= 1 && n <= count && !out.order.includes(n)) out.order.push(n) }
  for (const l of lines) {
    if (/^[+➕]/.test(l)) {
      const body = l.replace(/^[+➕]\s*(משימה( חדשה)?\s*[:-]?\s*)?/, '').trim(); if (!body) continue
      const m = body.match(/^(?:ל)?([^:：\-–]{2,20})\s*[:：\-–]\s*(.+)$/), who = m ? staff.find((s) => norm(s.label) === norm(m[1]!) || norm(s.label).split(' ')[0] === norm(m[1]!) || s.key === norm(m[1]!)) : null
      out.adds.push(who ? { who: who.key, text: m![2]!.trim() } : { who: null, text: body }); continue
    }
    const m = l.match(/^(\d{1,3})\s*[-–:.)]?\s*(.*)$/)
    if (m && m[2] && !/^[\d\s,،.\-–]+$/.test(m[2])) { const n = Number(m[1]); if (n < 1 || n > count) return null; push(n); out.notes.push({ n, text: m[2].trim() }); continue }
    const nums = l.split(/[\s,،.\-–]+/).filter(Boolean); if (!nums.every((x) => /^\d{1,3}$/.test(x))) return null
    for (const x of nums) push(Number(x))
  }
  return out.order.length || out.adds.length ? out : null
}
const norm = (s: string) => String(s ?? '').replace(/[״"׳']/g, '').replace(/^ל(?=\S{2,})/, '').trim().toLowerCase().replace('נסים', 'ניסים')

/** האישור אחרי התעדוף */
export function priorityAck(tasks: EodTask[], p: EodPriority, labels: Record<string, string>, me: string): string {
  const by = new Map(tasks.map((t) => [t.n, t]))
  return '✅ *סדר העדיפויות למחר*\n' + (p.order.length ? p.order.map((n, i) => (i + 1) + '. ' + (by.get(n)?.title ?? '')).join('\n') : '—') +
    (p.notes.length ? '\n\n📝 שלבי ביצוע נוספו ל: ' + p.notes.map((x) => x.n).join(', ') : '') +
    (p.adds.length ? '\n\n➕ *משימות חדשות*\n' + p.adds.map((a) => '• ' + (a.who && a.who !== me ? (labels[a.who] || a.who) + ': ' : '') + a.text).join('\n') : '') +
    '\n\n_המשימות האלה למחר, בסדר הזה — ב"היום שלי" במערכת_'
}
