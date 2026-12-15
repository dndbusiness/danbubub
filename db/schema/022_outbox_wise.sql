-- WISE — הקמת מתעניין (דן 15/12) — ערוץ נוסף בתור היציאה (הנחיה 16). לא הרסני: רק מרחיב את הרשימה.
-- השרת מריץ את אותו שינוי בעצמו בשליחה הראשונה אם חסר (lib/crm/wise.ts → ensureWiseChannel).
alter table outbox drop constraint if exists outbox_channel_check;
alter table outbox add constraint outbox_channel_check
  check (channel in ('email', 'whatsapp', 'calendar', 'drive', 'sheets', 'gmail_forward', 'sms', 'wise'));
