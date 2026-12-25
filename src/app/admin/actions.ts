// src/app/admin/actions.ts
"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, getSettings } from "@/lib/db";
import { hashPin, validPin, verifyPin } from "@/lib/pin";
import { allow, checkPassword } from "@/lib/access";
import { homeOf, permsOf } from "@/lib/roles";
import { clearSession, setSession } from "@/lib/session";
import { decideChange as decideChangeLib, newTypeCode, submitChange } from "@/lib/changes";
import { applyDecision } from "@/lib/leave";
import { bkkDate } from "@/lib/time";
import { DEPTS } from "@/lib/types";
import { cleanTiers, getLeaveTypes, quotaFor } from "@/lib/quota";
import { NOTIFY } from "@/lib/notify";

const back = (path: string, msg: string, key: "e" | "ok" = "e") => redirect(`${path}?${key}=${encodeURIComponent(msg)}`);

export async function adminLogin(fd: FormData) {
  const hit = await checkPassword(String(fd.get("password") ?? ""));
  if (!hit) {
    await new Promise((r) => setTimeout(r, 1000)); // slow down guessing
    redirect("/admin/login?e=1");
  }
  setSession("admin", hit.role, 0.5, hit.version); // 12 hours
  const { data } = await db().from("admin_access").select("perms").eq("role", hit.role).maybeSingle();
  redirect(homeOf(permsOf(hit.role, data?.perms)));
}

export async function adminLogout() { clearSession("admin"); redirect("/admin/login"); }

export async function decideLeave(fd: FormData) {
  const me = await allow("leaves");
  const decision = fd.get("decision");
  if (decision !== "approved" && decision !== "denied" && decision !== "pending") return;
  await applyDecision(String(fd.get("id")), decision, me.role);
  revalidatePath("/admin", "layout");
}

/** HR can correct the type of a single request directly (no owner approval needed). */
export async function changeLeaveType(fd: FormData) {
  await allow("leaves");
  const id = String(fd.get("id")), type = String(fd.get("leave_type"));
  const sb = db();
  if (!(await getLeaveTypes(sb, true)).some((t) => t.code === type)) return;
  const { data: l } = await sb.from("leave_requests").select("employee_id,start_date,status").eq("id", id).maybeSingle();
  if (!l) return;
  await sb.from("leave_requests").update({ leave_type: type }).eq("id", id);
  // re-check the limit for the new type (this request is now counted in it)
  if (l.status !== "denied") {
    const q = (await quotaFor(l.employee_id, Number(String(l.start_date).slice(0, 4)), sb)).find((x) => x.code === type);
    await sb.from("leave_requests").update({ over_quota: !!q && q.limit !== null && q.used + q.pending > q.limit }).eq("id", id);
  }
  revalidatePath("/admin", "layout");
}

/** Hire date = start of service, used for seniority leave tiers. HR sets it directly. */
export async function setStartDate(fd: FormData) {
  await allow("employees");
  const d = String(fd.get("started_on") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < "1970-01-01" || d > bkkDate()) back("/admin/employees", "วันเริ่มงานไม่ถูกต้อง");
  await db().from("employees").update({ started_on: d }).eq("id", String(fd.get("id")));
  revalidatePath("/admin", "layout");
}

export async function addEmployee(fd: FormData) {
  await allow("employees");
  const name = String(fd.get("name") ?? "").replace(/\s+/g, " ").trim();
  const pin = String(fd.get("pin") ?? "");
  const dept = String(fd.get("dept") ?? "");
  if (!name || !validPin(pin)) redirect("/admin/employees?e=" + encodeURIComponent("กรอกชื่อและ PIN 3–6 หลัก"));
  const started = String(fd.get("started_on") ?? "");
  const { error } = await db().from("employees").insert({
    name, pin_hash: hashPin(pin), dept: (DEPTS as readonly string[]).includes(dept) ? dept : null,
    ...(/^\d{4}-\d{2}-\d{2}$/.test(started) && started <= bkkDate() ? { started_on: started } : {}),
  });
  if (error) redirect("/admin/employees?e=" + encodeURIComponent("เพิ่มไม่ได้ (ชื่อซ้ำหรือไม่ถูกต้อง)"));
  revalidatePath("/admin/employees");
}

