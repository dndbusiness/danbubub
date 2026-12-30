/**
 * מסמכי ה-CRM על השרת (טבלה crm_docs, סכימה 015). כל כתיבה עוברת דרך withActor
 * כדי שיומן השינויים (audit_log) יידע מי כתב.
 */
import { guardChange, isGuarded } from '@/lib/rules/change-guard'
import { sql, withActor } from '@/lib/db'
import { ensureCrmIndexes } from '@/lib/crm/perf'
import { applySet, applyUpdate, docsFromDump, parsePath, type BackupDump, type CrmDoc } from '@/lib/crm/docs.js'
import { KEEP_ABSENT, protectDoc } from '@/lib/rules/crm-diff'
import { fillOnlyLead, isSheetCreateWrite } from '@/lib/rules/lead-sheet-guard'
import { apiSupOf, stampLead } from '@/lib/rules/lead-origin'
import { isOwnerSession, memberId, pickMember, type CrmSession } from '@/lib/crm/auth'

export interface Change { coll: string; id: string; seq: number; data: CrmDoc | null }

/**
 * כל מה שהשתנה אחרי seq — כולל מחיקות (data = null). הדף מושך את זה כל כמה שניות.
 * seq נקבע בתוך הטרנזקציה ונראה רק בסיומה: כתיבה שהתחילה קודם ומסתיימת אחרי כתיבה מאוחרת יותר
 * הייתה מקבלת seq נמוך ממה שהדף כבר ראה — ונעלמת. לכן מוחזרות שוב גם הכתיבות של שתי הדקות
 * האחרונות (הדף מתעלם ממה שלא השתנה).
 */
/**
 * דף אחד של שינויים אחרי seq. דן 13/12 "למה לא עובד לי מהטלפון": טעינה ראשונה (מהטלפון — בלי לשונית פתוחה) מושכת הכל מ-0;
 * 5000 מסמכים בדף (הודעות וואטסאפ, מיילים, שיחות) עברו את תקרת התשובה של Vercel (4.5MB) והדף נתקע על "טוען…".
 * לכן: הדף נחתך גם לפי גודל (maxBytes, תמיד לפחות מסמך אחד), ובטעינה ראשונה לא שולחים מסמכים שנמחקו (לדף אין מה למחוק).
 */
export const SYNC_PAGE_BYTES = 2_500_000
export async function changesSince(after: number, colls: string[] | null, limit = 5000, maxBytes = SYNC_PAGE_BYTES): Promise<{ changes: Change[]; more: boolean }> {
  void ensureCrmIndexes() /* פעם אחת לשרת — אינדקס על updated_at, בלעדיו המשיכה סורקת את כל הטבלה */
  type Row = { coll: string; doc_id: string; seq: string; data: CrmDoc | null; deleted: boolean; cum: string }
  const toChange = (r: Row): Change => ({ coll: r.coll, id: r.doc_id, seq: Number(r.seq), data: r.deleted ? null : r.data })
  /* מה שחדש אחרי seq — לפי הסדר, נחתך לפי כמות ולפי גודל. בטעינה ראשונה בלי מסמכים שנמחקו */
  const fresh = await sql<Row[]>`
    select coll, doc_id, seq::text, data, deleted, (sum(len) over (order by t.seq))::text as cum from (
      select coll, doc_id, seq, case when deleted_at is null then data end as data, deleted_at is not null as deleted,
        case when deleted_at is null then octet_length(data::text) else 64 end as len
      from crm_docs
      where seq > ${after} and (${after} > 0 or deleted_at is null)
        and (${colls}::text[] is null or coll = any(${colls}::text[]))
      order by seq limit ${limit + 1}) t
    order by t.seq` /* t.seq — המספר. "order by seq" לבד ממיין לפי seq::text שבשורת הבחירה ("10000" לפני "3"), והדף דילג על מסמכים ישנים (דן 17/12) */
  const out: Change[] = []; let more = false
  for (const r of fresh) { if (out.length >= limit || (out.length && Number(r.cum) > maxBytes)) { more = true; break } out.push(toChange(r)) }
  /* שוב מה שנכתב בשתי הדקות האחרונות (כתיבה שהתחייבה אחרי שמישהו כבר משך seq גבוה יותר) — לא חוסם את ההתקדמות, ובתקרת גודל משלו */
  if (after > 0) {
    const again = await sql<Row[]>`
      select coll, doc_id, seq::text, data, deleted, (sum(len) over (order by t.seq desc))::text as cum from (
        select coll, doc_id, seq, case when deleted_at is null then data end as data, deleted_at is not null as deleted,
          case when deleted_at is null then octet_length(data::text) else 64 end as len
        from crm_docs
        where seq <= ${after} and updated_at > now() - interval '2 minutes'
          and (${colls}::text[] is null or coll = any(${colls}::text[]))
        order by seq desc limit 500) t
      order by t.seq`
    const re = again.filter((r) => Number(r.cum) <= maxBytes / 2).map(toChange)
    if (re.length) out.unshift(...re)
  }
  return { changes: out, more }
}

