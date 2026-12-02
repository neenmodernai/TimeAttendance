-- supabase/migrations/006_leave_tiers.sql
-- Run once in Supabase Dashboard > SQL Editor, after 005. Safe to run again.
-- Seniority-based leave: e.g. vacation 6 days in the first year, rising to 10 days.
-- tiers = [{"years": 0, "days": 6}, {"years": 5, "days": 10}]  (completed years of service on 1 Jan -> days that year)

alter table leave_types add column if not exists tiers jsonb;
alter table leave_types drop constraint if exists leave_types_tiers_check;
alter table leave_types add constraint leave_types_tiers_check
  check (tiers is null or jsonb_typeof(tiers) = 'array');

notify pgrst, 'reload schema';
