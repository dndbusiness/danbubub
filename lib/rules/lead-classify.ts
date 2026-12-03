/**
 * ליד מספק → סיווג + "הכר את הלקוח" (דן 2/12: "יסווג בתוך המערכת, יתאים את כרטיס הלקוח ואת המוצרים והפתרונות שלנו,
 * וגם בהכר את הלקוח יכניס את הפרטים לפי מה שהם שולחים").
 *
 * פונקציה טהורה. מה נעשה כאן:
 *   1. סוג התיק — נכס / רכב / עסקי: לפי שדה סוג מפורש, ואם אין — לפי מילים בקמפיין, במודעה, בהערות ובתשובות.
 *   2. שדות "הכר את הלקוח" — רק משדות שהספק שלח עם שם מוכר (סכום, שווי נכס, גיל, הכנסה, תעסוקה, BDI, רכב, עסק…).
 *      בלי ניחוש: שדה עם שם לא מוכר או ערך שלא מתפרש — לא נכנס לטופס.
 *   3. כל מה שהספק שלח (כולל מה שלא זוהה) נכתב במלל של השיחה — שם "Claude — מלא את השדות" מציע את השאר, ואדם מאשר (הנחיה 17).
 * ההתאמה למוצרים (הגופים, קרנות לעסקים, גופים לרכב) נעשית בדף מהטופס — אותה פונקציה כמו בשיחה רגילה (fundMatch / bizFit).
 */
export type LeadKind = 'property' | 'car' | 'business'
export const KIND_CTYPE: Record<LeadKind, string> = { property: 'נכסים', car: 'רכב', business: 'עסקים' }

type Answers = Record<string, string>
export interface LeadBase { name?: string; email?: string; city?: string; note?: string; campaign?: string; ad?: string; ctype?: string | null; platform?: string; answers?: Answers }

