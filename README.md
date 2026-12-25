<!-- README.md -->
# Time Attendance & Leave (v3) – Next.js + Supabase on Vercel

Replaces Google Form + Apps Script + Sheets. Staff UI at `/`, admin at `/admin`.

## 1. Supabase (once)
1. Create a project. Dashboard → **SQL Editor** → run `supabase/migrations/001_init.sql`, then `002_hr_features.sql`, then `003_leave_quotas_owner.sql`, then `004_notifications_delete.sql`, then `005_owner_summary.sql`, then `006_leave_tiers.sql`, then `007_requests_line_test.sql`, then `008_roles_passwords.sql`.
2. Project Settings → API: copy the **Project URL** and the **service_role** key (server only!).

## 2. Local setup + import your old data
```bash
npm install
cp .env.example .env.local          # fill in the values (see comments inside)
python3 scripts/build_import.py path/to/Responses.xlsx path/to/old/index.html   # already done once -> data/import.json
npm run import                       # prints a count check; must say "Import verified"
npm run dev                          # http://localhost:3000
```
`data/import.json` holds staff emails/phones and PIN hashes: it is git-ignored. Do not commit it.

## 3. Deploy
Push to GitHub → Vercel → import repo → add the same env vars → Deploy.

## 4. Check the database is locked (anon key must get nothing)
```bash
curl "https://YOUR-PROJECT.supabase.co/rest/v1/employees?select=name" -H "apikey: YOUR_ANON_KEY" -H "Authorization: Bearer YOUR_ANON_KEY"
```
Expected: an error like `permission denied for table employees` (not rows, not even `[]`).

## 5. Cut-over (no data loss)
1. Pick a quiet moment. Re-download the Sheet as .xlsx, re-run `build_import.py` and `npm run import` – it is idempotent (rows are keyed `sheet:<row number>`), so only new rows are added and PINs you have reset are never overwritten.
2. Google Form → Responses → turn off **Accepting responses** so nobody punches into the old system.
3. Send staff the Vercel link. Keep the old Sheet as a read-only archive.

## Changing rules later
- Late time, work days, holidays, HR email: `/admin/settings`.
- Work sites / radius: Supabase → Table Editor → `sites`.

