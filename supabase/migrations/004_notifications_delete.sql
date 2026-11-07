-- supabase/migrations/004_notifications_delete.sql
-- Run once in Supabase Dashboard > SQL Editor, after 003. Safe to run again.

-- 1) Per-notification switches (replaces the single remind_enabled switch; its value is carried over)
insert into settings (key, value)
select 'notifications', jsonb_build_object(
  'leave_to_hr', true, 'leave_result_to_staff', true,
  'morning_staff', r, 'morning_hr', r, 'evening_staff', r, 'evening_hr', r,
  'staff_banner', true, 'change_to_owner', true)
from (select coalesce((select (value)::text::boolean from settings where key = 'remind_enabled'), true) as r) s
on conflict (key) do nothing;

-- 2) HR may ask the owner to permanently delete an ex-employee
alter table change_requests drop constraint if exists change_requests_kind_check;
alter table change_requests add constraint change_requests_kind_check
  check (kind in ('leave_type','employee_quota','delete_employee'));

notify pgrst, 'reload schema';
