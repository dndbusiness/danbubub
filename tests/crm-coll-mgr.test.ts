import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

/** גבייה פתוחה ומנהלי תיק (דן 29/11) — אותו קוד שרץ במסך */
const html = readFileSync('crm/harel-crm.html', 'utf8')
const a = html.indexOf('/* ══ גבייה פתוחה ומנהלי תיק'), b = html.indexOf('/* ══ סוף גבייה פתוחה ומנהלי תיק ══ */')
const F = new Function(html.slice(a, b) + '; return { tailCase, afterApproval, collSplit, mgrKey, subMgrs, subsNoMgr, mgrDirectory };')() as any
const ORDER = ['signed_collecting_docs', 'submitted', 'approved_in_principle', 'appraisal', 'lawyer_signing', 'execution', 'post_execution', 'completed', 'prospect']

describe('הסתרת בביצוע והשלמות', () => {
  it('ביצוע / השלמות / הושלמה / נסגר / הגשה שבוצעה — מוסתרים; בהגשה — לא', () => {
    expect(F.tailCase({ stage: 'post_execution', status: 'open' })).toBe(true)
    expect(F.tailCase({ stage: 'execution', status: 'open' })).toBe(true)
    expect(F.tailCase({ stage: 'submitted', status: 'won' })).toBe(true)
    expect(F.tailCase({ stage: 'appraisal', status: 'open', submissions: [{ bank: 'א', status: 'executed' }] })).toBe(true)
    expect(F.tailCase({ stage: 'submitted', status: 'open', submissions: [{ bank: 'א', status: 'approved' }] })).toBe(false)
  })
})

describe('גבייה פתוחה — אחרי אישור / לפני אישור / לפי שלב', () => {
  const cs = [
    { id: 'a', stage: 'submitted', approval: 'approved' },          // אחרי — לפי סטטוס האישור
    { id: 'b', stage: 'submitted', approval: 'pending' },           // לפני
    { id: 'c', stage: 'appraisal' },                                // אחרי — לפי השלב
    { id: 'd', stage: 'submitted', submissions: [{ bank: 'x', status: 'approved' }] }, // אחרי — הגשה אושרה
    { id: 'e', stage: 'signed_collecting_docs' },                   // לפני
    { id: 'f', stage: 'post_execution' },                           // פתוח 0 — לא נספר
  ]
  const open: Record<string, number> = { a: 1000, b: 2500.5, c: 300, d: 700, e: 0.5, f: 0 }
  const R = F.collSplit(cs.map((c) => ({ c, open: open[c.id] })), ORDER)
  it('סכומים ומספרים לשקל', () => {
    expect([R.after.n, R.after.open, R.after.ids.sort()]).toEqual([3, 2000, ['a', 'c', 'd']])
    expect([R.before.n, R.before.open]).toEqual([2, 2501])
    expect([R.all.n, R.all.open]).toEqual([5, 4501])
  })
  it('לפי שלב: בסדר השלבים, עם פיצול אחרי / לפני', () => {
    expect(R.stages.map((s: any) => [s.stage, s.n, s.open, s.after, s.before])).toEqual([
      ['signed_collecting_docs', 1, 0.5, 0, 0.5],
      ['submitted', 3, 4200.5, 1700, 2500.5],
      ['appraisal', 1, 300, 300, 0],
    ])
  })
})

describe('מנהל תיק בגורם המממן', () => {
  const c1 = { id: 'c1', submissions: [{ bank: 'מוריה', status: 'submitted', mgrName: '  שרה  כהן ', mgrPhone: '050-1' }, { bank: 'לאומי', status: 'declined', mgrName: 'דנה' }, { bank: 'פועלים', status: 'review' }, { bank: 'דיסקונט', status: 'prep' }] }
  const c2 = { id: 'c2', submissions: [{ bank: 'מוריה', status: 'approved', mgrName: 'שרה כהן', mgrEmail: 's@x' }] }
  const c3 = { id: 'c3', submissions: [{ bank: 'ירושלים', status: 'submitted', mgrName: 'יוסי' }] }
  it('שם מנורמל; נדחה לא נספר', () => {
    expect(F.subMgrs(c1)).toEqual([{ name: 'שרה כהן', bank: 'מוריה', phone: '050-1', email: '' }])
  })
  it('חסר מנהל — רק הגשה שיצאה (לא בהכנה ולא נדחתה)', () => {
    expect(F.subsNoMgr(c1).map((s: any) => s.bank)).toEqual(['פועלים'])
  })
  it('ספר המנהלים: מאחד טלפון ומייל מכמה תיקים, ממוין לפי מספר תיקים', () => {
    const D = F.mgrDirectory([c3, c1, c2])
    expect(D[0]).toEqual({ name: 'שרה כהן', phone: '050-1', email: 's@x', banks: ['מוריה'], ids: ['c1', 'c2'] })
    expect(D.map((d: any) => d.name)).toEqual(['שרה כהן', 'יוסי'])
  })
})