export type WriteOp = 'set' | 'update' | 'delete'
/** מי כותב — נשמר בשורה ולכן ביומן השינויים (023). בלי — 'system' (ג'וב / webhook) */
export interface WriteMeta { by?: string; via?: string; guard?: boolean; approved?: boolean; page?: boolean }
/** שינוי שמוחק / מחליף תוכן בלי אישור (lib/rules/change-guard.ts) — הכתיבה לא נעשית */
export class ApprovalRequired extends Error { code = 'approval_required'; reasons: string[]; constructor(reasons: string[]) { super('נדרש קוד אישור: ' + reasons.join(' · ')); this.reasons = reasons } } /* בלי parameter property — scripts/*.mjs רצים ב---experimental-strip-types */
let writerCols: Promise<boolean> | null = null
/** עמודות "מי כתב" (023) קיימות? רק בדיקה. 27/12: כאן היה גם alter table — נעילה מלאה של crm_docs בנתיב השמירה (רץ ב-09:03:30),
 *  שמחכה לכל טרנזקציה פתוחה וחוסם כל קריאה וכתיבה אחריו. העמודות נוספות רק מהסכימה (db/schema/023). חסרות → כותבים בלי "מי" — הכתיבה עצמה לא נפגעת */
export function ensureWriterCols(): Promise<boolean> {
  return (writerCols ??= (async () => {
    const [r] = await sql<{ n: number }[]>`select count(*)::int as n from pg_attribute where attrelid = to_regclass('crm_docs') and attname in ('written_by', 'written_via') and not attisdropped`
    if ((r?.n ?? 0) < 2) { console.error('crm_docs writer cols: missing — run db/schema/023'); writerCols = null; return false }
    return true
  })().catch((e) => { console.error('crm_docs writer cols:', (e as Error).message); writerCols = null; return false }))
}
/** 27/12: גבולות לטרנזקציה של שמירה, בצד המסד (רק לטרנזקציה הזו — set_config(..., true)): שאילתה עד 20 שנ׳, המתנה לנעילה עד 10 שנ׳,
 *  וטרנזקציה שהשרת "נעלם" באמצעה נסגרת אחרי 30 שנ׳ ומשחררת את הנעילות. קודם: 3 טרנזקציות נשארו פתוחות 5 דקות (08:58–09:03). */
export const TX_LIMITS = { statement_timeout: '20s', lock_timeout: '10s', idle_in_transaction_session_timeout: '30s' } as const

