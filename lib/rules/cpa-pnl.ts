/**
 * דוח רווח והפסד של רו"ח (דן 22/12: "תבנית דוחות על נייר המכתבים של רואה החשבון, עם אישור וחתימה שלו בכל דוח").
 * הדוח יוצא על נייר המכתבים של רואה החשבון של המשרד, עם השם ומספר הרישיון שלו, ונשלח אליו לחתימה במערכת החתימות
 * (קוד לנייד שלו + עמוד תיעוד). בלי חותמת שמודבקת כתמונה, ובלי סימנים של תוכנה או גוף אחר.
 * פונקציות טהורות: החישוב, הבדיקה, ה-HTML לעמוד ומיקום שדות החתימה.
 */

export interface PnlLine { label: string; amount: number }
export interface PnlInput {
  businessName: string; ownerName: string; idNumber: string; fileNumber?: string
  /** תקופה: מ- / עד (YYYY-MM-DD) */
  from: string; to: string
  revenue: PnlLine[]; openingInv: number; purchases: PnlLine[]; closingInv: number; expenses: PnlLine[]
}
export interface CpaProfile { name: string; license: string; office?: string; address?: string; phone?: string; email?: string }
export interface PnlTotals { revenue: number; purchases: number; cogs: number; gross: number; expenses: number; net: number }

/** שקלים שלמים (כמו בדוחות רו"ח) — עיגול רגיל */
const ils = (n: unknown) => { const v = Number(n); return Number.isFinite(v) ? Math.round(v) : 0 }
const sum = (a: PnlLine[]) => a.reduce((s, l) => s + ils(l.amount), 0)

/** עלות המכר = מלאי פתיחה + קניות − מלאי סגירה; רווח גולמי = הכנסות − עלות המכר; נקי = גולמי − הוצאות */
export function pnlTotals(p: Pick<PnlInput, 'revenue' | 'openingInv' | 'purchases' | 'closingInv' | 'expenses'>): PnlTotals {
  const revenue = sum(p.revenue), purchases = sum(p.purchases)
  const cogs = ils(p.openingInv) + purchases - ils(p.closingInv)
  const gross = revenue - cogs, expenses = sum(p.expenses)
  return { revenue, purchases, cogs, gross, expenses, net: gross - expenses }
}

export const MAX_LINES = 18
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** מה חסר / לא תקין — רשימת הודעות בעברית (ריקה = אפשר לשלוח לחתימה) */
export function pnlProblems(p: PnlInput, cpa: Partial<CpaProfile> | null | undefined): string[] {
  const out: string[] = []
  if (!String(cpa?.name ?? '').trim() || !String(cpa?.license ?? '').trim()) out.push('חסרים פרטי רואה החשבון (שם ומספר רישיון) — הגדרות ← רואה חשבון')
  if (!String(p.businessName ?? '').trim()) out.push('חסר שם העסק')
  if (!String(p.ownerName ?? '').trim()) out.push('חסר שם בעל העסק')
  if (!/^\d{5,9}$/.test(String(p.idNumber ?? '').trim())) out.push('מספר זהות / ח"פ לא תקין')
  if (!DATE.test(p.from) || !DATE.test(p.to) || p.from > p.to) out.push('התקופה לא תקינה')
  const all = [...p.revenue, ...p.purchases, ...p.expenses]
  if (!p.revenue.length) out.push('אין שורת הכנסות')
  if (all.some((l) => !String(l.label ?? '').trim())) out.push('יש שורה בלי שם')
  if (all.some((l) => !Number.isFinite(Number(l.amount)))) out.push('יש סכום לא תקין')
  if (p.revenue.length + p.purchases.length + p.expenses.length > MAX_LINES) out.push(`עד ${MAX_LINES} שורות בדוח (עמוד אחד)`)
  return out
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
/** 1,234 · שלילי בסוגריים (1,234) */
export function fmtIls(n: number): string {
  const v = Math.round(n), s = Math.abs(v).toLocaleString('en-US')
  return v < 0 ? '(' + s + ')' : s
}
const dmy = (d: string) => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4)

/** מיקום שדות החתימה של רואה החשבון בעמוד (יחסי, ראשית שמאל-למעלה) — תואם לתיבה בתחתית ה-HTML */
export const CPA_SIGN_BOX = { x: 0.07, y: 0.80, w: 0.36, h: 0.075 }
export function cpaSignFields(): { id: string; page: number; x: number; y: number; w: number; h: number; kind: 'signature' | 'name' | 'date'; signer: number; label: string; required: boolean }[] {
  const b = CPA_SIGN_BOX
  return [
    { id: 'cpa-sig', page: 0, x: b.x, y: b.y, w: b.w, h: b.h, kind: 'signature', signer: 1, label: 'חתימת רו"ח', required: true },
    { id: 'cpa-name', page: 0, x: b.x, y: b.y + b.h + 0.012, w: b.w, h: 0.026, kind: 'name', signer: 1, label: 'שם', required: true },
    { id: 'cpa-date', page: 0, x: b.x, y: b.y + b.h + 0.042, w: b.w, h: 0.026, kind: 'date', signer: 1, label: 'תאריך', required: true },
  ]
}