export async function resetPin(fd: FormData) {
  await allow("employees");
  const page = "/admin/employees";
  const pin = String(fd.get("pin") ?? "").trim(), id = String(fd.get("id") ?? ""), sb = db();
  if (!validPin(pin)) back(page, "PIN ต้องเป็นตัวเลข 3–6 หลัก — ยังไม่ได้เปลี่ยน PIN");
  // read the saved value back and check it, so the message below is only shown when the new PIN really works
  const { data, error } = await sb.from("employees").update({ pin_hash: hashPin(pin) }).eq("id", id).eq("is_test", false).select("name,pin_hash").maybeSingle();
  if (error || !data || !verifyPin(pin, data.pin_hash)) { console.error("resetPin", error?.message ?? "no row"); back(page, "เปลี่ยน PIN ไม่สำเร็จ ลองใหม่อีกครั้ง (PIN เดิมยังใช้ได้)"); }
  await sb.from("login_attempts").delete().eq("employee_id", id); // also lifts the "too many wrong PINs" lock
  revalidatePath(page);
  back(page, `เปลี่ยน PIN ของ ${data!.name} แล้ว ใช้ PIN ใหม่เข้าสู่ระบบได้ทันที`, "ok");
}

export async function toggleActive(fd: FormData) {
  await allow("employees");
  const activate = fd.get("activate") === "1";
  const { data, error } = await db().from("employees").update({ active: activate, ended_on: activate ? null : bkkDate() }).eq("id", String(fd.get("id"))).select("name").maybeSingle();
  revalidatePath("/admin", "layout");
  if (error || !data) back("/admin/employees", "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
  back("/admin/employees", activate ? `เปิดใช้งาน ${data!.name} แล้ว` : `ย้าย ${data!.name} ไปที่ “พนักงานที่ลาออกแล้ว” (ลิงก์ด้านล่างตาราง)`, "ok");
}

export async function setEmail(fd: FormData) {
  await allow("employees");
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) redirect("/admin/employees?e=" + encodeURIComponent("รูปแบบอีเมลไม่ถูกต้อง"));
  await db().from("employees").update({ email: email || null }).eq("id", String(fd.get("id")));
  revalidatePath("/admin/employees");
}

export async function saveSettings(fd: FormData) {
  const me = await allow("settings");
  const late = String(fd.get("late_from") ?? "");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(late)) redirect("/admin/settings?e=" + encodeURIComponent("เวลาไม่ถูกต้อง"));
  const days = [1, 2, 3, 4, 5, 6, 7].filter((d) => fd.get(`d${d}`) === "on");
  const holidays = String(fd.get("holidays") ?? "").split(/[\s,]+/).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  await db().from("settings").upsert([
    { key: "late_from", value: late }, { key: "work_days", value: days }, { key: "holidays", value: [...new Set(holidays)].sort() },
    // HR's password-reset link goes to this address, so other teams cannot change it
    ...(me.owner || me.role === "hr" ? [{ key: "hr_email", value: String(fd.get("hr_email") ?? "").trim() }] : []),
  ]);
  revalidatePath("/admin", "layout");
  redirect("/admin/settings?ok=1");
}

/* ---------- leave policy (HR -> owner approval, owner -> direct) ---------- */
const LT = "/admin/leave-types";
const numOrNull = (v: FormDataEntryValue | null) => {
  const t = String(v ?? "").trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 365 && (n * 2) % 1 === 0 ? n : NaN;
};

