-- supabase/migrations/008_roles_passwords.sql
-- Run once in Supabase Dashboard > SQL Editor, after 007. Safe to run again.
-- Admin passwords that can be changed in the app, and what each team may do.
-- password_hash null = use OWNER_PASSWORD / ADMIN_PASSWORD from Vercel (acc and mgmt: no login until the owner sets one).
-- perms null = the defaults in src/lib/roles.ts. version goes up with each password change and signs out older sessions.
create table if not exists admin_access (
  role           text primary key check (role in ('owner','hr','acc','mgmt')),
  password_hash  text,
  version        int not null default 1,
  perms          jsonb,
  changed_at     timestamptz,
  reset_sent_at  timestamptz
);
insert into admin_access (role) values ('owner'),('hr'),('acc'),('mgmt') on conflict (role) do nothing;
alter table admin_access enable row level security;
revoke all on admin_access from anon, authenticated;

notify pgrst, 'reload schema';
