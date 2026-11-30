import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { askText, docFileName, isDoc, localPhone, matchClients, pickChoice, staffOf } from '@/lib/rules/wa-docs'

/** מסמכים בוואטסאפ → כרטיס הלקוח ודרייב (דן 30/11) */
const C = [
  { id: 'c1', name: 'ישראל כהן', phone: '050-1234567' },
  { id: 'c2', name: 'רחל כהן', phone: '052-7654321', spousePhone: '054-1112233' },
  { id: 'c3', name: 'David Levi', phone: '0539998877' },
  { id: 'c4', name: 'ישראל כהן הישן', phone: '0501111111', deletedAt: '2026-01-01' },
  { id: 'c5', name: 'משה כהנא', phone: '0501231231', status: 'cancelled' },
]

describe('זיהוי הלקוח מהכיתוב', () => {
  it('שם מלא / חלקי, טלפון, טלפון בן הזוג; מחוקים ומבוטלים — לא', () => {
    expect(matchClients(C, 'ישראל כהן').map((c) => c.id)).toEqual(['c1'])
    expect(matchClients(C, 'כהן').map((c) => c.id)).toEqual(['c1', 'c2'])
    expect(matchClients(C, 'תלוש של ישראל כהן').map((c) => c.id)).toEqual(['c1'])
    expect(matchClients(C, '+972-50-123-4567').map((c) => c.id)).toEqual(['c1'])
    expect(matchClients(C, '0541112233').map((c) => c.id)).toEqual(['c2'])
    expect(matchClients(C, 'david').map((c) => c.id)).toEqual(['c3'])
    expect(matchClients(C, 'משה כהנא')).toEqual([])
    expect(matchClients(C, 'א')).toEqual([])
    expect(matchClients(C, 'תלוש שכר')).toEqual([])
  })
  it('בחירה מרשימה ממוספרת', () => {
    expect(pickChoice('2', ['c1', 'c2'])).toBe('c2')
    expect(pickChoice(' 1. ', ['c1', 'c2'])).toBe('c1')
    expect([pickChoice('3', ['c1', 'c2']), pickChoice('0', ['c1']), pickChoice('כהן', ['c1'])]).toEqual([null, null, null])
  })
})

describe('מי שולח', () => {
  const S = { ownerPhone: '050-2258371', notifyPhones: { hadas: '052-0000001', nissim: '' }, users: [{ username: 'Nissim', resp: 'nissim', label: 'ניסים', phone: '+972 53 000 0002' }, { username: 'old', phone: '0530000003', deletedAt: 'x' }] }
  it('דן לפי הנייד שלו, הדס לפי טלפון ההתראות, ניסים לפי המשתמש; אחר — לא צוות', () => {
    expect(staffOf(S, '972502258371')).toEqual({ key: 'dan', label: 'דן' })
    expect(staffOf(S, '0520000001')).toEqual({ key: 'hadas', label: 'הדס' })
    expect(staffOf(S, '972530000002')).toEqual({ key: 'nissim', label: 'ניסים' })
    expect([staffOf(S, '0530000003'), staffOf(S, '0501234567'), staffOf(null, '0502258371'), staffOf(S, '')]).toEqual([null, null, null, null])
    expect(localPhone('+972-50-225-8371')).toBe('0502258371')
  })
})