export async function saveLeaveType(fd: FormData) {
  const me = await allow("policy");
  const role = me.role;
  const sb = db();
  const all = await getLeaveTypes(sb, true);
  const code = String(fd.get("code") ?? "").trim() || newTypeCode();
  const before = all.find((t) => t.code === code) ?? null;
  const name_th = String(fd.get("name_th") ?? "").trim().slice(0, 40);
  const annual_days = numOrNull(fd.get("annual_days"));
  if (!name_th) back(LT, "กรุณาใส่ชื่อประเภทการลา");
  if (Number.isNaN(annual_days)) back(LT, "จำนวนวันต้องเป็น 0–365 (เพิ่มทีละ 0.5) หรือเว้นว่าง = ไม่จำกัด");
  if (!before && all.some((t) => t.name_th === name_th)) back(LT, "มีประเภทการลาชื่อนี้แล้ว");
  // seniority tiers: rows tier_years_N / tier_days_N; empty rows are ignored
  const rawTiers: { years: number; days: number }[] = [];
  for (let i = 0; i < 8; i++) {
    const y = String(fd.get(`tier_years_${i}`) ?? "").trim(), dd = String(fd.get(`tier_days_${i}`) ?? "").trim();
    if (y === "" && dd === "") continue;
    if (y === "" || dd === "" || !/^\d+$/.test(y) || Number.isNaN(Number(dd))) back(LT, "สิทธิ์ตามอายุงาน: กรอกทั้ง “ครบกี่ปี” (จำนวนเต็ม) และ “กี่วัน” ในแถวเดียวกัน");
    rawTiers.push({ years: Number(y), days: Number(dd) });
  }
  const tiers = cleanTiers(rawTiers);
  if (rawTiers.length && (!tiers || tiers.length !== rawTiers.length)) back(LT, "สิทธิ์ตามอายุงาน: อายุงานซ้ำกัน หรือจำนวนวันไม่ถูกต้อง (0–365 เพิ่มทีละ 0.5)");
  const payload = {
    code, name_th, annual_days, tiers, allow_over: fd.get("allow_over") === "on", active: before ? fd.get("active") === "on" : true,
    sort: Number(fd.get("sort")) || (before?.sort ?? Math.max(0, ...all.map((t) => t.sort)) + 1), before,
  };
  const r = await submitChange("leave_type", payload, role, sb);
  if (!r.ok) back(LT, "บันทึกไม่สำเร็จ: " + r.error);
  revalidatePath("/admin", "layout");
  back(LT, r.applied ? "บันทึกแล้ว" : "ส่งให้เจ้าของอนุมัติแล้ว", "ok");
}

export async function saveEmployeeQuota(fd: FormData) {
  const me = await allow("policy");
  const role = me.role;
  const sb = db();
  const employee_id = String(fd.get("employee_id") ?? ""), leave_type = String(fd.get("leave_type") ?? "");
  const annual_days = numOrNull(fd.get("annual_days"));
  if (Number.isNaN(annual_days)) back(LT, "จำนวนวันต้องเป็น 0–365 (เพิ่มทีละ 0.5) หรือเว้นว่าง = ใช้ค่าปกติ");
  const [{ data: emp }, types, { data: cur }] = await Promise.all([
    sb.from("employees").select("name").eq("id", employee_id).maybeSingle(),
    getLeaveTypes(sb, true),
    sb.from("employee_leave_quotas").select("annual_days").eq("employee_id", employee_id).eq("leave_type", leave_type).maybeSingle(),
  ]);
  const t = types.find((x) => x.code === leave_type);
  if (!emp || !t) back(LT, "เลือกพนักงานและประเภทการลา");
  const r = await submitChange("employee_quota", {
    employee_id, employee_name: emp!.name, leave_type, type_name: t!.name_th, annual_days,
    before: cur ? Number(cur.annual_days) : null,
  }, role, sb);
  if (!r.ok) back(LT, "บันทึกไม่สำเร็จ: " + r.error);
  revalidatePath("/admin", "layout");
  back(LT, r.applied ? "บันทึกแล้ว" : "ส่งให้เจ้าของอนุมัติแล้ว", "ok");
}

