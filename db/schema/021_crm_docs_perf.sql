-- ════════════════════════════════════════════════════════════════════════════
-- 021 — אינדקסים לביצועים של crm_docs (דן 8/12: השרת נתקע — "canceling statement due to statement timeout"
-- ב-/api/crm/sync ובוואטסאפ). לא הרסני: רק אינדקסים, בלי שינוי בנתונים. נוצר גם אוטומטית מהשרת (lib/crm/perf.ts).
--   updated_at — משיכת השינויים (seq > X או עודכן בשתי הדקות האחרונות) הייתה סורקת את כל הטבלה בכל משיכה של כל משתמש.
--   phone / wamid — חיפוש הודעות וואטסאפ לפי מספר / מזהה הודעה (webhook, בוט, מנהל המשרד) — בלי לסרוק את כל ההודעות.
-- כאן בלי CONCURRENTLY (רץ גם בתוך טרנזקציה — db/bundle.sql); השרת עצמו יוצר אותם CONCURRENTLY כשחסרים.
-- ════════════════════════════════════════════════════════════════════════════
create index if not exists crm_docs_updated_idx on crm_docs (updated_at);
create index if not exists crm_docs_wa_phone_idx on crm_docs ((data->>'phone')) where coll in ('waMsgs', 'waAsks');
create index if not exists crm_docs_wa_wamid_idx on crm_docs ((data->>'wamid')) where coll = 'waMsgs';
