import { describe, it, expect } from 'vitest'
import { clientFolders, saveFolderOf } from '@/lib/rules/client-folder'

const SYS = 'sysFolder_0123456789', P1 = 'personal_0123456789', P2 = 'personal2_0123456789'
describe('client-folder — הקבצים לתיקייה האישית שמשויכת (דן 10/12)', () => {
  it('יש תיקייה אישית משויכת → שומרים אליה, לא לתיקיית המערכת', () => {
    expect(saveFolderOf({ driveFolder: SYS, driveLinks: [{ id: P1, title: 'אישית' }] })).toBe(P1)
  })
  it('רק תיקיית מערכת → אליה', () => expect(saveFolderOf({ driveFolder: SYS })).toBe(SYS))
  it('אין תיקייה → null (נפתחת תיקיית מערכת)', () => {
    expect(saveFolderOf({})).toBeNull(); expect(saveFolderOf(null)).toBeNull()
  })
  it('קריאה מכל התיקיות, האישיות קודם, בלי כפולים ובלי מזהים שבורים', () => {
    expect(clientFolders({ driveFolder: SYS, driveLinks: [{ id: P1 }, { id: 'x' }, { id: P2 }, { id: P1 }] })).toEqual([P1, P2, SYS])
  })
})