## HR features
- **Leave → HR email:** every new request emails HR (Settings → HR email) with Approve / Deny buttons. The link opens a confirmation page (works without login, token expires in 14 days, scanners that pre-open links cannot approve). The employee is emailed the result if they gave an email. Needs `GMAIL_USER` + `GMAIL_APP_PASSWORD`.
- **No-punch reminders:** `vercel.json` runs `/api/cron/remind` at ~09:30 (no check-in) and ~19:00 (no check-out) Bangkok time on Mon–Sat. Staff with an email get a reminder, HR gets the list. Work days/holidays/leave are respected. Vercel Hobby cron fires "sometime within the scheduled hour" (not to the minute) and allows 2 daily jobs. Needs `CRON_SECRET`. Staff also see a red banner in the app once it is past the late time.
- **HR area:** `/admin` (bookmark it; also reachable from the secret menu). Tabs: ภาพรวม (today + on-time/late/leave %, rankings, charts, CSV), ใบลา, รายบุคคล (one person's month), พนักงาน, ตั้งค่า. `← หน้าลงเวลา` returns to the staff app.
- **Who opens what:** triple-tap the version number (`v3.2.0`) → HR login. HR password (`ADMIN_PASSWORD`) = HR access; owner password (`OWNER_PASSWORD`) = everything, including approving HR's policy changes. Triple-tap the © footer line → developer menu, owner password only. Version history, PIN hash generator, diagnostics (DB speed, email/cron configured), test email, reminder dry-run, live console log.

## Leave limits (v3.2)
- `/admin/leave-types`: each leave type has a yearly limit (calendar year, by start date; blank = unlimited) and a "ลาเกินได้" switch. Defaults: sick 30 (can go over, flagged), personal 3, vacation 6 — based on the Thai Labour Protection Act minimums; confirm against company policy.
- Per-employee limits override the default (e.g. extra vacation with seniority).
- Staff see their remaining balance on the home screen, on each leave-type button, and in history; a request past the limit is blocked (or flagged when "ลาเกินได้" is on). Pending requests count against the balance.
- HR can change the type of a single request on the ใบลา tab (direct, no approval).
- Changing types or limits as HR creates a request in `/admin/approvals`; the owner is emailed (`OWNER_EMAIL`) and approves there or from the email link. Owner changes apply immediately and are logged.

## Notifications and deleting ex-employees (v3.3)
- `/admin/settings` → การแจ้งเตือน: one switch per notification (leave email to HR, result email to staff, morning/evening reminders to staff, morning/evening lists to HR, in-app banner, owner approval email). HR and owner can change them; only the owner can switch off the owner email.
- `/admin/employees`: switched-off employees get a "ลบถาวร…" link. The confirmation page shows what will be lost, offers a CSV of the person's full history, and requires typing their full name. Owner deletes immediately; HR's delete goes to the owner for approval. Deleting removes their punches, leave requests, personal leave limits and PIN.

## Who gets which email (v3.4)
- `/admin/settings` → การแจ้งเตือน → "อีเมลที่ปกติส่งถึงพนักงาน": **ส่งให้ HR แทน** (current) or to each employee.
- HR gets: new leave requests (with approve buttons), every leave result, and the morning/evening "who hasn't punched" lists with phone/Line numbers.
- Owner (`OWNER_EMAIL`) gets only the half-month summary on the 1st and 16th (sent by the morning cron, once per period): on-time %, late, no-record days, leave, who needs attention, pending leave backlog, and HR change requests with approve links. Instant owner emails for HR changes can be switched back on (owner only).
- Developer menu: "เช็คสรุปครึ่งเดือน" (dry run) and "ส่งสรุปครึ่งเดือนตอนนี้".

## Leave by years of service (v3.5)
- `/admin/leave-types` → each type → "สิทธิ์ตามอายุงาน": rows of "ทำงานครบ N ปี → X วัน/ปี" (e.g. 0→6, 1→7, 3→8, 5→10).
- Years of service = full years completed on 1 January of that leave year, from the hire date (วันเริ่มงาน), so the entitlement stays the same all year.
- Priority: per-person limit > seniority tier > the type's plain "วัน/ปี" (also used for anyone with no hire date or below the first tier).
- `/admin/employees`: hire date is editable (and can be set when adding someone). Imported hire dates are only the first punch in the old system — correct them.
- Tier changes go through owner approval like other leave-policy changes.

## Who's on leave (v3.6)
- Staff home screen shows a strip: who is on approved leave today (or who is next), tap for the coming 6 work days.
- Names and dates only (half day / until when) — never the leave type or reason. Inactive staff are hidden.
- Switch: `/admin/settings` → การแจ้งเตือน → "หน้าแรกพนักงาน: แสดงว่าวันนี้/สัปดาห์นี้ใครลา".

## Requests, Kaneo, LINE and test mode (v4.0)
- **คำขอ tab:** staff pick HR, ACC or Management, then a topic; the form asks only for what that topic needs. Topics are edited at `/admin/request-types` (HR edits HR topics, the owner edits all).
- **งานทีม tab:** team members set at `/admin/connect` handle requests with their normal PIN login. HR and the owner also have `/admin/requests`. Flow: รอรับเรื่อง → รับเรื่องแล้ว / อนุมัติแล้ว → กำลังดำเนินการ → รอผู้เกี่ยวข้อง → เสร็จสิ้น, or rejected with a reason. Nobody can approve their own request.
- **Confidential topics (🔒):** visible to that team and the owner only. No Kaneo task, and no title or details in LINE or email.
- **Kaneo:** acknowledging (or approving) creates one task in the team's project. Set `KANEO_URL` + `KANEO_API_KEY`, then choose projects at `/admin/connect`. If Kaneo is down the request is still saved and can be sent again.
- **LINE:** set `LINE_CHANNEL_ACCESS_TOKEN` + `LINE_CHANNEL_SECRET`, webhook `APP_URL/api/line/webhook`. Staff link themselves with a one-time code. Messages that are not a code are ignored. Staff guide: `/guide`.
- **Equipment list:** `/admin/connect` → pull from the sheet (needs link sharing; address in `settings.equipment_sheet_url`) or paste it.
- **Test mode:** © footer ×3 → เข้าเป็นพนักงานทดสอบ. The test employee is hidden from the login list, reports and reminders, and its emails go to `OWNER_EMAIL`.

## Passwords and roles (v4.1)
- Four admin roles: owner, HR, ACC, Management. Each has its own password for `/admin`; the owner sets what each may do at `/admin/access`. Defaults are in `src/lib/roles.ts`.
- **Change a password:** `/admin/access`. **Forgot it:** `/admin/login` → ลืมรหัสผ่าน sends a one-time link (30 min) to `OWNER_EMAIL` or the HR email. ACC and Management: the owner sets a new one.
- Once a password is set in the app, `OWNER_PASSWORD` / `ADMIN_PASSWORD` in Vercel are no longer used for that role. Changing a password signs that role out everywhere.
- **Emergency (owner locked out, email not working):** in the Supabase SQL Editor run `update admin_access set password_hash = null, version = version + 1 where role = 'owner';` The password from Vercel (`OWNER_PASSWORD`) then works again.
