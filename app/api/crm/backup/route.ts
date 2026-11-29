import { effectiveSession } from '@/lib/crm/auth'
import { crmBackup, israelDay, recordBackupRun } from '@/lib/crm/backup'
import { gzipSync } from 'node:zlib'
import { sql } from '@/lib/db'
import type { CrmDoc } from '@/lib/crm/docs.js'
import { investDump } from '@/lib/crm/invest'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * "גבה עכשיו" בדף כשעובדים מהשרת: גיבוי מלא של ה-CRM כקובץ להורדה (harel-crm-YYYY-MM-DD.json.gz).
 * רק דן. ההורדה = עותק מחוץ לשרת, ולכן נרשמת כגיבוי תקין (runs/drive) — ?mark=0 כדי לא לרשום.
 */
export async function GET(req: Request) {
  const s = await effectiveSession(req)
  if (s?.r !== 'owner') return Response.json({ code: 'permission_denied', message: 'רק דן' }, { status: 403 })
  const now = new Date(), day = israelDay(now)
  /* ?scope=invest — רק הר-אל השקעות, לטעינה חד-פעמית במערכת הנפרדת (lib/crm/invest.ts). לא נרשם כגיבוי */
  if (new URL(req.url).searchParams.get('scope') === 'invest') {
    const rows = await sql<{ coll: string; doc_id: string; data: CrmDoc }[]>`select coll, doc_id, data from crm_docs where deleted_at is null order by coll, doc_id`
    const dump = investDump(rows, now.toISOString()), total = Object.values(dump.counts).reduce((a, n) => a + n, 0)
    return new Response(new Uint8Array(gzipSync(Buffer.from(JSON.stringify(dump), 'utf8'))), { headers: {
      'content-type': 'application/gzip', 'content-disposition': `attachment; filename="harel-invest-${day}.json.gz"`, 'cache-control': 'no-store', 'x-crm-docs': String(total) } })
  }
  const b = await crmBackup(now, day)
  if (new URL(req.url).searchParams.get('mark') !== '0') await recordBackupRun({ day, at: now.toISOString(), ok: true, via: 'download', b })
  return new Response(new Uint8Array(b.gz), { headers: {
    'content-type': 'application/gzip',
    'content-disposition': `attachment; filename="${b.name}"`,
    'cache-control': 'no-store',
    'x-crm-docs': String(b.total),
  } })
}
