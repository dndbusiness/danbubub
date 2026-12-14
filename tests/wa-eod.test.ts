import { describe, expect, it } from 'vitest'
import { newTaskText, askWhenText, eodCfg, eodParts, hmMinus, isContinue, opsParts, parsePriority, parseWhen, priorityAck, shiftHours, whenAck, type EodData } from '@/lib/rules/wa-eod'

/* דן 9/12: סיכום סוף יום בוואטסאפ — 5 חלקים, "המשך", תעדוף למחר, עד 9 שעות במשמרת */
const D: EodData = {
  day: '2026-12-09', me: { key: 'dan', label: 'דן' },
  people: [{ key: 'dan', label: 'דן', open: 4, overdue: 1, today: 2, top: ['א ⚠️', 'ב'] }, { key: 'nissim', label: 'ניסים', open: 2, overdue: 0, today: 1, top: ['להתקשר לשמאי — Cohen Ltd'] }, { key: 'hadas', label: 'הדס', open: 0, overdue: 0, today: 0, top: [] }],
  done: { total: 3, byPerson: [{ label: 'ניסים', n: 2 }, { label: 'דן', n: 1 }] },
  advanced: ['כהן — בדיקה ← תוכנית'], submitted: ['לוי ← מוריה'], approved: [],
  leads: { today: 7, byChannel: [{ k: 'אבינועם', n: 4 }, { k: 'פייסבוק נכסים', n: 3 }], newUntreated: 2 },
  calls: { out: 20, effective: 8 },
  campaigns: [{ k: 'נכסים דצמבר', leads: 40, calls: 60, effective: 22, signed: 3 }],
  signedToday: [{ name: 'אבי לוי', fee: 12000 }],
  pipeline: { n: 30, fee: 450000 }, approvedPipe: { n: 6, fee: -1500 },
  shift: [{ label: 'הדס', in: '08:50', out: '19:30', hours: 9, capped: true }, { label: 'רמי', in: '09:05', out: null, hours: 7.5, capped: false }],
  fin: { bank: { amount: 85000, date: '2026-12-08' }, signedMonth: { n: 9, fee: 120000 }, incomeMonth: 64000, exp: 70000, incSure: 30000, incLikely: 25000, endBal: -5000, snapAt: '19:42' },
  tasks: [{ n: 1, id: 't1', title: 'להגיש את יוסי למכלול', due: '2026-12-08' }, { n: 2, id: 't2', title: 'לחזור לכהן', due: '2026-12-09' }, { n: 3, id: 't3', title: 'שמאות לוי', due: null }], moreTasks: 0,
}
describe('🌙 סיכום סוף יום — ההגדרות', () => {
  it('ברירת מחדל: פעיל, 20:00, דן וניסים, 10 דקות בין חלקים', () => {
    expect(eodCfg(null)).toEqual({ on: true, time: '20:00', to: ['dan', 'nissim'], gapMin: 10, opsTo: ['hadas'], opsTime: '17:30', opsLatest: '20:00' })
    expect(eodCfg({ time: '25:00', gapMin: -5 })).toMatchObject({ time: '20:00', gapMin: 1 })
    expect(eodCfg({ on: false }).on).toBe(false)
  })
  it('משמרת — עד 9 שעות, לא יותר', () => {
    expect(shiftHours('2026-12-09T06:50:00Z', '2026-12-09T17:30:00Z')).toEqual({ hours: 9, capped: true })
    expect(shiftHours('2026-12-09T07:00:00Z', '2026-12-09T15:30:00Z')).toEqual({ hours: 8.5, capped: false })
  })
})
describe('🌙 חמשת החלקים', () => {
  const P = eodParts(D)
  it('5 הודעות, כל אחת עם הכותרת והמספר שלה, ו"המשך" בכל אחת חוץ מהאחרונה', () => {
    expect(P).toHaveLength(5)
    expect(P[0]).toMatch(/^🌙 \*סיכום יום — יום ד׳ 9\/12\*/)
    P.forEach((p, i) => expect(p).toContain('(' + (i + 1) + '/5)'))
    P.slice(0, 4).forEach((p) => expect(p).toContain('עונים *המשך* לחלק הבא · או שיגיע לבד בעוד 10 דק׳'))
    expect(P[4]).not.toContain('*המשך*')
  })
  it('1 — משימות פתוחות: שלך ושל הצוות (בלי מי שאין לו), עם באיחור', () => {
    expect(P[0]).toContain('*שלך* — 4 פתוחות · ⚠️ 1 באיחור · 2 להיום')
    expect(P[0]).toContain('*ניסים* — 2 פתוחות · 1 להיום\n• להתקשר לשמאי — Cohen Ltd')
    expect(P[0]).not.toContain('הדס')
  })
  it('2 — מה בוצע: משימות לפי אחראי, תיקים שהתקדמו, הגשות', () => {
    expect(P[1]).toContain('*משימות שבוצעו:* 3\nניסים 2 · דן 1')
    expect(P[1]).toContain('• כהן — בדיקה ← תוכנית'); expect(P[1]).toContain('📨 *הוגשו לגופים* (1)\n• לוי ← מוריה')
  })
  it('3 — מכירות ושיווק: לידים, שיחות ואפקטיביות, קמפיין, נסגרו, גלגל, אישור עקרוני, משמרת עד 9', () => {
    expect(P[2]).toContain('*לידים היום:* 7\nאבינועם 4 · פייסבוק נכסים 3')
    expect(P[2]).toContain('*חדשים שטרם טופלו:* 2')
    expect(P[2]).toContain('📞 *שיחות היום:* 20 יצאו · 8 אפקטיביות (40%)')
    expect(P[2]).toContain('• *נכסים דצמבר* — 40 לידים · 60 שיחות · 22 אפקטיביות · 3 חתמו (8%)')
    expect(P[2]).toContain('🤝 *נסגרו היום:* 1 · 12,000 ₪\n• אבי לוי — 12,000 ₪')
    expect(P[2]).toContain('🎡 *בגלגל (פוטנציאל):* 30 תיקים · 450,000 ₪')
    expect(P[2]).toContain('🏁 *עברו אישור עקרוני:* 6 · -1,500 ₪')
    expect(P[2]).toContain('• הדס — 08:50–19:30 · 9:00 ש׳ (מקסימום 9)'); expect(P[2]).toContain('• רמי — 09:05–עדיין במשמרת · 7:30 ש׳')
  })
  it('4 — כספים: מצב החשבון, נחתמו, נכנס, צפי עד סוף החודש', () => {
    expect(P[3]).toContain('🏦 *מצב החשבון:* 85,000 ₪ _(עדכון 08/12)_')
    expect(P[3]).toContain('*נחתמו החודש:* 9 עסקאות · 120,000 ₪'); expect(P[3]).toContain('*נכנס החודש:* 64,000 ₪')
    expect(P[3]).toContain('• צפי הוצאות: 70,000 ₪'); expect(P[3]).toContain('• צפי הכנסות: 30,000 ₪ ודאי · עוד 25,000 ₪ בפוטנציאל')
    expect(P[3]).toContain('• *יתרה צפויה בסוף החודש:* -5,000 ₪ ⚠️'); expect(P[3]).toContain('_(צפי נכון ל-19:42)_')
    expect(eodParts({ ...D, fin: { ...D.fin, exp: null, incSure: null, incLikely: null, endBal: null, snapAt: null } })[3]).toContain('היום עוד לא נכנסו')
  })
  it('5 — תעדוף: "1 - להגיש את יוסי למכלול" + איך לענות', () => {
    expect(P[4]).toContain('1 - להגיש את יוסי למכלול\n2 - לחזור לכהן\n3 - שמאות לוי')
    expect(P[4]).toContain('✍️ *שלח את הסדר למחר*, למשל:\n1\n3\n5\n8')
  })
  it('לא דחוס: שורה ריקה בין קבוצות, אין שורה ארוכה מ-160 תווים', () => {
    for (const p of P) { expect(p).toContain('\n\n'); for (const l of p.split('\n')) expect(l.length).toBeLessThanOrEqual(160) }
  })
})
describe('🌙 התשובה', () => {
  const staff = [{ key: 'dan', label: 'דן' }, { key: 'nissim', label: 'ניסים' }, { key: 'hadas', label: 'הדס' }]
  it('"המשך" ודומיו', () => {
    for (const t of ['המשך', 'המשך!', 'הבא', 'next', ' תמשיך ']) expect(isContinue(t), t).toBe(true)
    for (const t of ['1 3 5', 'המשך לטפל בכהן']) expect(isContinue(t), t).toBe(false)
  })
  it('הסדר: שורה לכל מספר, "1-", פסיקים, רווחים', () => {
    expect(parsePriority('1-\n3\n5\n8', 8, staff)!.order).toEqual([1, 3, 5, 8])
    expect(parsePriority('2, 1 3', 3, staff)!.order).toEqual([2, 1, 3])
    expect(parsePriority('3 3 1', 3, staff)!.order).toEqual([3, 1])
  })
  it('שלבי ביצוע + משימה חדשה לי או לעובד', () => {
    const p = parsePriority('2\n1: קודם לאסוף תלושים\n+ ניסים: להתקשר לכהן\n+ לשלוח הצעה ללוי\n+ לנסים: שמאות', 3, staff)!
    expect(p.order).toEqual([2, 1]); expect(p.notes).toEqual([{ n: 1, text: 'קודם לאסוף תלושים' }])
    expect(p.done).toEqual([]); expect(p.adds).toEqual([{ who: 'nissim', text: 'להתקשר לכהן' }, { who: null, text: 'לשלוח הצעה ללוי' }, { who: 'nissim', text: 'שמאות' }])
  })
  it('לא תעדוף: טקסט חופשי / מספר שאין', () => {
    expect(parsePriority('תודה', 3, staff)).toBe(null)
    expect(parsePriority('9', 3, staff)).toBe(null)
    expect(parsePriority('4: משהו', 3, staff)).toBe(null)
  })
  it('האישור', () => {
    const t = priorityAck(D.tasks, { order: [2, 1], notes: [{ n: 1, text: 'x' }], adds: [{ who: 'nissim', text: 'להתקשר' }], done: [] }, { nissim: 'ניסים' }, 'dan')
    expect(t).toBe('✅ *סדר העדיפויות למחר*\n1. לחזור לכהן\n2. להגיש את יוסי למכלול\n\n📝 שלבי ביצוע נוספו ל: 1\n\n➕ *משימות חדשות*\n• ניסים: להתקשר\n\n_המשימות האלה למחר, בסדר הזה — ב"היום שלי" במערכת_')
  })
})

