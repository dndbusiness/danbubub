import { describe, expect, it, vi, beforeEach } from 'vitest'
import { catOf, isCreditReport, itemFrom, mergeItems, needsAnalysis, summaryHtml, toReview } from '@/lib/rules/doc-review'

/** סקירת מסמכים אוטומטית (דן 5/12). נתונים סינתטיים. */
const F = (id: string, name: string, mimeType = 'application/pdf', modifiedTime = '2026-12-01T10:00:00Z', size = 1000) => ({ id, name, mimeType, modifiedTime, size })

describe('אילו קבצים לקרוא', () => {
  const files = [F('a', 'תלוש 11.pdf'), F('b', 'צילום ת״ז.jpg', 'image/jpeg'), F('c', 'הערות.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    F('d', 'סקירת מסמכים — כהן', 'application/vnd.google-apps.document'), F('e', 'ענק.pdf', 'application/pdf', '2026-12-01T10:00:00Z', 20e6), F('g', 'מכתב', 'application/vnd.google-apps.document')]
  it('PDF / תמונה / מסמך גוגל; לא Word, לא המסמך המסכם, לא מעל 15MB', () => expect(toReview(files, null).map((f) => f.id)).toEqual(['a', 'b', 'g']))
  it('שנקרא — לא שוב; שהשתנה — שוב; שגיאה — עד 3 ניסיונות; ידני (בלי rev) — לא שוב', () => {
    const prev = { items: [{ id: 'a', title: '', cat: 'income', rev: '2026-12-01T10:00:00Z' }, { id: 'b', title: '', cat: 'private', rev: 'old' }, { id: 'g', title: '', cat: 'other', rev: '2026-12-01T10:00:00Z', error: 'x', tries: 3 }] }
    expect(toReview(files, prev).map((f) => f.id)).toEqual(['b'])
    expect(toReview([F('m', 'm.pdf')], { items: [{ id: 'm', title: 'm', cat: 'other', type: 'תלוש' }] })).toEqual([])
    expect(toReview([F('m', 'm.pdf')], { items: [{ id: 'm', title: 'm', cat: 'other', rev: '2026-12-01T10:00:00Z', error: 'x', tries: 1 }] }).length).toBe(1)
  })
})

describe('סיווג ודוח אשראי', () => {
  it('קטגוריה לפי השם, ואם לא — לפי הסוג', () => { expect(catOf('תלוש אוקטובר.pdf')).toBe('income'); expect(catOf('scan001.pdf', 'נסח טאבו')).toBe('property'); expect(catOf('x.pdf', '')).toBe('other') })
  it('דוח אשראי', () => {
    expect(isCreditReport({ title: 'דוח נתוני אשראי - בנק ישראל.pdf', type: '' })).toBe(true)
    expect(isCreditReport({ title: 'scan.pdf', type: 'דוח BDI' })).toBe(true)
    expect(isCreditReport({ title: 'תלוש.pdf', type: 'תלוש שכר' })).toBe(false)
  })
})

describe('מיזוג וניתוח', () => {
  it('חדש במקום הקודם; מה שכבר לא בתיקייה — יוצא; לפי סדר התיקייה', () => {
    const m = mergeItems([{ id: 'a', title: 'A', cat: 'x', type: 'ישן' }, { id: 'z', title: 'Z', cat: 'x' }], [{ id: 'b', title: 'B', cat: 'x' }, { id: 'a', title: 'A', cat: 'x', type: 'חדש' }], ['b', 'a'])
    expect(m.map((x) => x.id + ':' + (x.type ?? ''))).toEqual(['b:', 'a:חדש'])
  })
  it('ניתוח: רק כשאין ממתינים ויש חדש מאז הניתוח', () => {
    const r = { items: [{ id: 'a', title: 'A', cat: 'x', at: '2026-12-05T10:00:00Z' }], analysisAt: '2026-12-04T10:00:00Z' }
    expect(needsAnalysis(r, 0)).toBe(true); expect(needsAnalysis(r, 1)).toBe(false)
    expect(needsAnalysis({ ...r, analysisAt: '2026-12-06T00:00:00Z' }, 0)).toBe(false)
    expect(needsAnalysis({ items: [{ id: 'a', title: 'A', cat: 'x', error: 'x' }] }, 0)).toBe(false)
  })
  it('פריט מתשובת Claude + המסמך המסכם', () => {
    const it0 = itemFrom(F('a', 'תלוש 11.pdf'), { type: 'תלוש שכר', owner: 'ישראל ישראלי', facts: ['א', 'ב'], amounts: ['נטו 12,400 ₪'], issues: [], summary: 'תלוש תקין' }, '2026-12-05T10:00:00Z')
    expect(it0).toMatchObject({ id: 'a', cat: 'income', type: 'תלוש שכר', rev: '2026-12-01T10:00:00Z', auto: true })
    const h = summaryHtml('ישראל <ישראלי>', { items: [it0], analysis: 'שורה 1\nשורה 2' }, '2026-12-05')
    expect(h).toContain('סקירת מסמכים וניתוח תיק — ישראל &lt;ישראלי&gt;'); expect(h).toContain('05/12/2026'); expect(h).toContain('הכנסות (1)'); expect(h).toContain('<p>שורה 2</p>')
  })
})

/* ── השרת: דרייב, Claude והמסד מדומים ── */
const W: { path: string; op: string; data: Record<string, unknown> }[] = []
let ROWS: { doc_id: string; data: Record<string, unknown>; ik: Record<string, unknown> | null }[] = []
vi.mock('@/lib/db', () => ({ sql: (strings: TemplateStringsArray) => strings.join('?').includes('left join crm_docs i') ? Promise.resolve(ROWS) : { fragment: true } }))
vi.mock('@/lib/crm/store', () => ({ writeDoc: async (path: string, op: string, data: Record<string, unknown>) => { W.push({ path, op, data }); return { seq: 1 } } }))
vi.mock('@/lib/google/store', () => ({ googleAccessToken: async () => 'tok' }))
vi.mock('@/lib/ai/budget', () => ({ reserve: async () => ({ ok: true, r: {} }), settle: async () => null, costIls: () => 0 }))
vi.mock('@/lib/intake/llm', () => ({ llmAvailable: () => true, markKeyRejected: () => {} }))

describe('הג\'וב: קורא מסמכים חדשים, מנתח, מסמך מסכם, דוח אשראי', () => {
  let files: Record<string, unknown>[], uploads: { method: string; url: string }[]
  const drive = (async (url: string, init?: RequestInit) => {
    const u = String(url)
    if (u.includes('/upload/')) { uploads.push({ method: String(init?.method), url: u }); return new Response(JSON.stringify({ id: 'sum1', webViewLink: 'https://docs.google.com/document/d/sum1/edit' })) }
    if (u.includes('alt=media') || u.includes('/export')) return new Response(new Uint8Array([37, 80, 68, 70]))
    const q = decodeURIComponent(new URL(u).searchParams.get('q') ?? '')
    if (q.includes("'sub1' in parents")) return new Response(JSON.stringify({ files: [{ id: 'f3', name: 'דוח נתוני אשראי.pdf', mimeType: 'application/pdf', modifiedTime: '2026-12-02T00:00:00Z', size: '5000' }] }))
    return new Response(JSON.stringify({ files }))
  }) as unknown as typeof fetch
  const claude = { beta: { messages: { parse: vi.fn(async ({ messages }: { messages: { content: { type: string; text?: string }[] }[] }) => {
    const name = String(messages[0]!.content.find((c) => c.type === 'text')?.text ?? '').split('\n')[0] ?? ''
    return { model: 'claude-sonnet-5-5', usage: {}, parsed_output: { type: /אשראי/.test(name) ? 'דוח נתוני אשראי' : /תלוש/.test(name) ? 'תלוש שכר' : 'ת״ז', owner: 'לקוח בדיקה', issuer: '', period: '11/2026', facts: ['עובדה'], amounts: [], issues: [], summary: 'סיכום' } } }) } },
    messages: { create: vi.fn(async () => ({ model: 'claude-sonnet-5-5', usage: {}, content: [{ type: 'text', text: 'ניתוח התיק: מוכן להגשה' }] })) } }
  beforeEach(() => { W.length = 0; uploads = []; claude.beta.messages.parse.mockClear(); claude.messages.create.mockClear()
    files = [{ id: 'f1', name: 'תלוש 11.pdf', mimeType: 'application/pdf', modifiedTime: '2026-12-01T00:00:00Z', size: '2000' }, { id: 'f2', name: 'ת״ז.jpg', mimeType: 'image/jpeg', modifiedTime: '2026-12-01T00:00:00Z', size: '2000' },
      { id: 'sub1', name: 'מוואטסאפ', mimeType: 'application/vnd.google-apps.folder' }]
    ROWS = [{ doc_id: 'c1', data: { name: 'לקוח בדיקה', status: 'open', division: 'finance', driveFolder: 'FOLDER_1234567890abcdefghij', log: [], checklist: [{ label: 'תלושים' }] }, ik: null }] })

  it('ריצה ראשונה: 3 מסמכים (גם מתת-התיקייה) → ניתוח → מסמך מסכם → דוח אשראי ל-repAuto → שורה ביומן', async () => {
    const { docReviewRun } = await import('@/lib/crm/doc-review')
    const r = await docReviewRun(new Date('2026-12-05T10:00:00Z'), { client: claude as never, fetchImpl: drive, maxFiles: 10 })
    expect(r).toMatchObject({ clients: 1, scanned: 3, read: 3, errors: 0, analyzed: 1, credit: 1 })
    const ik = W.find((w) => w.path === 'intakes/c1')!.data as { docReview: { items: { id: string; type: string }[]; analysis: string; summaryDoc: { id: string } }; repAuto: { fileId: string }; docReviewScan: { pending: number } }
    expect(ik.docReview.items.map((x) => x.id + ':' + x.type)).toEqual(['f1:תלוש שכר', 'f2:ת״ז', 'f3:דוח נתוני אשראי'])
    expect(ik.docReview.analysis).toBe('ניתוח התיק: מוכן להגשה'); expect(ik.docReview.summaryDoc.id).toBe('sum1')
    expect(ik.repAuto.fileId).toBe('f3'); expect(ik.docReviewScan.pending).toBe(0)
    expect(uploads).toHaveLength(1); expect(uploads[0]!.method).toBe('POST')
    expect(String((W.find((w) => w.path === 'clients/c1')!.data.log as { text: string }[])[0]!.text)).toMatch(/📑 סקירת המסמכים עודכנה: 3 מסמכים/)
  })

  it('ריצה שנייה בלי שינוי — 0 נקראו, בלי ניתוח; קובץ שהוחלף — נקרא שוב, הניתוח והמסמך המסכם (אותו קובץ) מתעדכנים', async () => {
    const { docReviewRun } = await import('@/lib/crm/doc-review')
    await docReviewRun(new Date('2026-12-05T10:00:00Z'), { client: claude as never, fetchImpl: drive, maxFiles: 10 })
    const ik1 = W.find((w) => w.path === 'intakes/c1')!.data
    ROWS = [{ ...ROWS[0]!, ik: ik1 }]; W.length = 0; uploads = []; claude.beta.messages.parse.mockClear()
    const r2 = await docReviewRun(new Date('2026-12-05T10:15:00Z'), { client: claude as never, fetchImpl: drive, maxFiles: 10, force: true })
    expect(r2).toMatchObject({ read: 0, analyzed: 0, credit: 0 }); expect(claude.beta.messages.parse).not.toHaveBeenCalled()
    files[0] = { ...files[0], modifiedTime: '2026-12-05T09:00:00Z' }; W.length = 0
    const r3 = await docReviewRun(new Date('2026-12-05T10:30:00Z'), { client: claude as never, fetchImpl: drive, maxFiles: 10, force: true })
    expect(r3).toMatchObject({ read: 1, analyzed: 1 }); expect(uploads.at(-1)!.method).toBe('PATCH'); expect(uploads.at(-1)!.url).toContain('/files/sum1?')
  })

  it('תקרה לריצה: חלק נקרא — הניתוח מחכה עד שהכל נקרא', async () => {
    const { docReviewRun } = await import('@/lib/crm/doc-review')
    const r = await docReviewRun(new Date('2026-12-05T10:00:00Z'), { client: claude as never, fetchImpl: drive, maxFiles: 2 })
    expect(r).toMatchObject({ read: 2, analyzed: 0 })
    expect((W.find((w) => w.path === 'intakes/c1')!.data.docReviewScan as { pending: number }).pending).toBe(1)
  })
})
