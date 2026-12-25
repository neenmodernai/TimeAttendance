// src/lib/leave.ts
import type { SupabaseClient } from "@supabase/supabase-js";
import { db, getSettings } from "./db";
import { appUrl, btn, details, esc, footer, sendMail, wrap } from "./mail";
import { makeToken, readToken } from "./session";
import { leaveEnd, thDate, thDateTime, thYear } from "./time";
import { LeaveType, STATUS_TH, LeaveStatus } from "./types";
import { fmtDays, quotaFor } from "./quota";

const TTL = 14 * 86400_000;
export const leaveToken = (id: string) => makeToken("leave:" + id, TTL);
export const leaveIdFromToken = (t: string) => { const d = readToken(t); return d?.startsWith("leave:") ? d.slice(6) : null; };

export type LeaveRow = {
  id: string; employee_id: string; leave_type: LeaveType; over_quota: boolean; leave_types: { name_th: string } | null; start_date: string; days: number; reason: string | null; contact: string | null;
  email: string | null; dept: string | null; status: LeaveStatus; requested_at: string; decided_at: string | null; decided_by: string | null;
  employees: { name: string; email: string | null; is_test: boolean } | null;
};
const SEL = "id,employee_id,leave_type,over_quota,start_date,days,reason,contact,email,dept,status,requested_at,decided_at,decided_by,employees(name,email,is_test),leave_types(name_th)";
export const leaveName = (l: Pick<LeaveRow, "leave_type" | "leave_types">) => l.leave_types?.name_th ?? l.leave_type;

/** Who made a decision, in words. */
export const DECIDED_BY: Record<string, string> = {
  hr: "HR (หน้าเว็บ)", admin: "HR (หน้าเว็บ)", owner: "เจ้าของ (หน้าเว็บ)", acc: "บัญชี (หน้าเว็บ)", mgmt: "ผู้บริหาร (หน้าเว็บ)", "hr-email": "HR (ปุ่มในอีเมล)", legacy: "ระบบเดิม",
};

/** "used 2 + pending 1 / 3 days" line for the request's type and year. */
export async function quotaLine(l: LeaveRow, sb: SupabaseClient = db()) {
  const q = (await quotaFor(l.employee_id, Number(l.start_date.slice(0, 4)), sb)).find((x) => x.code === l.leave_type);
  if (!q) return "";
  return q.limit === null ? `ไม่จำกัด (ใช้ไป ${fmtDays(q.used)} วัน)` : `ใช้แล้ว ${fmtDays(q.used)} + รออนุมัติ ${fmtDays(q.pending)} จาก ${fmtDays(q.limit)} วัน · เหลือ ${fmtDays(q.remaining)}`;
}

export async function getLeave(id: string, sb: SupabaseClient = db()): Promise<LeaveRow | null> {
  const { data } = await sb.from("leave_requests").select(SEL).eq("id", id).maybeSingle();
  return (data as unknown as LeaveRow) ?? null;
}

/** "จ. 19 ม.ค. 69" or "จ. 19 ม.ค. 69 – พ. 21 ม.ค. 69" (working days only). */
async function dateRange(l: LeaveRow, sb: SupabaseClient) {
  const s = await getSettings(sb);
  const end = leaveEnd(l.start_date, l.days, s.workDays, s.holidays);
  return end === l.start_date ? thDate(l.start_date) : `${thDate(l.start_date)} – ${thDate(end)}`;
}
const who = (l: LeaveRow) => `${l.employees?.name ?? "-"}${l.dept ? ` (${l.dept})` : ""}`;
const daysText = (d: number) => (Number(d) === 0.5 ? "ครึ่งวัน" : `${fmtDays(Number(d))} วัน`);

