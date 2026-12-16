/**
 * ידני (דן 17/12: "בדוח של היום חסרים חלקים שהיו בדוח מ-24/11 — הכנסות, הוצאות, מקדמות לניסים").
 * הכספים כמו שהיו ב-13/11, ב-24/11 וב-1/12 מול היום (lib/crm/fin-snapshot.ts). רק סופר — לא משנה כלום.
 * הלוג של GitHub ציבורי: בלי שמות ובלי סכומים — כמה, מאיזה סוג, ואילו שדות. הפירוט המלא — במסך של דן (/api/crm/fin-gaps).
 */
import { finSnapshotDiff } from '@/lib/crm/fin-snapshot'
import { runJob } from './run'

export const FIN_CHECKPOINTS = ['2026-11-13T23:59:00+02:00', '2026-11-24T23:59:00+02:00', '2026-12-01T23:59:00+02:00']

export async function finGapsJob(_asOf: string) {
  return runJob('fin_gap_scan', async () => {
    const out: Record<string, unknown> = {}
    for (const at of FIN_CHECKPOINTS) {
      const d = await finSnapshotDiff(at)
      const by = (kind: string) => { const m: Record<string, number> = {}; for (const g of d.gaps.filter((x) => x.kind === kind)) { const k = g.coll + (g.coll === 'transactions' ? ':' + String(g.then.nature ?? '?') : ''); m[k] = (m[k] ?? 0) + 1 } return m }
      const keys: Record<string, number> = {}; for (const g of d.gaps.filter((x) => x.kind === 'changed')) for (const k of g.keys) keys[k] = (keys[k] ?? 0) + 1
      out[at.slice(0, 10)] = { gone: by('gone'), changed: by('changed'), changedKeys: keys, added: d.added, renamedClients: d.renamed.length, settingsKeys: d.settingsKeys }
    }
    return { rowsTouched: 0, detail: out }
  })
}