export async function writeDoc(path: string, op: WriteOp, data: unknown, meta: WriteMeta = {}): Promise<{ seq: number }> {
  const p = parsePath(path)
  const wcols = await ensureWriterCols()
  const by = (meta.by || 'system').slice(0, 64), via = (meta.via || 'system').slice(0, 64)
  if (!p) throw Object.assign(new Error('נתיב לא חוקי'), { code: 'invalid_argument' })
  const [coll, id] = p
  return withActor(async (tx) => {
    await tx`select set_config('statement_timeout', ${TX_LIMITS.statement_timeout}, true), set_config('lock_timeout', ${TX_LIMITS.lock_timeout}, true),
      set_config('idle_in_transaction_session_timeout', ${TX_LIMITS.idle_in_transaction_session_timeout}, true)`
    /* דן 17/12: "המערכת לעולם לא תשכח לקוח / ליד / כסף" — מחיקה ושינוי תוכן: מהדף רק עם קוד אישור; מהמערכת עצמה (ג׳ובים) מחיקה — אף פעם.
       נבדק על הגרסה הסופית (אחרי protectDoc), כדי ששדה שהשרת שומר ממילא לא ייחשב "נמחק" */
    const guard = (prev: CrmDoc | null, prevRowDeleted: boolean, nextDoc: CrmDoc | null) => {
      if (!isGuarded(coll)) return
      const r = guardChange(coll, prev, nextDoc, { op, prevRowDeleted })
      if (!r.needs) return
      /* CRM_GUARD_DRYRUN (בדיקות בלבד): לא חוסם — רק רושם ביומן השרת מה היה דורש קוד, כדי לראות מה בעבודה הרגילה נוגע בתוכן */
      if (meta.page) { /* כתיבה של אדם מהדף: בלי קוד מוגדר (פיתוח / מערכת ההשקעות) — אין שומר; עם קוד — רק באישור */
        if (!meta.guard || meta.approved) return
        if (process.env.CRM_GUARD_DRYRUN === '1') { console.warn('[guard-dryrun]', coll + '/' + id, op, r.reasons.join(' | ')); return }
        throw new ApprovalRequired(r.reasons)
      }
      /* המערכת עצמה (ג׳ובים, webhooks) — מחיקה של לקוח / ליד / כסף אף פעם */
      if (via !== 'restore' && r.reasons.some((x) => /^מחיקת (לקוח|ליד|רשומה כספית)$/.test(x))) throw new ApprovalRequired(r.reasons)
    }
    if (op === 'delete') {
      if (isGuarded(coll)) { const [g] = await tx<{ data: CrmDoc; deleted: boolean }[]>`select data, deleted_at is not null as deleted from crm_docs where coll = ${coll} and doc_id = ${id}`; guard(g?.data ?? null, !!g?.deleted, null) }
      const [r] = await tx<{ seq: string }[]>`
        update crm_docs set deleted_at = now(), seq = nextval('crm_docs_seq')${wcols ? tx`, written_by = ${by}, written_via = ${via}` : tx``}
        where coll = ${coll} and doc_id = ${id} and deleted_at is null returning seq::text`
      return { seq: r ? Number(r.seq) : 0 }
    }
    /* הגרסה הנוכחית — גם אם נמחקה: עדכון למסמך שנמחק לא יוצר "בדל" רק עם השדות של העדכון (דן 17/12) */
    const [cur] = await tx<{ data: CrmDoc; deleted: boolean }[]>`
      select data, deleted_at is not null as deleted from crm_docs where coll = ${coll} and doc_id = ${id} for update`
    /* דן 30/12: "ליד חדש" מסנכרון הטבלה על ליד שכבר קיים (מסך שלא החזיק את כל הלידים) — רק משלים חסרים, לא דורס סטטוס / אחראי / הערה */
    if (coll === 'leads' && op === 'set' && cur && !cur.deleted && cur.data && isSheetCreateWrite(data)) {
      const g = fillOnlyLead(cur.data as Record<string, unknown>, data as Record<string, unknown>)
      if (g.kept.length) console.warn('[sheet-guard]', 'leads/' + id, by, 'kept:', g.kept.join(','))
      data = g.doc
    }
    let next = protectDoc(cur?.data ?? null, op === 'update' ? applyUpdate(cur?.data ?? null, data) : applySet(data), op === 'set' && KEEP_ABSENT.has(coll)) as CrmDoc
    /* דן 25/12: "לא לגרוס כלום מכל מקור" — הספק המקורי של ליד נקבע פעם אחת ולא משתנה; כל שינוי בשיוך נרשם ב-srcHist */
    if (coll === 'leads') {
      const prevD = (cur?.data ?? null) as Record<string, unknown> | null, nd = next as unknown as Record<string, unknown>
      const needApi = !prevD && !(nd.origin && typeof nd.origin === 'object') && nd.source === 'api'
      const apiSup = needApi ? apiSupOf((await tx<{ data: Record<string, unknown> }[]>`select data from crm_docs where coll = 'settings' and doc_id = 'main' and deleted_at is null`)[0]?.data) : null
      next = stampLead(prevD, nd, { at: new Date().toISOString(), by, apiSup }) as unknown as CrmDoc
    }
    /* update לא מחיה מסמך שנמחק (עותק ישן בלשונית אחרת, webhook על ליד שנמחק) — נשמר, אבל נשאר מחוק. set (שחזור) — מחיה */
    guard(cur?.data ?? null, !!cur?.deleted, next)
    const keepDeleted = op === 'update' && !!cur?.deleted
    const [r] = wcols ? await tx<{ seq: string }[]>`
      insert into crm_docs (coll, doc_id, data, source, created_by, written_by, written_via)
      values (${coll}, ${id}, ${tx.json(next as never)}, 'app', current_actor(), ${by}, ${via})
      on conflict (coll, doc_id) do update
        set data = excluded.data, source = 'app', deleted_at = case when ${keepDeleted} then crm_docs.deleted_at else null end, seq = nextval('crm_docs_seq'),
            written_by = excluded.written_by, written_via = excluded.written_via
      returning seq::text` : await tx<{ seq: string }[]>`
      insert into crm_docs (coll, doc_id, data, source, created_by)
      values (${coll}, ${id}, ${tx.json(next as never)}, 'app', current_actor())
      on conflict (coll, doc_id) do update
        set data = excluded.data, source = 'app', deleted_at = case when ${keepDeleted} then crm_docs.deleted_at else null end, seq = nextval('crm_docs_seq')
      returning seq::text`
    return { seq: Number(r?.seq ?? 0) }
  })
}

