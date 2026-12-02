/**
 * Green-API → ה-CRM (דן 30/11): פענוח webhook. פונקציה טהורה; השמירה ב-lib/crm/whatsapp.ts.
 *   incomingMessageReceived    — הודעה נכנסת (נשמרת בכרטיס הליד / הלקוח לפי הטלפון)
 *   outgoingMessageReceived    — הודעה שנשלחה מהטלפון עצמו (כדי שההיסטוריה תהיה מלאה)
 *   outgoingAPIMessageReceived — הודעה שנשלחה דרך ה-API (מה-CRM — כבר שמורה; אחרת נשמרת)
 *   outgoingMessageStatus      — נשלח / נמסר / נקרא / נכשל
 * קבוצות ורשימות תפוצה — לא נשמרות.
 */
import { fromWa, type WaIn } from '@/lib/rules/wa-cloud'

type O = Record<string, unknown>
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? (v as O) : {})
const str = (v: unknown) => (v == null ? '' : String(v))
const iso = (sec: unknown) => { const n = Number(sec); return Number.isFinite(n) && n > 0 ? new Date(n * 1000).toISOString() : '' }

export interface GreenMsg extends WaIn { dir: 'in' | 'out' }
export interface GreenStatus { id: string; status: string; at: string; error: string | null }
export interface GreenParsed { kind: 'message' | 'status' | 'other'; instance: string; message: GreenMsg | null; status: GreenStatus | null; skipped?: string }

const TYPE: Record<string, string> = { textMessage: 'text', extendedTextMessage: 'text', quotedMessage: 'text', imageMessage: 'image', videoMessage: 'video', documentMessage: 'document',
  audioMessage: 'audio', stickerMessage: 'sticker', locationMessage: 'location', contactMessage: 'contacts', contactsArrayMessage: 'contacts', reactionMessage: 'reaction',
  buttonsResponseMessage: 'button', templateButtonsReplyMessage: 'button', listResponseMessage: 'interactive', pollMessage: 'poll', pollUpdateMessage: 'poll' }

function body(md: O): { type: string; text: string; media: WaIn['media']; replyTo: string | null } {
  const tm = str(md.typeMessage), type = TYPE[tm] ?? (tm || 'text'), ext = obj(md.extendedTextMessageData), file = obj(md.fileMessageData), loc = obj(md.locationMessageData)
  const quoted = obj(md.quotedMessage)
  let text = ''
  if (tm === 'textMessage') text = str(obj(md.textMessageData).textMessage)
  else if (tm === 'extendedTextMessage' || tm === 'quotedMessage' || tm === 'reactionMessage') text = str(ext.text)
  else if (type === 'image' || type === 'video' || type === 'document' || type === 'audio' || type === 'sticker') text = str(file.caption)
  else if (type === 'location') text = '📍 ' + [loc.nameLocation, loc.address].map(str).filter(Boolean).join(' · ')
  else if (type === 'contacts') text = '👤 ' + str(obj(md.contactMessageData).displayName || 'איש קשר')
  else if (tm === 'buttonsResponseMessage') text = str(obj(md.buttonsResponseMessage).selectedButtonText)
  else if (tm === 'templateButtonsReplyMessage') text = str(obj(md.templateButtonReplyMessage).selectedDisplayText)
  else if (tm === 'listResponseMessage') text = str(obj(md.listResponseMessage).title)
  else if (type === 'poll') text = '📊 ' + str(obj(md.pollMessageData).name || 'סקר')
  const media: WaIn['media'] = file.downloadUrl ? { url: str(file.downloadUrl), mime: str(file.mimeType), caption: str(file.caption), filename: str(file.fileName) } : null
  return { type, text, media, replyTo: quoted.stanzaId ? str(quoted.stanzaId) : null }
}

const STATUS: Record<string, string> = { sent: 'sent', delivered: 'delivered', read: 'read', failed: 'failed', noAccount: 'failed', notInGroup: 'failed', yellowCard: 'failed' }
const STATUS_ERR: Record<string, string> = { noAccount: 'למספר אין וואטסאפ', notInGroup: 'לא חבר בקבוצה', yellowCard: 'וואטסאפ הגביל זמנית את השליחה מהמספר (יותר מדי הודעות)' }

export function parseGreen(b: unknown): GreenParsed {
  const B = obj(b), t = str(B.typeWebhook), instance = str(obj(B.instanceData).idInstance)
  if (t === 'outgoingMessageStatus') {
    const st = str(B.status)
    return { kind: 'status', instance, message: null, status: { id: str(B.idMessage), status: STATUS[st] ?? st, at: iso(B.timestamp), error: STATUS_ERR[st] ?? (B.description ? str(B.description) : null) } }
  }
  if (!['incomingMessageReceived', 'outgoingMessageReceived', 'outgoingAPIMessageReceived'].includes(t)) return { kind: 'other', instance, message: null, status: null }
  const sd = obj(B.senderData), chatId = str(sd.chatId)
  if (!chatId.endsWith('@c.us')) return { kind: 'other', instance, message: null, status: null, skipped: 'group' }
  const dir = t === 'incomingMessageReceived' ? 'in' : 'out', x = body(obj(B.messageData))
  const name = dir === 'in' ? str(sd.senderName || sd.senderContactName || sd.chatName) : str(sd.chatName)
  return { kind: 'message', instance, status: null,
    message: { id: str(B.idMessage), from: chatId.replace('@c.us', ''), name, at: iso(B.timestamp), dir, ...x } as GreenMsg }
}

/** הטלפון בפורמט של ה-CRM (05…) */
export const greenPhone = (m: { from: string }) => fromWa(m.from)

/**
 * השלמה (דן 2/12: "שיסתנכרן כמו שצריך"): Green-API שומר יומן של ההודעות האחרונות (lastIncomingMessages / lastOutgoingMessages).
 * שורה ביומן → אותו מבנה כמו webhook, כדי שתעבור באותו מסלול בדיוק (ומזהה ההודעה מונע כפילות).
 */
export function greenJournalToWebhook(item: unknown, instance: string): O | null {
  const it = obj(item), id = str(it.idMessage), chatId = str(it.chatId)
  if (!id || !chatId) return null
  const out = str(it.type) === 'outgoing', tm = str(it.typeMessage) || 'textMessage'
  const ext = obj(it.extendedTextMessage), text = str(it.textMessage) || str(ext.text)
  return {
    typeWebhook: out ? (it.sendByApi ? 'outgoingAPIMessageReceived' : 'outgoingMessageReceived') : 'incomingMessageReceived', instanceData: { idInstance: Number(instance) || instance }, timestamp: Number(it.timestamp) || 0, idMessage: id,
    senderData: { chatId, sender: str(it.senderId) || chatId, senderName: str(it.senderName) || str(it.senderContactName), chatName: str(it.senderName) || str(it.senderContactName) },
    messageData: { typeMessage: tm, textMessageData: { textMessage: text }, extendedTextMessageData: { text },
      ...(it.downloadUrl ? { fileMessageData: { downloadUrl: str(it.downloadUrl), caption: str(it.caption), fileName: str(it.fileName), mimeType: str(it.mimeType) } } : {}),
      ...(it.location ? { locationMessageData: obj(it.location) } : {}), ...(it.quotedMessage ? { quotedMessage: obj(it.quotedMessage) } : {}) },
  }
}
