-- supabase/migrations/005_owner_summary.sql
-- Run once in Supabase Dashboard > SQL Editor, after 004. Settings only, no table changes. Safe to run again.

-- For now: everything goes to HR; the owner gets only the half-month summary (pending HR changes are listed in it).
update settings
   set value = value || '{"owner_summary": true, "change_to_owner": false}'::jsonb
 where key = 'notifications';

-- Emails meant for staff (leave results, punch reminders) go to HR instead
insert into settings (key, value) values ('staff_mail_to', '"hr"')
on conflict (key) do update set value = excluded.value;

notify pgrst, 'reload schema';
