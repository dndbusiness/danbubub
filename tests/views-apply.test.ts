import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { dealMonthStatement } from '@/lib/jobs/views-apply'

describe('views_apply — רק v_deal_month מ-db/views/001_base.sql (18/12)', () => {
  it('מוציא את ההגדרה המלאה, בלי views אחרים, בלי drop', () => {
    const st = dealMonthStatement(readFileSync('db/views/001_base.sql', 'utf8'))
    expect(st.startsWith('create or replace view v_deal_month as')).toBe(true)
    expect(st.endsWith('where d.deleted_at is null;')).toBe(true)
    expect(st).toContain('group by t.deal_id')
    expect(st).not.toMatch(/\bdrop\b|v_deal_balance|\bdelete\b|\bupdate\b/i)
  })
})
