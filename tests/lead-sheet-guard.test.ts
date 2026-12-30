import { describe, expect, it } from 'vitest'
import { fillOnlyLead, isSheetCreateWrite } from '@/lib/rules/lead-sheet-guard'

describe('סנכרון טבלה לא דורס ליד קיים (דן 30/12)', () => {
  const prev = { id: 'sh-x-0500000000-1', name: 'ליד בדיקה', stage: 'noanswer', resp: 'rami', note: 'הערה', city: 'עיר א', createdAt: '2026-11-03T09:00:00.000Z',
    stHist: [{ from: 'new', to: 'noanswer', at: '2026-12-01T10:00:00.000Z', by: 'רמי' }], updatedAt: '2026-12-27T11:00:00.000Z' }

  it('יצירה מהטבלה = source sheet + resp; עדכון רגיל — לא', () => {
    expect(isSheetCreateWrite({ source: 'sheet', resp: 'nissim', stage: 'new' })).toBe(true)
    expect(isSheetCreateWrite({ source: 'sheet', stage: 'new' })).toBe(false)
    expect(isSheetCreateWrite({ source: 'api', resp: 'nissim' })).toBe(false)
    expect(isSheetCreateWrite(null)).toBe(false)
  })

  it('סטטוס, אחראי, הערה, עיר ותאריך נשארים; רק חסר מתמלא', () => {
    const w = { id: prev.id, name: 'שם מהטבלה', stage: 'new', resp: 'nissim', note: '', city: 'עיר ב', createdAt: '2026-12-30T09:57:00.000Z', sheetRow: 12, source: 'sheet', updatedAt: '2026-12-30T09:58:54.747Z' }
    const { doc, filled, kept } = fillOnlyLead(prev, w)
    expect(doc.stage).toBe('noanswer')
    expect(doc.resp).toBe('rami')
    expect(doc.note).toBe('הערה')
    expect(doc.city).toBe('עיר א')
    expect(doc.createdAt).toBe(prev.createdAt)
    expect(doc.name).toBe('ליד בדיקה')
    expect(doc.updatedAt).toBe(prev.updatedAt)
    expect(doc.stHist).toEqual(prev.stHist)
    expect(doc.sheetRow).toBe(12)
    expect(filled).toEqual(['sheetRow', 'source'])
    expect(kept).toEqual(expect.arrayContaining(['stage', 'resp', 'city', 'createdAt', 'name']))
    expect(kept).not.toContain('note') /* ריק בכתיבה — לא נספר כשינוי */
  })

  it('ליד בלי אחראי / בלי הערה — מתמלא מהכתיבה', () => {
    const { doc } = fillOnlyLead({ id: 'a', stage: 'new', resp: null, note: '' }, { resp: 'nissim', note: 'מהטבלה', source: 'sheet' })
    expect(doc.resp).toBe('nissim')
    expect(doc.note).toBe('מהטבלה')
  })
})

describe('שחזור ליד שהסנכרון דרס', () => {
  it('מחזיר את מה שהדריסה שינתה, רק אם לא נגעו בזה אחר כך', async () => {
    const { revertPatch } = await import('@/lib/rules/lead-sheet-guard')
    const prev = { id: 'a', stage: 'won', resp: 'rami', note: 'X', city: 'עיר', updatedAt: '1' }
    const hit = { id: 'a', stage: 'new', resp: 'nissim', note: '', city: 'עיר', updatedAt: '2' }
    expect(revertPatch(prev, hit, hit)).toEqual({ stage: 'won', resp: 'rami', note: 'X' })
    expect(revertPatch(prev, hit, { ...hit, stage: 'followup' })).toEqual({ resp: 'rami', note: 'X' }) /* ניסים סימן מחדש — נשאר */
    expect(revertPatch(prev, prev, prev)).toEqual({})
  })
})
