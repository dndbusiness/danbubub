import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { CLIENT_DOCS_CLAUSE, CLIENT_DOCS_TITLE, PAGE_BREAK, SIGN_HERE, renderAgreement, withClientDocs, withNotes } from '../lib/rules/sign.js'
import { parseAgreement } from '../lib/rules/agreements.js'

/* דן 5/12: בכל ההסכמים — מסירת החומרים, אמינותם ותקינותם על אחריות הלקוח בלבד */
describe('אחריות הלקוח למסמכים', () => {
  it('בלי מקום חתימה — בסוף ההסכם', () => {
    const t = withClientDocs('# הסכם\nטקסט')
    expect(t.endsWith('# ' + CLIENT_DOCS_TITLE + '\n' + CLIENT_DOCS_CLAUSE)).toBe(true)
  })
  it('לפני מקום החתימה האחרון, ולפני שטר החוב המצורף', () => {
    const t = withClientDocs('# הסכם\nא\n' + SIGN_HERE + '\nב\n' + SIGN_HERE + '\n' + PAGE_BREAK + '\n# שטר חוב\n' + SIGN_HERE)
    const c = t.indexOf(CLIENT_DOCS_TITLE)
    expect(c).toBeGreaterThan(t.indexOf('ב'))
    expect(c).toBeLessThan(t.lastIndexOf(SIGN_HERE + '\n' + PAGE_BREAK))
    expect(t.slice(t.indexOf(PAGE_BREAK))).not.toContain(CLIENT_DOCS_TITLE)
  })
  it('לא נכפל, והערות החברה אחריו', () => {
    const once = withClientDocs('# הסכם\nא')
    expect(withClientDocs(once)).toBe(once)
    const t = withNotes(once, '', true)
    expect(t.indexOf(CLIENT_DOCS_TITLE)).toBeLessThan(t.indexOf('# הערות'))
  })
  it('בכל ההסכמים בספרייה: הסעיף מופיע פעם אחת, לפני החתימה, ולא חסרים שדות בגללו', () => {
    const dir = path.join(process.cwd(), 'data', 'agreements')
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.md'))) {
      const r = parseAgreement(readFileSync(path.join(dir, f), 'utf8'), f); if (!r.ok) continue
      const body = r.tpl.body, out = withClientDocs(body)
      expect(out.split(CLIENT_DOCS_TITLE).length - 1, f).toBe(1)
      const html = renderAgreement(out, {}).html, pb = html.indexOf('pagebreak'), agr = pb >= 0 ? html.slice(0, pb) : html
      expect(agr, f).toContain(CLIENT_DOCS_TITLE)
      if (agr.includes('signhere')) expect(agr.indexOf(CLIENT_DOCS_TITLE), f).toBeLessThan(agr.lastIndexOf('signhere'))
      expect(renderAgreement(out, {}).missing.sort(), f).toEqual(renderAgreement(body, {}).missing.sort())
    }
  })
})

it('הנוסח בדף זהה לשרת', () => {
  const page = readFileSync(path.join(process.cwd(), 'crm', 'harel-crm.html'), 'utf8')
  expect(page).toContain("CLIENT_DOCS_TITLE = '" + CLIENT_DOCS_TITLE + "'")
  expect(page).toContain("CLIENT_DOCS_CLAUSE = '" + CLIENT_DOCS_CLAUSE + "'")
})

describe('עמוד תיעוד החתימה — רק בהסכם התקשרות (דן 8/12)', () => {
  it('הסכם — כן; טפסי בנק / קרן / ייפוי כוח / כללי — לא', async () => {
    const { withAuditPage } = await import('../lib/rules/sign.js')
    expect(withAuditPage('agreement')).toBe(true); expect(withAuditPage(null)).toBe(true)
    for (const c of ['bank', 'fund', 'insurance', 'poa', 'general']) expect(withAuditPage(c), c).toBe(false)
  })
})
