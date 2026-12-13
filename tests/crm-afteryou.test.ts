import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

/** דן 13/12: "אפטר יו יש מקור לידים — למה לא מזהה במערכת". אותו קוד שרץ במסך. */
const html = readFileSync('crm/harel-crm.html', 'utf8')
const line = (start: string) => { const i = html.indexOf(start); if (i < 0) throw new Error(start); return html.slice(i, html.indexOf('\n', i)) }
const src = ['const srcManual =', "const AFTERU = 'אפטר יו'", 'const afterYouIn =', 'const supByText =', 'const supOfSrc ='].map(line).join('\n')
const { supByText, supOfSrc } = new Function(src + '; return { supByText, supOfSrc };')() as any

describe('אפטר יו מזוהה', () => {
  it('בליד: במשווק / בפלטפורמה / בקמפיין / בטבלה — בעברית ובאנגלית', () => {
    for (const l of [{ marketer: 'אפטר יו' }, { platform: 'אפטר-יו' }, { campaign: 'נכסים After You דצמבר' }, { sheet: 'לידים AfterYou' }, { channel: 'אפטריו' }]) expect(supByText(l)).toBe('אפטר יו')
    expect(supByText({ marketer: 'אבינועם', platform: 'פייסבוק' })).toBeNull()
  })
  it('טבלה: הספק שנבחר גובר · בלי ספק — לפי שם הטבלה · אחרת אבינועם · ידני — אף ספק', () => {
    expect(supOfSrc({ label: 'לידים אפטר יו' })).toBe('אפטר יו')
    expect(supOfSrc({ label: 'טבלת לידים' })).toBe('אבינועם')
    expect(supOfSrc({ label: 'אפטר יו', marketer: 'אלכס' })).toBe('אלכס')
    expect(supOfSrc({ label: 'אפטר יו', manual: true })).toBe('')
  })
})