export async function decideChange(fd: FormData) {
  await allow("owner");
  const decision = fd.get("decision") === "approved" ? "approved" : "rejected";
  const r = await decideChangeLib(String(fd.get("id")), decision, "owner", String(fd.get("note") ?? "").trim() || null);
  revalidatePath("/admin", "layout");
  if (!r.ok) back("/admin/approvals", r.error);
  back("/admin/approvals", decision === "approved" ? "อนุมัติและใช้งานแล้ว" : "ไม่อนุมัติแล้ว", "ok");
}

/** Cancel an HR request that is still pending (HR or owner). */
export async function cancelChange(fd: FormData) {
  const me = await allow("policy");
  await db().from("change_requests").update({ status: "rejected", decided_at: new Date().toISOString(), decided_by: me.role, owner_note: "ยกเลิกโดยผู้ส่ง" })
    .eq("id", String(fd.get("id"))).eq("status", "pending");
  revalidatePath("/admin", "layout");
}

/** Notification switches. HR and owner can change them; only the owner can switch off the owner's own alert. */
export async function saveNotifications(fd: FormData) {
  const me = await allow("settings");
  const owner = me.owner;
  const sb = db();
  const current = (await getSettings(sb)).notify;
  const next = { ...current };
  for (const n of NOTIFY) {
    if ("ownerOnly" in n && n.ownerOnly && !owner) continue;
    next[n.key] = fd.get(n.key) === "on";
  }
  await sb.from("settings").upsert([
    { key: "notifications", value: next },
    { key: "staff_mail_to", value: fd.get("staff_mail_to") === "staff" ? "staff" : "hr" },
  ]);
  revalidatePath("/admin", "layout");
  back("/admin/settings", "บันทึกการแจ้งเตือนแล้ว", "ok");
}

/** Permanently delete a switched-off employee and all their records. HR -> owner approval, owner -> immediate. */
export async function deleteEmployee(fd: FormData) {
  const me = await allow("employees");
  const id = String(fd.get("id") ?? "");
  const page = `/admin/employees/delete?id=${encodeURIComponent(id)}&`;
  const sb = db();
  const { data: emp } = await sb.from("employees").select("id,name,active,ended_on").eq("id", id).maybeSingle();
  if (!emp) back("/admin/employees", "ไม่พบพนักงาน");
  if (emp!.active) redirect(page + "e=" + encodeURIComponent("ต้องปิดการใช้งานก่อนจึงจะลบได้"));
  const typed = String(fd.get("confirm_name") ?? "").replace(/\s+/g, " ").trim();
  if (typed !== emp!.name) redirect(page + "e=" + encodeURIComponent("ชื่อที่พิมพ์ไม่ตรง — พิมพ์ชื่อ-นามสกุลให้ตรงทุกตัวอักษร"));
  const { count: pending } = await sb.from("change_requests").select("id", { count: "exact", head: true })
    .eq("status", "pending").eq("kind", "delete_employee").eq("payload->>employee_id", id);
  if (pending) redirect(page + "e=" + encodeURIComponent("มีคำขอลบคนนี้รออนุมัติอยู่แล้ว"));
  const [{ count: punches }, { count: leaves }] = await Promise.all([
    sb.from("punches").select("id", { count: "exact", head: true }).eq("employee_id", id),
    sb.from("leave_requests").select("id", { count: "exact", head: true }).eq("employee_id", id),
  ]);
  const r = await submitChange("delete_employee",
    { employee_id: id, employee_name: emp!.name, punches: punches ?? 0, leaves: leaves ?? 0, ended_on: emp!.ended_on }, me.role, sb);
  if (!r.ok) redirect(page + "e=" + encodeURIComponent("ลบไม่สำเร็จ: " + r.error));
  revalidatePath("/admin", "layout");
  back("/admin/employees", r.applied ? `ลบ ${emp!.name} ถาวรแล้ว` : `ส่งคำขอลบ ${emp!.name} ให้เจ้าของอนุมัติแล้ว`, "ok");
}
