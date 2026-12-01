import { describe, expect, it } from 'vitest'
import { gmailTool, googleErrCode, pool } from '@/lib/crm/google-tools.js'

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } })
const thread = (id: string) => ({ id, messages: [{ id: 'm' + id, threadId: id, internalDate: '1796000000000', payload: { headers: [{ name: 'Subject', value: 's' + id }, { name: 'From', value: 'a@b.c' }] } }] })

describe('Gmail — חיפוש שרשורים (דן 1/12: "Gmail לא זמין (tool_error)")', () => {
  it('429 / "Too many concurrent requests" = rate_limited, לא הרשאה', () => {
    expect(googleErrCode(429, '')).toBe('rate_limited')
    expect(googleErrCode(403, '{"error":{"errors":[{"reason":"rateLimitExceeded"}]}}')).toBe('rate_limited')
    expect(googleErrCode(403, 'insufficient permissions')).toBe('not_granted')
  })
  it('לכל היותר 6 במקביל, 429 חוזר וממשיך, שרשור שנכשל מדלגים', async () => {
    let live = 0, peak = 0; const tries: Record<string, number> = {}
    const f = (async (u: string | URL) => {
      const url = String(u)
      if (/\/threads\?/.test(url)) return json({ threads: Array.from({ length: 20 }, (_, i) => ({ id: 't' + i })) })
      const id = url.match(/threads\/(t\d+)/)![1]!; tries[id] = (tries[id] || 0) + 1
      live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 5)); live--
      if (id === 't3' && tries[id] === 1) return json({ error: 'Too many concurrent requests for user' }, 429)
      if (id === 't7') return json({ error: 'not found' }, 404)
      return json(thread(id))
    }) as unknown as typeof fetch
    const r = await gmailTool('search_threads', { query: 'newer_than:2d', pageSize: 50 }, 'tok', null, f) as { threads: { id: string }[]; skipped?: number }
    expect(peak).toBeLessThanOrEqual(6)
    expect(tries.t3).toBe(2)
    expect(r.threads.length).toBe(19); expect(r.skipped).toBe(1); expect(r.threads.some((t) => t.id === 't7')).toBe(false)
  })
  it('הכל נכשל — הסיבה האמיתית עולה', async () => {
    const f = (async (u: string | URL) => /\/threads\?/.test(String(u)) ? json({ threads: [{ id: 'x' }] }) : json({ error: 'bad' }, 400)) as unknown as typeof fetch
    await expect(gmailTool('search_threads', {}, 'tok', null, f)).rejects.toMatchObject({ code: 'tool_error' })
  })
  it('pool שומר על הסדר', async () => expect(await pool([3, 1, 2], 2, async (x) => x * 2)).toEqual([6, 2, 4]))
})