const nk = (k: string) => String(k).toLowerCase().replace(/[\s_\-.'"״׳:/()]/g, '')

/**
 * מה יש ללקוח (דן 2/12: "אם יש גם רכב וגם נכס — רכב/נכס; אם יש הכל — הכל; רק נכס — נכס"):
 * כל סוג שיש עליו סימן מפורש — בקמפיין / בסוג שנשלח, בשמות שדות מובהקים, או בתשובה חיובית ל"יש לך נכס / רכב / עסק?".
 * הסדר קבוע: נכס, רכב, עסקי.
 */
export function leadAssets(l: LeadBase): LeadKind[] {
  const has = new Set<LeadKind>(), words = (t: string) => {
    if (/רכב|car\b|vehicle|auto\b|משאית|אופנוע/i.test(t)) has.add('car')
    if (/עסק|business|ערבות מדינה|הון חוזר|עוסק|חברה בע|smb|bdsk/i.test(t)) has.add('business')
    if (/נכס|משכנתא|משכנתה|דירה|mortgage|property|real ?estate/i.test(t)) has.add('property')
  }
  words([l.ctype, l.campaign, l.ad].filter(Boolean).join(' '))
  for (const [key, val] of Object.entries(l.answers ?? {})) {
    const kk = nk(key), v = String(val ?? '').trim(); if (!v) continue
    const no = yes(v) === false || /^(אין|לא)/.test(v)
    if (/^(הערות|notes?)/.test(kk)) continue
    if (/(שוויהנכס|שווינכס|propertyvalue|יתרתמשכנתא|כתובתהנכס|סוגהנכס|propertytype)/.test(kk) && !no) has.add('property')
    if (/(hasproperty|ownproperty|ownsproperty|ישנכס|ישלךנכס|נכסיםבבעלות|נכסבבעלות|בעלנכס|ישדירה|ישלךדירה)/.test(kk) && !no && (yes(v) || pickEnum(v, PROP))) has.add('property')
    if (/(דגם|יצרן|שנתייצור|שנתרכב|שווירכב|שוויהרכב|carmodel|carmake|vehicle)/.test(kk) && !no) has.add('car')
    if (/(hascar|ownscar|ישרכב|ישלךרכב|רכבבבעלות|בעלותעלרכב)/.test(kk) && yes(v)) has.add('car')
    if (/(מחזורשנתי|מחזורעסקי|turnover|revenue|שםהעסק|ותקהעסק|סוגהעסק|businessname)/.test(kk) && !no) has.add('business')
    if (/(hasbusiness|ישעסק|ישלךעסק|בעלעסק)/.test(kk) && yes(v)) has.add('business')
  }
  return (['property', 'car', 'business'] as LeadKind[]).filter((k) => has.has(k))
}
const ASSET_HE: Record<LeadKind, string> = { property: 'נכס', car: 'רכב', business: 'עסקי' }
/** התווית: אחד — הסוג; שניים — "נכס + רכב"; שלושה — "הכל" */
export const assetsLabel = (a: LeadKind[]): string => a.length >= 3 ? 'הכל' : a.map((k) => ASSET_HE[k]).join(' + ')

/** סוג התיק. שדה סוג מפורש גובר; אחרת מילים. אין סימן — null (הדף מניח נכס, כמו היום). */
export function leadKind(l: LeadBase): LeadKind | null {
  const typed = String(l.ctype ?? '')
  const fromWords = (t: string): LeadKind | null =>
    /רכב|car\b|vehicle|auto\b|משאית|אופנוע/i.test(t) ? 'car'
      : /עסק|business|ערבות מדינה|הון חוזר|עוסק|חברה בע|smb|bdsk|turnover|revenue|מחזור שנתי|מחזור עסקי/i.test(t) ? 'business'
        : /נכס|משכנתא|משכנתה|דירה|בית|mortgage|property|home|real ?estate|איחוד/i.test(t) ? 'property' : null
  if (typed) { const k = fromWords(typed); if (k) return k }
  const head = fromWords([l.campaign, l.ad, l.note].filter(Boolean).join(' ')); if (head) return head
  /* כמה סוגים בלי קמפיין שמכריע — הבטוחה החזקה קובעת את הטופס: נכס, אחר כך עסק, אחר כך רכב */
  const as = leadAssets(l); if (as.length) return as.includes('property') ? 'property' : as.includes('business') ? 'business' : 'car'
  /* בשדות: שם של שאלה ("האם יש רכב?") הוא לא המוצר — לפי שמות שדות מובהקים, ואחר כך לפי התשובות בלבד */
  const A = Object.entries(l.answers ?? {}), keys = A.map(([k]) => nk(k))
  if (keys.some((k) => /(מחזורשנתי|מחזורעסקי|turnover|revenue|שםהעסק|ותקהעסק|סוגהעסק|businessname)/.test(k))) return 'business'
  if (keys.some((k) => /(דגם|יצרן|שנתייצור|שנתרכב|שווירכב|שוויהרכב|carmodel|carmake|vehicle)/.test(k))) return 'car'
  if (keys.some((k) => /(שוויהנכס|שווינכס|propertyvalue|יתרתמשכנתא|כתובתהנכס)/.test(k))) return 'property'
  return fromWords(A.filter(([k]) => !/^(הערות|notes?)/i.test(k.trim())).map(([, v]) => v).join(' '))
}

/** מספר מתוך טקסט חופשי: "400K", "400 אלף", "2.4 מיליון", "1,200,000 ₪" */
export function numOf(v: unknown): number | null {
  const raw = String(v ?? '').replace(/,/g, '').trim()
  const m = raw.match(/-?\d+(\.\d+)?/); if (!m) return null
  let x = Number(m[0])
  if (/מיליון|מליון|\d\s*m(?![a-z])/i.test(raw)) x *= 1e6
  else if (/אלף|\d\s*k(?![a-z])/i.test(raw)) x *= 1e3
  return Number.isFinite(x) ? Math.round(x * 100) / 100 : null
}
const yes = (v: unknown): boolean | null => {
  const t = String(v ?? '').trim().toLowerCase()
  if (/^(כן|yes|y|true|1|יש|v|✓|נכון|קיים|קיימת|קיימים)$/.test(t) || /^(כן|יש|קיים)(\s|[.,!]|$)/.test(t)) return true
  if (/^(לא|no|n|false|0|אין)$/.test(t) || /^(לא|אין)(\s|[.,!]|$)/.test(t)) return false
  return null
}
const pickEnum = (v: unknown, table: [RegExp, string][]): string | null => { const t = String(v ?? ''); for (const [re, k] of table) if (re.test(t)) return k; return null }

const EMP: [RegExp, string][] = [[/פנסי|pension|retire/i, 'pension'], [/בע["״]?מ|בעל חברה|company owner/i, 'company'], [/עצמאי|self|freelanc|עוסק/i, 'self'], [/שכיר|salar|employ/i, 'salaried'], [/קצב|allowance|ביטוח לאומי/i, 'allowance'], [/לא עובד|מובטל|unemploy/i, 'unemployed']]
const PURPOSE: [RegExp, string][] = [[/איחוד|consolidat/i, 'consolidation'], [/מחזור|refinanc/i, 'refinance'], [/שיפוץ|renovat/i, 'renovation'], [/גישור|bridge/i, 'bridge'], [/יזמ|developer|קומבינציה/i, 'developer'], [/רכיש|קניי|לקנות|purchase|buy/i, 'purchase'], [/עסק|business/i, 'business'], [/כל מטרה|any|אירוע|חתונה|בר ?מצו|בת ?מצו|חופש|לימוד|רפוא|טיפול|הוצאות|אחר/i, 'any']]
const PROP: [RegExp, string][] = [[/קבלן|למשתכן/i, 'contractor'], [/בית פרטי|קוטג|וילה|house|דו משפחתי/i, 'house'], [/קרקע|מגרש|land/i, 'land'], [/מסחרי|משרד|חנות|commercial|office/i, 'commercial'], [/יו["״]?ש|יהודה ושומרון/i, 'yosh'], [/דירה|apartment|flat/i, 'apartment']]
const BDI: [RegExp, string][] = [[/שלילי|רע|bad|negative|נמוך/i, 'bad'], [/בינוני|medium|mid/i, 'medium'], [/תקין|טוב|good|positive|גבוה|נקי/i, 'good']]
const ENTITY: [RegExp, string][] = [[/פטור|exempt/i, 'exempt'], [/מורשה|licensed/i, 'licensed'], [/בע["״]?מ|חברה|ltd|company/i, 'ltd'], [/שותפות|partner/i, 'partnership']]
const BIZP: [RegExp, string][] = [[/הון חוזר|working/i, 'working'], [/הקמ|startup|פתיחת/i, 'startup'], [/מחזור|refinanc/i, 'refinance'], [/השקע|הרחב|ציוד|invest|expan/i, 'invest']]

type Has = Set<LeadKind>
type Rule = { re: RegExp; path: (k: LeadKind, has: Has) => string | null; t: 'num' | 'text' | 'bool' | 'enum'; e?: [RegExp, string][] }
/* הסדר חשוב: הספציפי לפני הכללי (שווי רכב לפני שווי, כתובת הנכס לפני כתובת) */
const RULES: Rule[] = [
  { re: /(spouseincome|partnerincome|הכנסה.*(בןבתהזוג|בןהזוג|בתהזוג|בןזוג|בתזוג))/, path: () => 'borrowers.1.income', t: 'num' },
  { re: /(otherloans|existingloans|סכוםההלוואות|הלוואותנוספות|הלוואותנספות|הלוואותקיימות)/, path: () => 'balLoans', t: 'num' },
  { re: /(bounced|חזרושיקים|חזרוצקים|חזרותשיקים|חזרותצקים|שיקים|צקים|הוראותקבע)/, path: () => 'credit.checks', t: 'bool' },
  { re: /(bankrefus|refusedbybank|סירובמהבנק|סירובבנק|סורבבבנק)/, path: () => 'track', t: 'bool' },
  { re: /^(caryear|vehicleyear|year|שנתייצור|שנתרכב|שנתון|שנה)$/, path: (_k, h) => h.has('car') ? 'car.year' : null, t: 'num' },
  { re: /(carvalue|vehiclevalue|שווירכב|שוויהרכב|מחירון)/, path: (_k, h) => h.has('car') ? 'car.value' : null, t: 'num' },
  { re: /(carmodel|carmake|carmaker|vehicle|makemodel|יצרן|דגם|סוגרכב|רכב)/, path: (_k, h) => h.has('car') ? 'car.maker' : null, t: 'text' },
  { re: /(carlien|שעבודרכב|יתרתשעבוד)/, path: (_k, h) => h.has('car') ? 'car.lien' : null, t: 'num' },
  { re: /(propertyaddress|כתובתהנכס|מיקוםהנכס|כתובתנכס)/, path: () => 'property.address', t: 'text' },
  { re: /(propertyvalue|homevalue|assetvalue|שוויהנכס|שווינכס|שווידירה|שוויהדירה|שוויהבית|ערךהנכס)/, path: () => 'property.value', t: 'num' },
  { re: /(propertytype|hometype|סוגהנכס|סוגנכס|סוגהדירה)/, path: () => 'property.type', t: 'enum', e: PROP },
  { re: /(hasproperty|ownproperty|ownsproperty|ישנכס|ישדירה|נכסבבעלות|בעלנכס|בעלותעלנכס|ישלךנכס|ישלךדירה)/, path: (k) => k === 'business' ? 'biz.property' : null, t: 'bool' },
  { re: /(mortgagebalance|יתרתמשכנתא|יתרתהמשכנתא)/, path: () => 'balMortgage', t: 'num' },
  { re: /(mortgagepayment|החזרמשכנתא|החזרהמשכנתא)/, path: () => 'oblMortgage', t: 'num' },
  { re: /(loansbalance|totaldebt|debts|יתרתהלוואות|סךחובות|חובות|גובההחובות)/, path: () => 'balLoans', t: 'num' },
  { re: /(monthlypayments|loanpayments|החזרהלוואות|החזריםחודשיים|החזרחודשי)/, path: () => 'oblLoans', t: 'num' },
  { re: /(turnover|revenue|annualsales|מחזורשנתי|מחזורעסקי|מחזורהעסק|מחזור)/, path: (_k, h) => h.has('business') ? 'biz.turnover' : null, t: 'num' },
  { re: /(businessname|companyname|שםהעסק|שםעסק|שםהחברה)/, path: (_k, h) => h.has('business') ? 'biz.name' : null, t: 'text' },
  { re: /(businesstype|entity|סוגהעסק|סוגעסק|סוגעוסק|סוגהעוסק)/, path: (_k, h) => h.has('business') ? 'biz.entity' : null, t: 'enum', e: ENTITY },
  { re: /(employees|מספרעובדים|עובדים)/, path: (_k, h) => h.has('business') ? 'biz.employees' : null, t: 'num' },
  { re: /(businessyears|yearsinbusiness|ותקהעסק|ותקעסק|שניםבעסק)/, path: (_k, h) => h.has('business') ? 'biz.years' : null, t: 'num' },
  { re: /(seniority|ותק)/, path: () => 'borrowers.0.seniority', t: 'num' },
  { re: /(equity|הוןעצמי)/, path: (_k, h) => h.has('business') ? 'biz.equity' : null, t: 'num' },
  { re: /(guarantors|ערבים|ערב)/, path: (_k, h) => h.has('business') ? 'biz.guarantors' : null, t: 'bool' },
  { re: /(loanamount|requestedamount|amount|sum|סכוםמבוקש|סכוםההלוואה|סכוםהלוואה|סכוםהמימון|גובהההלוואה|כמהכסף|סכום)/, path: (k) => k === 'car' ? 'car.amount' : k === 'business' ? 'biz.amount' : 'request.amount', t: 'num' },
  { re: /(loanpurpose|purpose|מטרתההלוואה|מטרתהמימון|מטרה|לשמהההלוואה)/, path: (k) => k === 'business' ? 'biz.purpose' : k === 'car' ? null : 'request.purpose', t: 'enum' },
  { re: /(period|term|months|years|תקופה|חודשים|שניםלהחזר)/, path: (k) => k === 'car' ? 'car.months' : k === 'business' ? null : 'request.years', t: 'num' },
  { re: /^(age|yourage)$|גיל$/, path: () => 'borrowers.0.age', t: 'num' },
  { re: /(netincome|monthlyincome|income|salary|הכנסהנטו|הכנסהחודשית|הכנסה|משכורת|שכר)/, path: () => 'borrowers.0.income', t: 'num' },
  { re: /(employment|occupation|jobtype|worktype|תעסוקה|תעסוקתי|עיסוק|מקצוע)/, path: () => 'borrowers.0.emp', t: 'enum', e: EMP },
  { re: /(bdi|creditscore|creditrating|דירוגאשראי|דירוגbdi|ציוןאשראי|דירוג)/, path: () => 'credit.bdi', t: 'enum', e: BDI },
  { re: /(restricted|חשבוןמוגבל|מוגבל)/, path: () => 'credit.restricted', t: 'bool' },
  { re: /(execution|הוצלפ|הוצאהלפועל|הוצאהלפועל)/, path: () => 'credit.execution', t: 'bool' },
  { re: /(bankruptcy|פשיטתרגל|פשרג|כינוס)/, path: () => 'credit.bankruptcy', t: 'bool' },
  { re: /(spousename|partnername|שםבןהזוג|שםבתהזוג|בןזוג|בתזוג)/, path: () => 'borrowers.1.name', t: 'text' },
  { re: /^(address|homeaddress|כתובת|כתובתמגורים)$/, path: () => 'contact.address', t: 'text' },
  { re: /^(תז|תעודתזהות|מספרזהות|idnumber|nationalid)$/, path: () => 'borrowers.0.idNumber', t: 'text' },
]

const setPath = (o: Record<string, unknown>, path: string, v: unknown) => {
  const ks = path.split('.'); let cur: Record<string, unknown> = o
  ks.slice(0, -1).forEach((k, i) => {
    const nxt = ks[i + 1]!, isIdx = /^\d+$/.test(nxt)
    if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = isIdx ? [] : {}
    cur = cur[k] as Record<string, unknown>
  })
  cur[ks[ks.length - 1]!] = v
}

export interface LeadIntake { kind: LeadKind; assets: LeadKind[]; intake: Record<string, unknown>; paths: string[]; interests: string[]; freeText: string }
/**
 * ליד (אחרי leadFromPayload) → "הכר את הלקוח" מלא במה שהספק שלח במפורש + מלל לכל השאר.
 * דן 2/12: "הכל נכנס לי ברכב — אני רוצה שיכנס בנכס, כולם, עם תוספת סיווגים": התיק תמיד נכס;
 * רכב / עסק (מהקמפיין, מהסוג של החיבור או מהתשובות) — סיווגים נוספים, ופרטי הרכב / העסק נשמרים בטופס.
 */
export function intakeFromLead(l: LeadBase, at: string): LeadIntake {
  const k: LeadKind = 'property', kind = k, A = l.answers ?? {}, has: Has = new Set(leadAssets(l))
  const x: Record<string, unknown> = { kind: k, borrowers: [{}, {}], request: {}, property: {}, credit: {}, contact: {} }
  if (has.has('car')) x.car = {}
  if (has.has('business')) x.biz = { on: true }
  const paths: string[] = []
  const put = (p: string, v: unknown) => { if (v == null || v === '' || paths.includes(p)) return; setPath(x, p, v); paths.push(p) }
  if (l.name) setPath(x, 'borrowers.0.name', String(l.name).slice(0, 120))
  if (l.email) setPath(x, 'contact.email', String(l.email).slice(0, 200))
  const src = [l.platform, l.campaign].filter(Boolean).join(' · '); if (src) setPath(x, 'contact.source', src.slice(0, 200))
  const interests: string[] = []
  for (const [key, val] of Object.entries(A)) {
    const kk = nk(key); if (!kk || val == null || String(val).trim() === '') continue
    /* "מעוניין ב…? כן" — מה הלקוח ביקש (החזר מס, תיקון BDI…): נרשם כבקשה, לא כשדה */
    if (/^(מעוניין|מעוניינת|interested)/.test(kk)) { if (yes(val)) interests.push(String(key).replace(/^\s*(מעוניין|מעוניינת|מעוניינים|interested in)\s*(ב|ל)?/i, '').replace(/[?？]/g, '').trim()); continue }
    /* הערות — מלל חופשי. רק שווי נכס מפורש ("דירה בשווי 2,400,000") נלקח; כל השאר נשאר במלל ל-Claude */
    if (/^(הערות|notes?)/.test(kk)) {
      if (/נכס|דירה|בית|property/.test(kk + ' ' + val)) { const m = String(val).replace(/,/g, '').match(/שווי[^\d]{0,25}(\d[\d.]*\s*(מיליון|מליון|אלף|k|m)?)/i); const v = m ? numOf(m[1]) : null; if (v && v >= 100000) put('property.value', v) }
      continue
    }
    /* "יש לך נכסים? דירה" — סוג הנכס; "כן" לעסק — יש נכס לשעבוד */
    if (/(hasproperty|ownproperty|ישנכס|ישלךנכס|נכסיםבבעלות|נכסבבעלות|בעלנכס)/.test(kk)) {
      const t = pickEnum(val, PROP); if (t) put('property.type', t)
      if (has.has('business')) { const b = t ? true : yes(val); if (b != null) put('biz.property', b) }
      continue
    }
    const r = RULES.find((q) => q.re.test(kk)); if (!r) continue
    const p = r.path(k, has); if (p === 'track') { if (yes(val)) put('track', 'nonbank'); continue }
    if (!p || paths.includes(p)) continue
    if (r.t === 'num') { const v = numOf(val); if (v != null && v >= 0) put(p, v) }
    else if (r.t === 'bool') { const v = yes(val); if (v != null) put(p, v) }
    else if (r.t === 'enum') {
      const v = pickEnum(val, r.e ?? PURPOSE); if (v) put(p, v)
      /* מטרה עסקית ("הון חוזר") — לפרטי העסק */
      else if (p === 'request.purpose' && has.has('business')) { const b = pickEnum(val, BIZP); if (b) put('biz.purpose', b) }
    }
    else if (yes(val) == null) put(p, String(val).trim().slice(0, 300)) /* "יש רכב: כן" — לא שם של רכב */
  }
  const lines = Object.entries(A).map(([key, v]) => '• ' + key + ': ' + String(v).trim()).filter((s) => s.length > 4)
  const head = 'פרטים מהליד' + (l.platform ? ' של ' + l.platform : '') + ' (' + at.slice(0, 10) + ')'
  const freeText = [head + ':', ...(l.campaign ? ['• קמפיין: ' + l.campaign] : []), ...(l.ad ? ['• מודעה: ' + l.ad] : []), ...(l.city ? ['• עיר: ' + l.city] : []), ...lines, ...(l.note ? ['• הערות: ' + l.note] : [])].join('\n')
  const assets = ['property', ...has]
  return { kind, assets: (['property', 'car', 'business'] as LeadKind[]).filter((q) => assets.includes(q)), intake: x, paths, interests, freeText: lines.length || l.note || l.campaign || l.city ? freeText : '' }
}
