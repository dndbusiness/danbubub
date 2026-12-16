-- ════════════════════════════════════════════════════════════════════════════
-- 023 — מי כתב כל שינוי במסמכי ה-CRM (דן 17/12: "חוץ מפעולות יזומות שלי — שהמערכת לא תמחק ולא תשנה לבד").
-- written_by = שם המשתמש (dan, hadas…) או 'system'. written_via = page / job:<שם> / webhook:<שם>.
-- audit_log שומר את השורה כולה (to_jsonb(new)) — ולכן מכאן כל שינוי ביומן אומר מי ואיך. לא הרסני: עמודות חדשות, ריקות.
-- ════════════════════════════════════════════════════════════════════════════
alter table crm_docs add column if not exists written_by text;
alter table crm_docs add column if not exists written_via text;
