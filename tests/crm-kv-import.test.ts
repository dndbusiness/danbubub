import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** ייבוא מכוורת (דן 30/11) — אותו קוד שרץ בדף. נתונים סינתטיים */
const html = readFileSync('crm/harel-crm.html', 'utf8'), a = html.indexOf('/* ══ ייבוא מכוורת — פונקציות טהורות'), b = html.indexOf('/* END kvImport */')
const K = new Function(html.slice(a, b) + '; return { kvStatusKey, kvPhones, kvWhen, kvOwner, kvKind, kvLeadRows, kvLogIndex, kvPlan };')() as any
const defs = [{ key: 'new', label: 'ליד חדש', base: 'new', alias: ['חדש'] }, { key: 'noanswer', label: 'אין מענה', base: 'noanswer' }, { key: 're_followup', label: 'פולו-אפ', base: 'followup' },
  { key: 're_zoom_set', label: 'נקבעה פגישת זום', base: 'meeting', alias: ['תואמה פגישת זום'] }, { key: 're_notint', label: 'לא מעוניין', base: 'lost', alias: ['לא מעוניין לשמוע'] },
  { key: 're_frontal_no', label: 'התקיימה פגישה פרונטלית — לא ממשיך', base: 'lost' }, { key: 'lost', label: 'לא רלוונטי', base: 'lost' }, { key: 're_disq', label: 'ליד פסול', base: 'invalid' }]
const staff = [{ key: 'dan', label: 'דן', email: 'dan@example.com' }, { key: 'ishay', label: 'ישי', email: 'ishay@example.com' }]
const HDR = ['שם כרטיס', 'שעת שליחה', 'טלפונים', 'סטטוס', 'מקור הגעה', 'מנהל תיק', 'תאריך שינוי סטטוס אחרון']
const LOG = ['תאריך', 'כרטיס', 'עובד', 'פולו', 'תוכן', 'מבצע הפגישה', 'סטטוס הרשמה', 'סטטוס']

describe('פענוח', () => {
  it('סטטוסים: שם, כינוי, "אין מענה N", מיפוי נוסף, לא מוכר = חדש', () => {
    expect(['תואמה פגישת זום', 'לא מעוניין לשמוע', 'אין מענה 3', 'התקיימה פגישה פרונטלית-לא ממשיך', 'רכש כבר נכס', 'אין מענה סופי', 'משהו אחר', ''].map((s) => K.kvStatusKey(s, defs)))
      .toEqual(['re_zoom_set', 're_notint', 'noanswer', 're_frontal_no', 're_notint', 'lost', 'new', 'new'])
  })
  it('טלפונים ותאריכים (שעון ישראל, חורף +2)', () => {
    expect(K.kvPhones('שיחה 0507425416 /// שיחה 972-52-1234567, 541112233')).toEqual(['0507425416', '0521234567', '0541112233'])
    expect([K.kvWhen('30/11/2026 17:42'), K.kvWhen('21/05/24 14:18'), K.kvWhen('')]).toEqual(['2026-11-30T15:42:00.000Z', '2024-05-21T11:18:00.000Z', null])
  })
  it('מנהל תיק לפי המייל; אחרת התווית', () => {
    expect(K.kvOwner('יש יש י Ishay@Example.com שלוחה X', staff)).toEqual({ resp: 'ishay', label: 'ישי' })
    expect(K.kvOwner('אא אא א other@x.com 0523', staff)).toEqual({ resp: null, label: 'אא' })
    expect([K.kvKind([HDR]), K.kvKind([LOG]), K.kvKind([['לידים לפי דפי נחיתה -סה"כ']]), K.kvKind([['x']])]).toEqual(['leads', 'log', 'report', null])
  })
})