/** העמוד להדפסה (A4, עמוד אחד). נייר המכתבים של רואה החשבון; תיבת חתימה ריקה — החתימה נכנסת רק במערכת החתימות. */
export function pnlHtml(p: PnlInput, cpa: CpaProfile, opts: { reportId: string; preparedBy: string; createdAt: string }): string {
  const t = pnlTotals(p)
  const rows = (lines: PnlLine[]) => lines.map((l) => `<tr><td class="lbl">${esc(l.label)}</td><td class="n">${fmtIls(ils(l.amount))}</td><td></td></tr>`).join('')
  const sub = (label: string, v: number, cls = '') => `<tr class="sub ${cls}"><td class="lbl">${esc(label)}</td><td></td><td class="n">${fmtIls(v)}</td></tr>`
  const head = (s: string) => `<tr class="h"><td colspan="3">${esc(s)}</td></tr>`
  const B = CPA_SIGN_BOX
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>דוח רווח והפסד</title><style>
@page{size:A4;margin:0}*{box-sizing:border-box}html,body{margin:0}
body{width:210mm;height:297mm;position:relative;font:11pt/1.45 'DejaVu Sans',Arial,sans-serif;color:#111}
.lh{padding:12mm 16mm 6mm;border-bottom:2px solid #1f3a5f;display:flex;justify-content:space-between;align-items:flex-end;gap:10mm}
.lh b{font-size:15pt;color:#1f3a5f;display:block}.lh small{color:#444;display:block}
.meta{padding:5mm 16mm 0;display:grid;grid-template-columns:1fr 1fr;gap:1mm 10mm;font-size:10pt}
h1{text-align:center;font-size:16pt;margin:6mm 0 0}h2{text-align:center;font-size:11pt;font-weight:400;margin:1mm 0 4mm}
table{width:178mm;margin:0 16mm;border-collapse:collapse}td{padding:1.2mm 2mm}.n{direction:ltr;text-align:left;width:32mm;font-variant-numeric:tabular-nums;white-space:nowrap}
.lbl{padding-inline-start:8mm}.h td{font-weight:700;padding-top:3mm}.sub td{font-weight:700;border-top:1px solid #999}.tot td{border-top:2px solid #111;border-bottom:3px double #111;font-size:12pt}
.sig{position:absolute;left:${B.x * 100}%;top:${B.y * 100}%;width:${B.w * 100}%;height:${(B.h + 0.07) * 100}%;border:1px dashed #9aa;border-radius:2mm;font-size:8.5pt;color:#667;padding:1mm 2mm}
.foot{position:absolute;bottom:8mm;left:16mm;right:16mm;font-size:8pt;color:#555;border-top:1px solid #ccc;padding-top:2mm;display:flex;justify-content:space-between;gap:6mm}
</style></head><body>
<div class="lh"><div><b>${esc(cpa.office || ('רו"ח ' + cpa.name))}</b><small>רו"ח ${esc(cpa.name)} · מ.ר. ${esc(cpa.license)}</small>${cpa.address ? `<small>${esc(cpa.address)}</small>` : ''}</div>
<div style="text-align:left">${cpa.phone ? `<small dir="ltr">${esc(cpa.phone)}</small>` : ''}${cpa.email ? `<small dir="ltr">${esc(cpa.email)}</small>` : ''}</div></div>
<div class="meta"><div>שם העסק: <b>${esc(p.businessName)}</b></div><div>בעל העסק: <b>${esc(p.ownerName)}</b></div>
<div>מספר זהות / ח"פ: <b dir="ltr">${esc(p.idNumber)}</b></div>${p.fileNumber ? `<div>מספר תיק: <b dir="ltr">${esc(p.fileNumber)}</b></div>` : '<div></div>'}</div>
<h1>דוח רווח והפסד</h1><h2>לתקופה ${dmy(p.from)} עד ${dmy(p.to)} · בש"ח</h2>
<table>${head('הכנסות')}${rows(p.revenue)}${sub('סך הכנסות', t.revenue)}
${head('עלות המכר')}${ils(p.openingInv) ? `<tr><td class="lbl">מלאי פתיחה</td><td class="n">${fmtIls(ils(p.openingInv))}</td><td></td></tr>` : ''}${rows(p.purchases)}${ils(p.closingInv) ? `<tr><td class="lbl">מלאי סגירה</td><td class="n">${fmtIls(-ils(p.closingInv))}</td><td></td></tr>` : ''}${sub('סך עלות המכר', -t.cogs)}
${sub('רווח גולמי', t.gross)}
${head('הוצאות הנהלה וכלליות')}${rows(p.expenses)}${sub('סך הוצאות', -t.expenses)}
${sub('רווח נקי לפני מס הכנסה', t.net, 'tot')}</table>
<div class="sig">חתימת רו"ח ${esc(cpa.name)}</div>
<div class="foot"><span>הוכן ע"י ${esc(opts.preparedBy)} · ${dmy(opts.createdAt.slice(0, 10))} · מס׳ ${esc(opts.reportId)}</span><span>הדוח תקף רק עם חתימת רואה החשבון ועמוד התיעוד המצורף</span></div>
</body></html>`
}