/** קיים בכלל — גם אם נמחק. ליד חדש מוואטסאפ / מהמרכזייה לא נכתב (set) על מזהה של ליד שנמחק: זה היה מחזיר אותו בלי ההיסטוריה שלו */
export async function docIdTaken(coll: string, id: string): Promise<boolean> {
  const [r] = await sql<{ n: number }[]>`select count(*)::int as n from crm_docs where coll = ${coll} and doc_id = ${id}`
  return (r?.n ?? 0) > 0
}
/** מזהה פנוי: id, ואם תפוס (גם ע״י מסמך שנמחק) — id-2, id-3… */
export async function freeDocId(coll: string, id: string): Promise<string> {
  for (let i = 1; i < 50; i++) { const cand = i === 1 ? id : id + '-' + i; if (!(await docIdTaken(coll, cand))) return cand }
  return id + '-' + Date.now().toString(36)
}

export interface MirrorResult { total: number; written: number; unchanged: number; removed: number; colls: string[] }

export type CrmMode = 'mirror' | 'live'

/** 'live' = עובדים מכאן והשרת הוא המקור; עד אז — שכפול מהדף ב-Claude. */
export async function crmMode(): Promise<CrmMode> {
  const [r] = await sql<{ value: unknown }[]>`select value from settings where key = 'crm_mode'`
  return r?.value === 'live' ? 'live' : 'mirror'
}

export async function setCrmMode(mode: CrmMode): Promise<void> {
  await withActor((tx) => tx`
    insert into settings (key, value, description, updated_by) values ('crm_mode', ${tx.json(mode as never)}, 'mirror = שכפול מהדף ב-Claude · live = עובדים מכאן', current_actor())
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`)
}

/**
 * שכפול מהגיבוי של הדף ב-Claude. idempotent (הנחיה 9): מסמך זהה לא נכתב שוב,
 * ומה שנמחק שם מסומן deleted_at כאן — באוספים שהגיבוי מכיל בלבד.
 * אחרי המעבר (crm_mode = live) גיבוי ישן היה דורס עבודה שנעשתה כאן — נדחה, אלא אם force (שחזור מכוון).
 */
