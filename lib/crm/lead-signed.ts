/**
 * ליד חתם על הסכם → לקוח (דן 17/12). נקרא מ-lib/sign/store.ts כשהחותם האחרון חתם על מעטפה מסוג "הסכם" שנשלחה למתעניין.
 * idempotent: ליד שכבר יש לו כרטיס לקוח חי — רק מעדכנים בכרטיס את ההסכם החתום (לא נפתח לקוח שני).
 * מה שהדף עושה אחרי "העבר לתפעול" (משימות השלב, WISE) — הדף משלים לבד כשהוא נטען (convertPending).
 */
import { sql } from '@/lib/db'
import { writeDoc } from '@/lib/crm/store'
import { clientFromSignedLead, type SignSnap } from '@/lib/rules/lead-signed'

type Doc = Record<string, unknown>
const israelDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(d)

export async function leadSignedToClient(leadId: string, env: { id: string; title: string; division: string }, signedAt: string, pdfUrl: string | null, fileId: string | null = null, now = new Date()): Promise<{ clientId: string | null; created: boolean }> {
  const [l] = await sql<{ data: Doc }[]>`select data from crm_docs where coll = 'leads' and doc_id = ${leadId} and deleted_at is null`
  if (!l || l.data.deletedAt) return { clientId: null, created: false }
  const lead: Doc = { ...l.data, id: leadId }
  if (env.division === 'realestate' || lead.division === 'realestate') return { clientId: null, created: false } /* נדל״ן — כמו היום */
  const at = now.toISOString()
  const agreement = { agreementStatus: 'signed', agreementSignedAt: signedAt, agreementSignId: env.id, ...(pdfUrl ? { agreementPdfUrl: pdfUrl } : {}), ...(fileId ? { agreementFileId: fileId } : {}) }
  /* כבר לקוח (הומר ידנית / חתם על הסכם קודם) — רק ההסכם בכרטיס */
  const existing = String(lead.clientId ?? '')
  if (existing) {
    const [c] = await sql<{ id: string }[]>`select doc_id as id from crm_docs where coll = 'clients' and doc_id = ${existing} and deleted_at is null and coalesce(data->>'deletedAt', '') = ''`
    if (c) { await writeDoc('clients/' + existing, 'update', { ...agreement, updatedAt: at }, { via: 'sign' }); await writeDoc('leads/' + leadId, 'update', { ...agreement, updatedAt: at }, { via: 'sign' }); return { clientId: existing, created: false } }
  }
  const [live] = await sql<{ id: string }[]>`select doc_id as id from crm_docs where coll = 'clients' and doc_id = ${leadId} and deleted_at is null and coalesce(data->>'deletedAt', '') = ''`
  if (live) {
    await writeDoc('clients/' + leadId, 'update', { ...agreement, updatedAt: at }, { via: 'sign' })
    await writeDoc('leads/' + leadId, 'update', { ...agreement, stage: 'won', clientId: leadId, followUp: null, updatedAt: at }, { via: 'sign' })
    return { clientId: leadId, created: false }
  }
  const snaps = (lead.signSnap as Record<string, SignSnap> | undefined) ?? {}
  const [ik] = await sql<{ kind: string | null }[]>`select data->>'kind' as kind from crm_docs where coll = 'intakes' and doc_id = ${leadId} and deleted_at is null`
  const d3 = new Date(now.getTime() + 3 * 864e5)
  const doc = clientFromSignedLead(lead, snaps[env.id] ?? null, { envId: env.id, signedAt, pdfUrl, title: env.title, intakeKind: ik?.kind ?? null, at, addDays3: israelDay(d3) })
  await writeDoc('clients/' + leadId, 'set', { ...doc, ...(fileId ? { agreementFileId: fileId } : {}), deletedAt: null }, { via: 'sign' })
  const log = Array.isArray(lead.log) ? lead.log : []
  /* ע16 (27/12): ההחתמה נספרת לאחראי על הליד ברגע המעבר ל"חתם" — ספירה בלבד */
  const wonResp = lead.stage === 'won' ? {} : { wonResp: (lead.resp as string | undefined) ?? null }
  await writeDoc('leads/' + leadId, 'update', { ...agreement, stage: 'won', clientId: leadId, wonAt: at, stageAt: at, followUp: null, updatedAt: at, ...wonResp,
    log: [{ at, by: 'sign', who: 'חתימה', auto: true, text: '✍️ חתם על "' + env.title + '" — עבר ללקוחות' }, ...log] }, { via: 'sign' })
  return { clientId: leadId, created: true }
}
