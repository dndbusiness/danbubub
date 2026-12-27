/**
 * ע23 (הרשימה האדומה, 27/12): מייל, ת״ז וכתובת מהטופס / ההסכם החתום → כרטיס הלקוח — **רק לשדה ריק, ורק אחרי לחיצה**.
 * פונקציה טהורה: מקבלת את הכרטיס ואת מה שהחותמים הזינו, ומחזירה הצעות. לא כותבת כלום — הדף כותב רק כשלוחצים "הכנס".
 * חותם 1 = הלקוח · חותם 2 = בן/בת הזוג (כמו signPerson בדף). מהחתימה האחרונה לכל שדה.
 */
import { isValidIsraeliId } from './sign'

export interface SignedPerson { order: number; idNumber?: string | null; email?: string | null; address?: string | null; title: string; signedAt: string }
export interface FillSuggestion { field: string; label: string; value: string; order: number; title: string; signedAt: string }

const FIELDS: Record<number, [field: string, label: string, kind: 'id' | 'email' | 'address'][]> = {
  1: [['idNumber', 'ת״ז', 'id'], ['email', 'מייל', 'email'], ['address', 'כתובת', 'address']],
  2: [['spouseId', 'ת״ז בן/בת הזוג', 'id'], ['spouseEmail', 'מייל בן/בת הזוג', 'email']],
}
const empty = (v: unknown) => String(v ?? '').trim() === ''
function clean(kind: 'id' | 'email' | 'address', raw: unknown): string {
  const s = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim()
  if (kind === 'id') { const d = s.replace(/\D/g, ''); return d && isValidIsraeliId(d) ? d.padStart(9, '0') : '' }
  if (kind === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? s.toLowerCase().slice(0, 200) : ''
  return s.replace(/[^\p{L}\p{N}]/gu, '').length >= 4 ? s.replace(/\s+/g, ' ').slice(0, 200) : ''
}

export function signFillSuggest(card: Record<string, unknown> | null | undefined, people: SignedPerson[]): FillSuggestion[] {
  if (!card) return []
  const out: FillSuggestion[] = [], seen = new Set<string>()
  const sorted = [...people].sort((a, b) => String(b.signedAt).localeCompare(String(a.signedAt)))
  for (const p of sorted) for (const [field, label, kind] of FIELDS[p.order] ?? []) {
    if (seen.has(field) || !empty(card[field])) continue
    const value = clean(kind, kind === 'id' ? p.idNumber : kind === 'email' ? p.email : p.address)
    if (!value) continue
    seen.add(field); out.push({ field, label, value, order: p.order, title: p.title, signedAt: p.signedAt })
  }
  const order = ['idNumber', 'email', 'address', 'spouseId', 'spouseEmail']
  return out.sort((a, b) => order.indexOf(a.field) - order.indexOf(b.field))
}
