import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

/** סיווג פנימי של לידים (דן 7/12) — אותו קוד שרץ במסך. */
const html = readFileSync('crm/harel-crm.html', 'utf8')
const a = html.indexOf('/* ══ סיווג פנימי של לידים — פונקציות טהורות'), b = html.indexOf('/* ══ סוף סיווג פנימי של לידים ══ */')
const { leadGrade } = new Function(html.slice(a, b) + '; return { leadGrade };')() as any
const base = { avinoam: false, amount: 200000, property: true, car: false, credits: 3, negatives: [] as string[], wantsLoan: true }

describe('A / B / C', () => {
  it('A: מעל 150K + נכס + ריבוי אשראים — גם עם הוצל״פ ושיקים חוזרים', () => {
    expect(leadGrade(base).g).toBe('A')
    expect(leadGrade({ ...base, negatives: ['הוצל״פ', 'עיקולים', 'חזרות שיקים / הוראות קבע'] }).g).toBe('A')
  })
  it('לא A: 150,000 בדיוק · בלי נכס · אשראי אחד', () => {
    expect(leadGrade({ ...base, amount: 150000 }).g).toBe('B')
    expect(leadGrade({ ...base, property: false, car: true }).g).toBe('B')
    expect(leadGrade({ ...base, credits: 1 }).g).toBe('B')
  })
  it('B: תקין + נכס או רכב + רוצה הלוואה', () => {
    expect(leadGrade({ ...base, amount: 80000, credits: 0 }).g).toBe('B')
    expect(leadGrade({ ...base, amount: 50000, property: false, car: true, credits: 0 }).g).toBe('B')
  })
  it('C: עם הוצל״פ (ולא A) · בלי נכס ובלי רכב · לא רוצה הלוואה · לא ידוע אם תקין', () => {
    expect(leadGrade({ ...base, amount: 80000, negatives: ['הוצל״פ'] }).g).toBe('C')
    expect(leadGrade({ ...base, amount: 80000, property: false, car: false }).g).toBe('C')
    expect(leadGrade({ ...base, amount: 80000, wantsLoan: false }).g).toBe('C')
    expect(leadGrade({ ...base, amount: 80000, negatives: null }).g).toBe('C')
  })
})

describe('אבינועם ראשונים, ומה חסר', () => {
  it('אבינועם — עדיפות 0, לפני כל A; אחריהם A=1, B=2, C=3', () => {
    expect(leadGrade({ ...base, avinoam: true, amount: 1000, property: false, car: false })).toMatchObject({ g: 'A', pri: 0, avinoam: true }) /* דן 8/12: אבינועם תמיד A */
    expect(leadGrade({ avinoam: true, amount: null, property: null, car: null, credits: null, negatives: null, wantsLoan: false }).g).toBe('A')
    expect([leadGrade(base).pri, leadGrade({ ...base, amount: 80000 }).pri, leadGrade({ ...base, property: false, car: false }).pri]).toEqual([1, 2, 3])
  })
  it('חסר לסיווג: מה שלא ידוע; הסיבות בעברית', () => {
    const r = leadGrade({ avinoam: false, amount: null, property: null, car: null, credits: null, negatives: null, wantsLoan: true })
    expect(r.g).toBe('C'); expect(r.miss).toEqual(['סכום מבוקש', 'נכס / רכב', 'אשראים קיימים', 'הוצל״פ / עיקולים / שיקים'])
    expect(leadGrade(base).why).toEqual(['סכום 200,000 (מעל 150K)', 'יש נכס', 'ריבוי אשראים (3)', 'תקין — בלי הוצל״פ / עיקולים / חזרות'])
  })
})

describe('🔥 עבר חימום וואטסאפ (דן 8/12: "ליד שאמר כן — לקטגוריה ליד A")', () => {
  it('ענה "כן" → A, גם בלי שאר הנתונים', () => {
    const r = leadGrade({ avinoam: false, amount: null, property: null, car: null, credits: null, negatives: null, wantsLoan: false, waHot: true })
    expect(r.g).toBe('A'); expect(r.hot).toBe(true); expect(r.pri).toBe(1); expect(r.why.join(' ')).toContain('ענה "כן" לחימום בוואטסאפ')
  })
})