/* דן 9/12 (2): הדס — סגירת יום תפעולית, שואל מתי לסכם (עד 20:00) */
describe('🛠 סגירת יום תפעולית', () => {
  it('ההגדרות: הדס, 17:30, עד 20:00; מי שמקבל את המלא לא מקבל גם את התפעולי', () => {
    expect(eodCfg(null)).toMatchObject({ opsTo: ['hadas'], opsTime: '17:30', opsLatest: '20:00' })
    expect(eodCfg({ to: ['dan', 'avi'], opsTo: ['avi'] }).opsTo).toEqual([])
    /* דן 14/12: הדס — תמיד תפעולית, גם אם סומנה בסיכום המלא */
    expect(eodCfg({ to: ['dan', 'hadas'] })).toMatchObject({ to: ['dan'], opsTo: ['hadas'] })
    expect(eodCfg({ opsTime: '18:00', opsLatest: '17:00' }).opsLatest).toBe('18:00')
  })
  it('"מתי נסכם?" — עכשיו / שעה / "6 וחצי" / "בעוד חצי שעה"; אחרי 20:00 → 20:00', () => {
    expect(parseWhen('עכשיו', '17:30', '20:00')).toEqual({ now: true })
    expect(parseWhen('18:30', '17:30', '20:00')).toEqual({ at: '18:30', clamped: false })
    expect(parseWhen('ב-19', '17:30', '20:00')).toEqual({ at: '19:00', clamped: false })
    expect(parseWhen('6 וחצי', '17:30', '20:00')).toEqual({ at: '18:30', clamped: false })
    expect(parseWhen('בעוד חצי שעה', '17:30', '20:00')).toEqual({ at: '18:00', clamped: false })
    expect(parseWhen('בעוד 40 דקות', '17:35', '20:00')).toEqual({ at: '18:15', clamped: false })
    expect(parseWhen('21:00', '17:30', '20:00')).toEqual({ at: '20:00', clamped: true })
    expect(parseWhen('17:00', '17:30', '20:00')).toEqual({ now: true })
    expect(parseWhen('מה?', '17:30', '20:00')).toBe(null)
    expect(hmMinus('18:30', 10)).toBe('18:20')
    expect(askWhenText('הדס', '20:00')).toContain('עד 20:00 הכי מאוחר'); expect(whenAck({ at: '20:00', clamped: true })).toBe('👍 נסכם ב-*20:00* (הכי מאוחר). אזכיר לך 10 דקות לפני.')
  })
  it('2 חלקים: מה בוצע / לא נעשה · דיווח וסדר — בלי שיווק ובלי כספים', () => {
    const P = opsParts({ ...D, me: { key: 'hadas', label: 'הדס' }, myDone: ['הגשה למכלול — כהן'], myMissed: ['לשלוח תלושים — לוי ⚠️'], myAdvanced: ['כהן — תוכנית ← הגשה'] })
    expect(P).toHaveLength(2)
    expect(P[0]).toContain('🌙 *סגירת יום — הדס · יום ד׳ 9/12*  _(1/2)_'); expect(P[0]).toContain('✅ *מה בוצע היום* (1)\n• הגשה למכלול — כהן')
    expect(P[0]).toContain('⏳ *לא נעשה מהיום* (1)\n• לשלוח תלושים — לוי ⚠️'); expect(P[0]).toContain('📈 *תיקים שקידמת* (1)')
    expect(P[1]).toContain('1 - להגיש את יוסי למכלול'); expect(P[1]).toContain('`3 בוצע`'); expect(P[1]).toContain('`+ דן: לאשר את התוכנית של לוי` — משימה לדן / לניסים / לכל אחד בצוות')
    for (const p of P) { expect(p).not.toMatch(/לידים|קמפיין|כספים|₪|מצב החשבון|בגלגל/) }
  })
  it('דיווח: "3 בוצע" = בוצע (לא בסדר), ואז הסדר', () => {
    const p = parsePriority('3 בוצע\n1 ✓\n2\n4', 4, [])!
    expect(p.done).toEqual([3, 1]); expect(p.order).toEqual([2, 4]); expect(p.notes).toEqual([])
    const ack = priorityAck(D.tasks, { order: [2], notes: [], adds: [], done: [3] }, {}, 'hadas')
    expect(ack.startsWith('✔️ *סומנו כבוצעו*\n• שמאות לוי\n\n✅ *סדר העדיפויות למחר*\n1. לחזור לכהן')).toBe(true)
  })
})

describe('📌 משימה מאיש צוות לאחר', () => {
  it('"+ דן: …" מהדס → משימה לדן; ההודעה אליו', () => {
    expect(parsePriority('+ דן: לאשר תוכנית ללוי', 2, [{ key: 'dan', label: 'דן' }, { key: 'hadas', label: 'הדס' }])!.adds).toEqual([{ who: 'dan', text: 'לאשר תוכנית ללוי' }])
    expect(newTaskText('הדס', 'לאשר תוכנית ללוי')).toBe('📌 *משימה חדשה מהדס* — למחר\nלאשר תוכנית ללוי\n\n_במערכת ← משימות_')
  })
})
