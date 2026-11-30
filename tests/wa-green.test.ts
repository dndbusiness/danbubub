import { describe, expect, it } from 'vitest'
import { parseGreen } from '@/lib/rules/wa-green'
import { greenApiConfig, greenEnsureWebhook, greenHookPatch, greenHost, sendWhatsApp, toChatId } from '@/lib/outbox/green-api'

/** Green-API (דן 30/11): הכתובת לפי המופע, ופענוח ה-webhook */
const inst = { idInstance: 7107665937, wid: '972502258371@c.us', typeInstance: 'whatsapp' }
const incoming = (messageData: unknown, over: Record<string, unknown> = {}) => ({
  typeWebhook: 'incomingMessageReceived', instanceData: inst, timestamp: 1796040000, idMessage: 'BAE5F4886F6F2D05',
  senderData: { chatId: '972501234567@c.us', chatName: 'ישראל', sender: '972501234567@c.us', senderName: 'ישראל ישראלי' }, messageData, ...over })

describe('הכתובת של המופע', () => {
  it('7107665937 → https://7107.api.greenapi.com (לא api.green-api.com); GREEN_API_HOST גובר', () => {
    expect(greenHost('7107665937')).toBe('https://7107.api.greenapi.com')
    expect(greenHost('7107665937', 'http://127.0.0.1:4597/')).toBe('http://127.0.0.1:4597')
    expect(greenApiConfig({ GREEN_API_ID_INSTANCE: ' 7107665937 ', GREEN_API_TOKEN: 'tok ' })).toEqual({ host: 'https://7107.api.greenapi.com', idInstance: '7107665937', token: 'tok' })
    expect(greenApiConfig({ GREEN_API_ID_INSTANCE: '7107665937' })).toBeNull()
  })
  it('chatId: 05… ו-972… → 972…@c.us', () => {
    expect([toChatId('050-123-4567'), toChatId('972501234567'), toChatId('120363@g.us')]).toEqual(['972501234567@c.us', '972501234567@c.us', '120363@g.us'])
  })
  it('השליחה הולכת לכתובת של המופע עם idMessage חזרה', async () => {
    let called = ''
    const f = (async (u: string, init: RequestInit) => { called = u + ' ' + init.body; return new Response(JSON.stringify({ idMessage: 'MID1' }), { status: 200 }) }) as unknown as typeof fetch
    const id = await sendWhatsApp(greenApiConfig({ GREEN_API_ID_INSTANCE: '7107665937', GREEN_API_TOKEN: 'T' })!, '0501234567', 'שלום', f)
    expect(id).toBe('MID1')
    expect(called).toBe('https://7107.api.greenapi.com/waInstance7107665937/sendMessage/T {"chatId":"972501234567@c.us","message":"שלום"}')
  })
})

describe('webhook', () => {
  it('טקסט נכנס', () => {
    const P = parseGreen(incoming({ typeMessage: 'textMessage', textMessageData: { textMessage: 'היי, אפשר פרטים?' } }))
    expect(P).toMatchObject({ kind: 'message', instance: '7107665937', message: { dir: 'in', id: 'BAE5F4886F6F2D05', from: '972501234567', name: 'ישראל ישראלי', type: 'text', text: 'היי, אפשר פרטים?', at: new Date(1796040000 * 1000).toISOString(), media: null } })
  })
  it('טקסט מורחב, ציטוט, תמונה עם כיתוב, מיקום', () => {
    expect(parseGreen(incoming({ typeMessage: 'extendedTextMessage', extendedTextMessageData: { text: 'https://x.co' } })).message?.text).toBe('https://x.co')
    expect(parseGreen(incoming({ typeMessage: 'quotedMessage', extendedTextMessageData: { text: 'כן' }, quotedMessage: { stanzaId: 'Q1' } })).message).toMatchObject({ text: 'כן', replyTo: 'Q1' })
    expect(parseGreen(incoming({ typeMessage: 'imageMessage', fileMessageData: { downloadUrl: 'https://do.greenapi.com/f.jpg', caption: 'תלוש', fileName: 'f.jpg', mimeType: 'image/jpeg' } })).message)
      .toMatchObject({ type: 'image', text: 'תלוש', media: { url: 'https://do.greenapi.com/f.jpg', mime: 'image/jpeg', caption: 'תלוש', filename: 'f.jpg' } })
    expect(parseGreen(incoming({ typeMessage: 'locationMessage', locationMessageData: { nameLocation: 'המשרד', address: 'פתח תקווה' } })).message?.text).toBe('📍 המשרד · פתח תקווה')
  })
  it('קבוצות — לא נשמרות; יוצאת מהטלפון — dir out', () => {
    expect(parseGreen(incoming({ typeMessage: 'textMessage', textMessageData: { textMessage: 'x' } }, { senderData: { chatId: '120363@g.us' } }))).toMatchObject({ kind: 'other', skipped: 'group' })
    expect(parseGreen({ ...incoming({ typeMessage: 'textMessage', textMessageData: { textMessage: 'נדבר מחר' } }), typeWebhook: 'outgoingMessageReceived' }).message).toMatchObject({ dir: 'out', text: 'נדבר מחר' })
  })
  it('סטטוסים: נקרא, ואין וואטסאפ → נכשל עם הסבר', () => {
    expect(parseGreen({ typeWebhook: 'outgoingMessageStatus', instanceData: inst, timestamp: 1796040100, idMessage: 'MID1', status: 'read' }).status).toEqual({ id: 'MID1', status: 'read', at: new Date(1796040100 * 1000).toISOString(), error: null })
    expect(parseGreen({ typeWebhook: 'outgoingMessageStatus', instanceData: inst, idMessage: 'MID2', status: 'noAccount' }).status).toMatchObject({ status: 'failed', error: 'למספר אין וואטסאפ' })
    expect(parseGreen({ typeWebhook: 'stateInstanceChanged', instanceData: inst }).kind).toBe('other')
  })
})

describe('חיבור אוטומטי של ה-webhook', () => {
  const U = 'https://danbubub.vercel.app/api/whatsapp/green?key=K'
  it('מה צריך לשנות; כשהכל כבר מוגדר — כלום', () => {
    expect(greenHookPatch({ webhookUrl: '', incomingWebhook: 'no', outgoingWebhook: 'yes' }, U)).toEqual({ webhookUrl: U, incomingWebhook: 'yes', outgoingMessageWebhook: 'yes', outgoingAPIMessageWebhook: 'yes', stateWebhook: 'yes' })
    expect(greenHookPatch({ webhookUrl: U, incomingWebhook: 'yes', outgoingWebhook: 'yes', outgoingMessageWebhook: 'yes', outgoingAPIMessageWebhook: 'yes', stateWebhook: 'yes' }, U)).toBeNull()
  })
  it('getSettings → setSettings רק כשצריך', async () => {
    const calls: string[] = []
    const f = (async (u: string, init?: RequestInit) => { calls.push(u.split('/')[4] + (init?.body ? ' ' + init.body : ''))
      return new Response(JSON.stringify(u.includes('getSettings') ? { webhookUrl: 'https://old' } : { saveSettings: true }), { status: 200 }) }) as unknown as typeof fetch
    const r = await greenEnsureWebhook(greenApiConfig({ GREEN_API_ID_INSTANCE: '7107665937', GREEN_API_TOKEN: 'T' })!, U, f)
    expect(r).toEqual({ ok: true, changed: true })
    expect(calls[0]).toBe('getSettings'); expect(JSON.parse(calls[1]!.slice('setSettings '.length)).webhookUrl).toBe(U)
  })
})