/** Emails HR a new request with Approve / Deny links. Returns whether an email went out. */
export async function notifyHr(id: string, sb: SupabaseClient = db()): Promise<boolean> {
  const [l, s] = await Promise.all([getLeave(id, sb), getSettings(sb)]);
  if (!l || (!s.hrEmail && !l.employees?.is_test) || !s.notify.leave_to_hr) return false;
  const test = !!l.employees?.is_test; // the owner's test account never mails HR
  const to = test ? process.env.OWNER_EMAIL ?? "" : s.hrEmail;
  const [quota, range] = await Promise.all([quotaLine(l, sb), dateRange(l, sb)]);
  const link = `${appUrl()}/hr/leave/${leaveToken(id)}`;
  const html = wrap(`
    <h2 style="margin:0 0 4px">${esc(l.employees?.name ?? "")} ขอ${esc(leaveName(l))} ${esc(daysText(l.days))}</h2>
    <p style="margin:0;color:#64748b">รอ HR อนุมัติ${l.over_quota ? ` · <b style="color:#ea580c">เกินสิทธิ์</b>` : ""}</p>
    ${details([
      ["พนักงาน", who(l)],
      ["ประเภท", leaveName(l)],
      ["วันที่ลา", range],
      ["จำนวน", daysText(l.days)],
      ["เหตุผล", l.reason ?? "-"],
      ["ติดต่อระหว่างลา", l.contact],
      [`สิทธิ์${leaveName(l)} ปี ${thYear(l.start_date)}`, (l.over_quota ? "⚠️ เกินสิทธิ์ · " : "") + quota],
      ["ยื่นเมื่อ", thDateTime(l.requested_at)],
    ])}
    ${btn(`${link}?d=approved`, "✓ อนุมัติ", "#16a34a")}${btn(`${link}?d=denied`, "✗ ไม่อนุมัติ", "#dc2626")}
    ${footer(`ปุ่มจะเปิดหน้ายืนยันอีกครั้ง · ลิงก์ใช้ได้ 14 วัน · หรืออนุมัติที่ ${esc(appUrl())}/admin/leaves`)}`);
  const subject = `${test ? "[ทดสอบ] " : ""}[ขอลา${l.over_quota ? " เกินสิทธิ์" : ""}] ${l.employees?.name ?? ""} · ${leaveName(l)} ${daysText(l.days)} · ${range}`;
  const ok = await sendMail(to, subject, html);
  if (ok) await sb.from("leave_requests").update({ hr_notified_at: new Date().toISOString() }).eq("id", id);
  return ok;
}

/**
 * Records a decision (only HR/owner can move something back to pending) and sends the result.
 * The result goes to HR while staffMailTo = "hr", otherwise to the employee.
 */
export async function applyDecision(id: string, decision: LeaveStatus, by: string, sb: SupabaseClient = db()) {
  const { error } = await sb.from("leave_requests").update({
    status: decision, decided_at: decision === "pending" ? null : new Date().toISOString(), decided_by: decision === "pending" ? null : by,
  }).eq("id", id);
  if (error || decision === "pending") return;
  const s = await getSettings(sb);
  if (!s.notify.leave_result_to_staff) return;
  const l = await getLeave(id, sb);
  if (!l) return;
  const toHr = s.staffMailTo === "hr";
  const test = !!l.employees?.is_test;
  const to = test ? process.env.OWNER_EMAIL : toHr ? s.hrEmail : l.email || l.employees?.email;
  if (!to) return;
  const [quota, range] = await Promise.all([quotaLine(l, sb), dateRange(l, sb)]);
  const name = l.employees?.name ?? "";
  const icon = decision === "approved" ? "✅" : "❌";
  const subject = `${test ? "[ทดสอบ] " : ""}[ผลการลา] ${name} · ${STATUS_TH[decision]} · ${leaveName(l)} ${daysText(l.days)} · ${range}`;
  await sendMail(to, subject, wrap(`
    <h2 style="margin:0 0 4px">${icon} ${toHr ? `ใบลาของ ${esc(name)}` : "ใบลาของคุณ"}: ${esc(STATUS_TH[decision])}</h2>
    ${details([
      ["พนักงาน", who(l)],
      ["ประเภท", leaveName(l)],
      ["วันที่ลา", range],
      ["จำนวน", daysText(l.days)],
      ["เหตุผล", l.reason ?? "-"],
      ["ผล", `${icon} ${STATUS_TH[decision]}`],
      ["ผู้ตัดสิน", DECIDED_BY[by] ?? by],
      ["เมื่อ", l.decided_at ? thDateTime(l.decided_at) : ""],
      ["ยื่นเมื่อ", thDateTime(l.requested_at)],
      [`สิทธิ์${leaveName(l)} ปี ${thYear(l.start_date)}`, quota],
    ])}
    ${toHr ? btn(`${appUrl()}/admin/report?emp=${l.employee_id}&ym=${l.start_date.slice(0, 7)}`, "ดูประวัติพนักงานคนนี้", "#4f46e5") : ""}
    ${footer(toHr ? "ช่วงนี้ระบบส่งผลการลาถึง HR แทนพนักงาน (เปลี่ยนได้ที่ ตั้งค่า > การแจ้งเตือน)" : "")}`));
}
