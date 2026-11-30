import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

/** חלוקת הר-אל פתרונות לפי חודש (דן 22/11) — אותו קוד שרץ במסך. נתונים סינתטיים. */
const html = readFileSync('crm/harel-crm.html', 'utf8')
const a = html.indexOf('/* ══ חלוקת הר-אל פתרונות לפי חודש'), b = html.indexOf('/* ══ סוף חלוקת הר-אל פתרונות — פונקציות טהורות ══ */')
const F = new Function(html.slice(a, b) + '; return { finSplitAt, finSplitShare };')() as any
const L = [{ from: '2026-12', nissimPct: 1 / 3, exclude: ['אביב'] }], RE = ['יונס', 'אביב', 'דן']

describe('ניסים 33% מ-12/2026, בלי רטרו', () => {
  it('11/2026 — ההגדרה הקודמת; 12/2026 והלאה — שליש', () => {
    expect(F.finSplitAt(L, '2026-11')).toBeNull()
    expect(F.finSplitAt(L, '2026-12').nissimPct).toBeCloseTo(1 / 3)
    expect(F.finSplitAt(L, '2027-03').nissimPct).toBeCloseTo(1 / 3)
  })
  it('לפני: 50% לשלושת שותפי הנדל״ן (כמו קודם)', () => {
    expect(F.finSplitShare(30000, null, RE, 0.5, 0.5)).toEqual({ nissimPct: 0.5, who: null, group: 15000, each: 5000 })
  })
  it('אחרי: ניסים, דן ויונס — שליש כל אחד; אביב לא בחלוקה', () => {
    const r = F.finSplitShare(30000, F.finSplitAt(L, '2026-12'), RE, 0.5, 0.5)
    expect(r.who).toEqual(['יונס', 'דן']); expect(r.group).toBe(20000); expect(r.each).toBe(10000)
  })
  it('הפסד מתחלק באותה צורה', () => {
    expect(F.finSplitShare(-9000, F.finSplitAt(L, '2026-12'), RE, 0.5, 0.5).each).toBe(-3000)
  })
})

describe('הלוואות והתחייבויות קודמות — על דן ויונס בלבד (דן 22/11)', () => {
  it('הלוואה 3,000 בדצמבר: הרווח אחרי ההלוואה 27,000 — ניסים עדיין מקבל שליש מ-30,000; דן ויונס סופגים את ההלוואה', () => {
    const r = F.finSplitShare(27000, F.finSplitAt(L, '2026-12'), RE, 0.5, 0.5, 3000)
    expect(r.group).toBe(17000); expect(r.each).toBe(8500)
    expect(30000 / 3 + r.group + 3000).toBeCloseTo(30000)
  })
  it('לפני 12/2026 — אין השפעה (המבנה הישן)', () => {
    expect(F.finSplitShare(27000, null, RE, 0.5, 0.5, 3000).each).toBe(4500)
  })
})

describe('דן 30/11: תיק שנחתם עד 30/11 — במודל הקודם גם כשהכסף נכנס בדצמבר; ההוצאות מהטוטאל', () => {
  const M = new Function(html.slice(a, b) + '; return { finSplitAt, finMixPct, finSplitMix };')() as any
  const X = M.finSplitAt(L, '2026-12')
  it('אחוז ניסים משוקלל לפי חלק ההכנסה: רק ישן = 50%, רק חדש = שליש, חצי-חצי = 41.67%', () => {
    expect(M.finMixPct(10000, 0, 0.5, 1 / 3)).toBe(0.5)
    expect(M.finMixPct(0, 10000, 0.5, 1 / 3)).toBeCloseTo(1 / 3)
    expect(M.finMixPct(10000, 10000, 0.5, 1 / 3)).toBeCloseTo(5 / 12)
    expect(M.finMixPct(0, 0, 0.5, 1 / 3)).toBeCloseTo(1 / 3)
  })
  it('20,000 הכנסה (10,000 ישן + 10,000 חדש), 8,000 הוצאות → רווח 12,000: ניסים 5,000; ישן לשלושה, חדש לדן ויונס', () => {
    const r = M.finSplitMix(12000, X, RE, 0.5, 0.5, 0, 10000, 10000, RE)
    expect(r.nissimPct * 12000).toBeCloseTo(5000)
    expect(r.oldPart).toBe(3000); expect(r.newPart).toBe(4000); expect(r.group).toBe(7000)
    expect(r.per).toEqual({ 'יונס': 3000, 'אביב': 1000, 'דן': 3000 })
    expect(r.nissimPct * 12000 + r.group).toBeCloseTo(12000)
  })
  it('הלוואה (חשבון קודם, 2,000) — לא יורדת מניסים ולא מאביב; רק מדן ויונס', () => {
    const r = M.finSplitMix(10000, X, RE, 0.5, 0.5, 2000, 10000, 10000, RE)
    expect(r.nissimPct * 12000).toBeCloseTo(5000); expect(r.per['אביב']).toBe(1000); expect(r.per['דן']).toBe(2000)
    expect(5000 + r.group + 2000).toBeCloseTo(12000)
  })
  it('חודש בלי כסף ישן = בדיוק כמו קודם (שליש)', () => {
    const r = M.finSplitMix(30000, X, RE, 0.5, 0.5, 0, 0, 30000, RE)
    expect(r.group).toBe(20000); expect(r.per).toEqual({ 'יונס': 10000, 'דן': 10000 }); expect(r.who).toEqual(['יונס', 'דן'])
  })
})
