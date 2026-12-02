import { describe, expect, it } from 'vitest'
import { greenJournalToWebhook, parseGreen } from '@/lib/rules/wa-green'

describe('סנכרון וואטסאפ — יומן Green → אותו מבנה כמו webhook (דן 2/12)', () => {
  it('נכנסת טקסט: אותו מזהה, טלפון, טקסט וזמן כמו ב-webhook', () => {
    const b = greenJournalToWebhook({ type: 'incoming', idMessage: 'ABC1', timestamp: 1764662400, typeMessage: 'textMessage', chatId: '972521234567@c.us', senderId: '972521234567@c.us', senderName: 'דנה', textMessage: 'שלום' }, '7107000000')
    const P = parseGreen(b)
    expect(P.kind).toBe('message'); expect(P.instance).toBe('7107000000')
    expect(P.message).toMatchObject({ id: 'ABC1', dir: 'in', text: 'שלום' })
  })
  it('יוצאת מהטלפון / מה-API · קובץ עם כיתוב · שורה בלי מזהה = null', () => {
    const out = parseGreen(greenJournalToWebhook({ type: 'outgoing', idMessage: 'O1', timestamp: 1764662400, typeMessage: 'extendedTextMessage', chatId: '972521234567@c.us', extendedTextMessage: { text: 'בדרך' } }, '1'))
    expect(out.message).toMatchObject({ id: 'O1', dir: 'out', text: 'בדרך' })
    expect(greenJournalToWebhook({ type: 'outgoing', sendByApi: true, idMessage: 'O2', chatId: 'x@c.us' }, '1')?.typeWebhook).toBe('outgoingAPIMessageReceived')
    const f = parseGreen(greenJournalToWebhook({ type: 'incoming', idMessage: 'F1', timestamp: 1, typeMessage: 'documentMessage', chatId: '972521234567@c.us', downloadUrl: 'https://x/y.pdf', fileName: 'תלוש.pdf', caption: 'תלוש', mimeType: 'application/pdf' }, '1'))
    expect(f.message?.media).toMatchObject({ url: 'https://x/y.pdf' })
    expect(greenJournalToWebhook({ type: 'incoming', chatId: 'x@c.us' }, '1')).toBeNull()
  })
})
