/**
 * הודעות בדיקה לוואטסאפ של דן (דן 5/12: "שישלח לי לוואטסאפ טסטים לבדיקות תהליכים").
 * כל הודעה אוטומטית שהמערכת שולחת — בנוסח האמיתי (אותן פונקציות שהשרת שולח איתן), עם נתונים לדוגמה,
 * לנייד של דן בלבד. לא נשלח לשום לקוח, לא נרשם בשום כרטיס, ולא משנה שום משימה.
 * פונקציות טהורות. השרת: GET/POST /api/crm/whatsapp (tests). מסע לקוח ונוסחי הכרטיס — נבנים בדף (הנוסחים שם).
 */
import { ackText as botAck, botStep, DEFAULT_QS, HELP_TEXT, statusText } from './wa-bot'
import { askText } from './wa-docs'
import { ackText as officeAck, collText, eodText, type OfficeItem } from './wa-office'
import { warmCfg, warmText, type WarmCfg } from './wa-warm'

export interface TestMsg { key: string; group: string; label: string; text: string }
export const TEST_NAME = 'ישראל ישראלי'
export const MAX_TESTS = 30
export const MAX_TEXT = 3000

/** הכותרת של כל הודעת בדיקה — שיהיה ברור שזו בדיקה ולא הודעה אמיתית */
export function testWrap(n: number, total: number, t: Pick<TestMsg, 'group' | 'label' | 'text'>): string {
  return '🧪 בדיקה ' + n + '/' + total + ' · ' + t.group + ' — ' + t.label + '\n(ככה זה ייראה אצל הנמען. נשלח רק אליך — לא ללקוח)\n─────────\n' + String(t.text).trim()
}

/** בדיקת הקלט מהדף: מפתח, קבוצה, כותרת ונוסח; עד 30 הודעות, נוסח עד 3,000 תווים */
export function cleanTests(items: unknown): TestMsg[] {
  if (!Array.isArray(items)) return []
  const s = (v: unknown, k: number) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, k)
  const seen = new Set<string>(), out: TestMsg[] = []
  for (const x of items as Record<string, unknown>[]) {
    const t = { key: s(x?.key, 60), group: s(x?.group, 40), label: s(x?.label, 80), text: s(x?.text, MAX_TEXT) }
    if (!t.key || !t.text || seen.has(t.key)) continue
    seen.add(t.key); out.push(t); if (out.length >= MAX_TESTS) break
  }
  return out
}

/** ההודעות שהשרת שולח (הבוט, מנהל המשרד, חימום, מסמכים מהצוות) — עם נתונים לדוגמה */
export function serverTests(todayIso: string, opts: { warm?: Partial<WarmCfg> | null; company?: string; me?: string } = {}): TestMsg[] {
  const d = (k: number) => { const t = new Date(todayIso.slice(0, 10) + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10) }
  const me = opts.me || 'דן', company = opts.company || 'הר-אל פתרונות מימון'
  const eod: OfficeItem[] = [
    { n: 1, kind: 'task', name: TEST_NAME, what: 'תיאום שמאי', date: todayIso.slice(0, 10) },
    { n: 2, kind: 'next', name: 'רונית כהן (בדיקה)', what: 'לשלוח תוכנית לבנק', date: d(-1) }]
  const coll: OfficeItem[] = [
    { n: 1, kind: 'coll', name: TEST_NAME, what: 'יתרת שכר טרחה', amount: 8000, date: d(1) },
    { n: 2, kind: 'coll', name: 'רונית כהן (בדיקה)', what: 'מקדמה', amount: 3500, date: d(3) }]
  const qs = DEFAULT_QS, last = botStep({ step: qs.length - 1, answers: { name: TEST_NAME }, startedAt: todayIso }, '1', todayIso, qs, company).reply
  const W = warmCfg(opts.warm ?? null)
  return [
    { key: 'bot-ack', group: 'הבוט ללקוח', label: 'קיבלנו מסמך — ומה עוד חסר', text: botAck(TEST_NAME, 1, ['דפי עו״ש 3 חודשים', 'צילום ת״ז + ספח']) },
    { key: 'bot-ack-done', group: 'הבוט ללקוח', label: 'קיבלנו — כשלא חסר כלום', text: botAck(TEST_NAME, 2, []) },
    { key: 'bot-lead-start', group: 'הבוט לליד חדש', label: 'פתיחה מחוץ לשעות + שאלה ראשונה', text: botStep(null, null, todayIso, qs, company).reply },
    ...qs.slice(1).map((q, i) => ({ key: 'bot-lead-q' + (i + 2), group: 'הבוט לליד חדש', label: 'שאלה ' + (i + 2), text: botStep({ step: i, answers: {}, startedAt: todayIso }, i === 0 ? TEST_NAME : '1', todayIso, qs, company).reply })),
    { key: 'bot-lead-end', group: 'הבוט לליד חדש', label: 'סיום השאלות', text: last },
    { key: 'staff-ask', group: 'מסמך מאיש צוות', label: '"לאיזה כרטיס לקוח?"', text: askText(1, [{ id: 'a', name: TEST_NAME, phone: '0500000001' }, { id: 'b', name: 'ישראל ישראלי (בדיקה 2)', phone: '0500000002' }]) },
    { key: 'staff-status', group: 'פקודות לצוות', label: '"סטטוס <שם>"', text: statusText({ name: TEST_NAME, stage: 'submitted', status: 'open', nextAction: { text: 'לחכות לתשובת הבנק', date: d(2) }, checklist: [{ label: 'תלושי שכר', status: 'done' }, { label: 'דפי עו״ש', status: 'open' }] }, [{ title: 'לבדוק מול הבנק', due: d(1) }]) },
    { key: 'staff-help', group: 'פקודות לצוות', label: '"עזרה"', text: HELP_TEXT },
    { key: 'office-eod', group: 'מנהל המשרד', label: 'סיכום יום לאיש צוות', text: eodText(me, eod) },
    { key: 'office-ack', group: 'מנהל המשרד', label: 'אישור אחרי תשובה', text: officeAck([{ n: 1, name: TEST_NAME, note: 'הועבר ל-' + d(2).slice(8, 10) + '/' + d(2).slice(5, 7) }, { n: 2, name: 'רונית כהן (בדיקה)', note: 'בוצע' }]) },
    { key: 'office-coll-week', group: 'מנהל המשרד', label: 'גבייה — תחילת שבוע', text: collText('week', coll) },
    { key: 'office-coll-soon', group: 'מנהל המשרד', label: 'גבייה — יומיים לפני', text: collText('soon', coll.slice(0, 1)) },
    ...W.steps.map((st, i) => ({ key: 'warm-' + (i + 1), group: 'חימום לידים', label: 'הודעה ' + (i + 1) + ' (יום ' + st.day + ')', text: warmText(st, TEST_NAME) })),
  ]
}