describe('תוכנית הייבוא', () => {
  const aoa = [HDR, ['רחל /// 501', '29/11/2026 10:00', '0501111111', 'תואמה פגישת זום', 'קמפיין נכסים', 'יש יש י ishay@example.com', '30/11/2026 09:00'],
    ['משה', '28/11/2026 10:00', '0502222222', 'לא מעוניין', '', '', '29/11/2026 09:00'], ['כפול', '', '0501111111', 'חדש', '', '', ''], ['בלי טלפון', '', '', 'חדש', '', '', ''],
    ['קיים מכוורת', '', '0503333333', 'פולו-אפ', '', '', '30/11/2026 12:00'], ['קיים מהמערכת', '', '0504444444', 'ליד פסול', '', '', '30/11/2026 12:00'], ['', '', '', '', '', '', '']]
  const log = K.kvLogIndex([LOG, ['30/11/26 15:26', 'שיחה 0501111111 /// שיחה 0501111111', 'הדס', '', 'קבענו זום', '', '', ''], ['30/11/26 15:20', 'שיחה 0501111111', '', '', '', '', '', ''],
    ['29/11/26 10:00', 'שיחה 0503333333', 'ישי', '', '', '', '', 'נקבעה פגישה'], ['28/11/26 09:00', 'משה /// משה', 'עדן', '', 'לא מעוניין', '', '', '']])
  const leads = [{ id: 'kv-77', phone: '050-3333333', division: 'realestate', stage: 'new', updatedAt: '2026-11-01T00:00:00Z' },
    { id: 'L9', phone: '0504444444', division: 'realestate', stage: 'meeting', sub: 're_zoom_set', updatedAt: '2026-11-01T00:00:00Z' },
    { id: 'F1', phone: '0502222222', division: 'finance', stage: 'new' }]
  const P = K.kvPlan(K.kvLeadRows(aoa), leads, staff, defs, log, '2026-11-30T20:00:00.000Z')
  it('יומן: רק שורות עם תוכן / פגישה, לפי טלפון', () => {
    expect(log.n).toBe(3); expect(log.byName.get('משה')).toHaveLength(1); expect(log.idx.get('0501111111')).toHaveLength(1); expect(log.idx.get('0503333333')![0].text).toBe('[נקבעה פגישה] ')
  })
  it('חדשים לפי טלפון (ליד של פתרונות באותו טלפון — לא נחשב); כפול ובלי טלפון — לא נכנסים', () => {
    expect(P.create.map((d: any) => [d.id, d.stage, d.sub, d.resp, d.campaign, d.kvLog ? d.kvLog.length : 0])).toEqual([['kv-501', 'meeting', 're_zoom_set', 'ishay', 'קמפיין נכסים', 1], ['kvl-0502222222', 'lost', 're_notint', null, null, 1]])
    expect([P.dup, P.noPhone]).toEqual([1, 1]); expect(P.create[0]).toMatchObject({ name: 'רחל', kaveretId: '501' })
  })
  it('ליד שבא מכוורת — מתעדכן לסטטוס החדש; ליד שנוצר במערכת — רק הסטטוס מכוורת, בלי לשנות שלב', () => {
    const u = Object.fromEntries(P.update)
    expect(u['kv-77']).toMatchObject({ stage: 'followup', sub: 're_followup', kvStatus: 'פולו-אפ' }); expect(u['kv-77'].kvLog).toHaveLength(1)
    expect(u['L9']).toEqual({ kvStatus: 'ליד פסול', kvStatusAt: '2026-11-30T10:00:00.000Z' })
  })
  it('ריצה שנייה על אותו קובץ = 0 שינויים', () => {
    const after = [...leads.map((l) => ({ ...l, ...(Object.fromEntries(P.update)[l.id] || {}) })), ...P.create]
    const P2 = K.kvPlan(K.kvLeadRows(aoa), after, staff, defs, log, '2026-12-01T08:00:00.000Z')
    expect([P2.create.length, P2.update.length, P2.same]).toEqual([0, 0, 4])
  })
})

it('שעת שליחה עתידית (שגיאה בכוורת) → תאריך שינוי הסטטוס', () => {
  const P = K.kvPlan(K.kvLeadRows([HDR, ['x', '09/04/2027 15:05', '0509999999', 'חדש', '', '', '14/07/2026 17:49']]), [], staff, defs, null, '2026-11-30T20:00:00.000Z')
  expect(P.create[0].createdAt).toBe('2026-07-14T14:49:00.000Z')
})