describe('שם הקובץ בדרייב', () => {
  it('<לקוח> — <כיתוב / שם הקובץ / סוג> — תאריך ושעה בישראל.<סיומת>', () => {
    expect(docFileName('ישראל כהן', { type: 'image', text: 'תלוש 10/2026', media: { mime: 'image/jpeg', caption: 'תלוש 10/2026' } }, '2026-11-30T08:05:00Z')).toBe('ישראל כהן — תלוש 10 2026 — 2026-11-30 10.05.jpg')
    expect(docFileName('ישראל כהן', { type: 'document', text: '', media: { filename: 'Bank Statement.PDF', mime: 'application/pdf' } }, '2026-07-01T21:30:00Z')).toBe('ישראל כהן — Bank Statement — 2026-07-02 00.30.pdf')
    expect(docFileName('רחל', { type: 'image', text: '', media: { filename: '3EB0C4.jpg', mime: 'image/jpeg' } }, '2026-11-30T08:05:00Z')).toBe('רחל — תמונה — 2026-11-30 10.05.jpg')
    expect(docFileName('', { type: 'audio', text: '', media: { mime: 'audio/ogg; codecs=opus' } }, '2026-11-30T08:05:00Z')).toBe('לקוח — הקלטה — 2026-11-30 10.05.ogg')
  })
  it('מה נחשב מסמך', () => {
    expect([isDoc({ type: 'image', media: { url: 'https://x' } }), isDoc({ type: 'document', media: { url: 'https://x' } }), isDoc({ type: 'sticker', media: { url: 'https://x' } }), isDoc({ type: 'text', media: null }), isDoc({ type: 'image', media: {} })]).toEqual([true, true, false, false, false])
  })
  it('השאלה לאיש הצוות', () => {
    expect(askText(1, [])).toContain('לאיזה כרטיס לקוח לשייך את המסמך?')
    expect(askText(3, [], 'לוי')).toBe('לא מצאתי לקוח "לוי". לאיזה כרטיס לקוח לשייך את 3 המסמכים? שלח שם או טלפון של הלקוח. "ביטול" — להשאיר בתיבת הוואטסאפ.')
    expect(askText(2, [C[0]!, C[1]!], 'כהן').split('\n').slice(0, 3)).toEqual(['מצאתי כמה לקוחות ל"כהן"', '1. ישראל כהן · 0501234567', '2. רחל כהן · 0527654321'])
  })
})

describe('עדכונים לבעלים בוואטסאפ — המייל בטקסט', () => {
  const html = readFileSync('crm/harel-crm.html', 'utf8'), a = html.indexOf('function mailToWa('), b = html.indexOf('/* END mailToWa */')
  const mailToWa = new Function(html.slice(a, b) + '; return mailToWa;')() as (s: string, h: string, max?: number) => string
  it('כותרת מודגשת, פסקאות ושורות טבלה, בלי HTML', () => {
    const h = '<div dir="rtl"><h2>סיכום יום — דן</h2><div>הר-אל · 30/11</div><p>נסגרו 2 תיקים &amp; 1 ליד</p><table><tr><th>לקוח</th><th>סכום</th></tr><tr><td>כהן</td><td>₪1,200</td></tr></table></div>'
    expect(mailToWa('[הר-אל] סיכום יום — דן', h)).toBe('*סיכום יום — דן*\nהר-אל · 30/11\nנסגרו 2 תיקים & 1 ליד\nלקוח · סכום\nכהן · ₪1,200')
    expect(mailToWa('x', '<p>' + 'א'.repeat(50) + '</p>', 20)).toHaveLength(20)
  })
})

describe('וואטסאפ ללקוח מהכרטיס — נוסחים', () => {
  const html = readFileSync('crm/harel-crm.html', 'utf8'), a = html.indexOf('const WA_QUICK = ['), b = html.indexOf('/* END waFill */')
  const M = new Function(html.slice(a, b) + '; return { WA_QUICK, waFill, waToTemplate };')() as { WA_QUICK: { key: string; text: string }[]; waFill: (t: string, v: Record<string, string>) => string; waToTemplate: (t: string, v: Record<string, string>) => string }
  const V = { 'שם': 'ישראל', 'שם מלא': 'ישראל כהן', 'אני': 'הדס', 'שלב': 'הגשה לבנקים', 'יתרה': '', 'משימה': '', 'מסמכים': '' }
  it('ממלא את המשתנים; משתנה בלי ערך נשאר גלוי', () => {
    expect(M.waFill(M.WA_QUICK.find((q) => q.key === 'status')!.text, V)).toBe('שלום ישראל,\nעדכון קצר: התיק שלך נמצא כעת בשלב "הגשה לבנקים". נעדכן בכל התקדמות.')
    expect(M.waFill(M.WA_QUICK.find((q) => q.key === 'pay')!.text, V)).toContain('{יתרה}')
    expect(M.waFill(M.WA_QUICK.find((q) => q.key === 'remind')!.text, V)).toBe('שלום ישראל,\nתזכורת קטנה.\nנשמח לעדכון 🙏')
  })
  it('נוסח קבוע מהודעה: השם חוזר להיות משתנה', () => {
    expect(M.waToTemplate('שלום ישראל, ישראל כהן — האישור העקרוני התקבל ', V)).toBe('שלום {שם}, {שם מלא} — האישור העקרוני התקבל')
  })
})