export async function importMirror(dump: BackupDump, opts: { force?: boolean } = {}): Promise<MirrorResult> {
  const { docs, colls } = docsFromDump(dump)
  if (!opts.force && (await crmMode()) === 'live') throw Object.assign(new Error('המעבר כבר בוצע — עובדים מהמערכת הזו, וגיבוי מהדף ב-Claude היה דורס את מה שנעשה כאן'), { code: 'failed_precondition' })
  return withActor(async (tx) => {
    let written = 0
    // במנות: שאילתה לכל מסמך = אלפי סבבים מול מסד מרוחק, מעבר לתקרת הזמן של פונקציה בענן.
    // מפתח כפול באותה מנה נדחה ב-ON CONFLICT — לכן אחד לכל מפתח (האחרון גובר).
    const rows = [...new Map(docs.map((d) => [d.coll + '/' + d.id, { coll: d.coll, doc_id: d.id, data: d.data }])).values()]
    for (let i = 0; i < rows.length; i += 200) {
      const r = await tx`
        insert into crm_docs (coll, doc_id, data, source, created_by)
        select x.coll, x.doc_id, x.data, 'mirror', current_actor()
        from jsonb_to_recordset(${tx.json(rows.slice(i, i + 200) as never)}) as x(coll text, doc_id text, data jsonb)
        on conflict (coll, doc_id) do update
          set data = excluded.data, source = 'mirror', deleted_at = null, seq = nextval('crm_docs_seq')
          where crm_docs.data is distinct from excluded.data or crm_docs.deleted_at is not null`
      written += r.count
    }
    /* דן 17/12: "לא לבצע מחיקות כלל" — מה שחסר בקובץ הגיבוי לא נמחק כאן (קובץ ישן / חלקי היה מוחק עבודה) */
    const gone = { count: 0 }
    await tx`
      insert into settings (key, value, updated_by) values ('crm_mirror_last', ${tx.json({ at: new Date().toISOString(), exportedAt: dump.exportedAt ?? null, total: rows.length } as never)}, current_actor())
      on conflict (key) do update set value = excluded.value`
    return { total: rows.length, written, unchanged: rows.length - written, removed: gone.count, colls }
  })
}

/** מי הבעלים בדף — המזהה שהדף ב-Claude נתן לדן (נשמר במסמכי team), כדי ש"by" יישאר עקבי. */
/**
 * מי נכנס — לפי עוגיית הכניסה האישית. דן (בעלים) = ownerIdentity. כל עובד אחר = חבר הצוות שלו
 * (team/* עם resp = שם המשתמש שלו), כדי ש-S.me בדף יהיה הוא ולא דן: "נוצר על ידי", יום העבודה (days/*),
 * "התיקים שלי", התראות. אין עדיין חבר צוות — נוצר בכניסה הבאה (ensureMember).
 */
export async function sessionIdentity(s: CrmSession | null): Promise<{ id: string; name: string }> {
  if (!s || isOwnerSession(s)) return ownerIdentity()
  const rows = await sql<{ doc_id: string; data: CrmDoc }[]>`
    select doc_id, data from crm_docs where coll = 'team' and deleted_at is null and data->>'resp' = ${s.k}`
  return pickMember(rows.map((r) => ({ docId: r.doc_id, ...(r.data as { userId?: string; label?: string; name?: string }) })), s)
}

/** בכניסה של עובד: אם אין לו חבר צוות — יוצרים אחד, קשור לשם המשתמש שלו (כמו שהדף עשה ב-Claude בכניסה הראשונה). */
export async function ensureMember(s: CrmSession): Promise<void> {
  if (isOwnerSession(s)) return
  const [t] = await sql<{ doc_id: string }[]>`
    select doc_id from crm_docs where coll = 'team' and deleted_at is null and data->>'resp' = ${s.k} limit 1`
  if (t) return
  const id = memberId(s.k)
  await writeDoc('team/' + id, 'set', { id, userId: id, resp: s.k, label: s.l || s.k, role: '', linkedBy: 'login', createdAt: new Date().toISOString() })
}

export async function ownerIdentity(): Promise<{ id: string; name: string }> {
  const env = process.env.CRM_OWNER_ID
  const [t] = await sql<{ doc_id: string; data: CrmDoc }[]>`
    select doc_id, data from crm_docs where coll = 'team' and deleted_at is null
      and (${env ?? null}::text is not null and doc_id = ${env ?? null} or data->>'resp' = 'dan')
    order by (doc_id = ${env ?? ''}) desc limit 1`
  return { id: t?.doc_id ?? env ?? 'owner', name: process.env.CRM_OWNER_NAME ?? 'דן' }
}
