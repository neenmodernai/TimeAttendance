// src/lib/access.ts
// Who is signed in to the admin area, what they may do, and their passwords. Server only.
import { redirect } from "next/navigation";
import { db, getSettings } from "./db";
import { appUrl, btn, esc, footer, sendMail, wrap } from "./mail";
import { hashPin, verifyPin } from "./pin";
import { homeOf, MIN_PASSWORD, Perm, permsOf, Role, ROLE_LABEL, ROLE_TEAM, ROLES } from "./roles";
import { adminCookie, envPasswordMatches, makeToken, readToken } from "./session";
import { Team, TEAM_KEYS } from "./requestDefs";
import { thDateTime } from "./time";

type Row = { role: Role; password_hash: string | null; version: number; perms: unknown; changed_at: string | null };
export type Access = { role: Role; owner: boolean; perms: Perm[]; teams: Team[]; can: (p: Perm) => boolean };

export async function accessRows(): Promise<Row[]> {
  const { data, error } = await db().from("admin_access").select("role,password_hash,version,perms,changed_at");
  if (error) console.error("admin_access", error.message);
  return (data ?? []) as Row[];
}

/** The signed-in admin, or null. A session from before the last password change no longer counts. */
export async function currentAccess(): Promise<Access | null> {
  const c = adminCookie();
  if (!c) return null;
  const row = (await accessRows()).find((r) => r.role === c.role);
  if (!row || row.version !== c.version) return null;
  const perms = permsOf(row.role, row.perms);
  return { role: row.role, owner: row.role === "owner", perms, teams: row.role === "owner" ? TEAM_KEYS : [ROLE_TEAM[row.role]], can: (p) => perms.includes(p) };
}

/** First line of every admin page and action. "owner" = owner only, "any" = any signed-in admin. */
export async function allow(perm: Perm | "owner" | "any"): Promise<Access> {
  const a = await currentAccess();
  if (!a) redirect("/admin/login");
  if (perm === "owner" ? !a.owner : perm !== "any" && !a.can(perm)) redirect(homeOf(a.perms));
  return a;
}

const matches = (r: Row, pw: string) => (r.password_hash ? verifyPin(pw, r.password_hash) : envPasswordMatches(r.role, pw));

/** Which role a password belongs to (owner is checked first). */
export async function checkPassword(pw: string): Promise<{ role: Role; version: number } | null> {
  if (!pw || pw.length > 200) return null;
  const rows = await accessRows();
  for (const role of ROLES) { const r = rows.find((x) => x.role === role); if (r && matches(r, pw)) return { role, version: r.version }; }
  return null;
}

/** Saves a new password and signs out that role everywhere. `version` must still be the current one. */
export async function setPassword(role: Role, pw: string, confirm: string, by: string, version?: number): Promise<{ ok: true; version: number } | { ok: false; error: string }> {
  if (pw !== confirm) return { ok: false, error: "รหัสผ่านใหม่สองช่องไม่ตรงกัน" };
  if (pw.length < MIN_PASSWORD || pw.length > 72) return { ok: false, error: `รหัสผ่านต้องยาว ${MIN_PASSWORD}–72 ตัวอักษร` };
  if (/^(.)\1*$/.test(pw) || "0123456789012345678901234567890".includes(pw)) return { ok: false, error: "รหัสผ่านเดาง่ายเกินไป" };
  const rows = await accessRows(), row = rows.find((r) => r.role === role);
  if (!row || (version !== undefined && row.version !== version)) return { ok: false, error: "ลิงก์นี้ถูกใช้ไปแล้วหรือหมดอายุ" };
  // the password alone decides who you are, so two roles can never share one
  if (rows.some((r) => r.role !== role && matches(r, pw))) { await new Promise((r) => setTimeout(r, 1000)); return { ok: false, error: "ใช้รหัสผ่านนี้ไม่ได้ กรุณาตั้งรหัสอื่น" }; }
  const next = row.version + 1, now = new Date().toISOString();
  const { data, error } = await db().from("admin_access").update({ password_hash: hashPin(pw), version: next, changed_at: now }).eq("role", role).eq("version", row.version).select("role");
  if (error || !data?.length) return { ok: false, error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" };
  if (process.env.OWNER_EMAIL) await sendMail(process.env.OWNER_EMAIL, `[ความปลอดภัย] เปลี่ยนรหัสผ่าน ${ROLE_LABEL[role]} แล้ว`, wrap(`
    <h2 style="margin:0 0 8px">รหัสผ่าน ${esc(ROLE_LABEL[role])} ถูกเปลี่ยน</h2><p>เมื่อ ${esc(thDateTime(now))} โดย ${esc(by)}</p>
    ${footer("ถ้าคุณไม่ทราบเรื่องนี้ ให้เข้าหน้า รหัสผ่านและสิทธิ์ แล้วตั้งรหัสใหม่ทันที")}`));
  return { ok: true, version: next };
}

const RESET_MIN = 30;
/** Emails a one-time reset link: owner -> OWNER_EMAIL, HR -> the HR email in settings. At most one every 2 minutes. */
export async function sendResetLink(role: "owner" | "hr"): Promise<"sent" | "wait" | "failed"> {
  const sb = db(), now = Date.now();
  const to = role === "owner" ? process.env.OWNER_EMAIL ?? "" : (await getSettings(sb)).hrEmail;
  if (!to) return "failed";
  const { data } = await sb.from("admin_access").update({ reset_sent_at: new Date(now).toISOString() }).eq("role", role)
    .or(`reset_sent_at.is.null,reset_sent_at.lt.${new Date(now - 120_000).toISOString()}`).select("version");
  if (!data?.length) return "wait";
  const link = `${appUrl()}/admin/reset/${makeToken(`pw:${role}:${data[0].version}`, RESET_MIN * 60_000)}`;
  const ok = await sendMail(to, `ตั้งรหัสผ่าน ${ROLE_LABEL[role]} ใหม่`, wrap(`
    <h2 style="margin:0 0 8px">ตั้งรหัสผ่าน ${esc(ROLE_LABEL[role])} ใหม่</h2><p>มีคนกด “ลืมรหัสผ่าน” ในระบบลงเวลา</p>
    ${btn(link, "ตั้งรหัสผ่านใหม่", "#4f46e5")}
    ${footer(`ลิงก์ใช้ได้ครั้งเดียวภายใน ${RESET_MIN} นาที · ถ้าคุณไม่ได้กด ไม่ต้องทำอะไร รหัสเดิมยังใช้ได้ · ห้ามส่งต่ออีเมลนี้`)}`));
  if (!ok) await sb.from("admin_access").update({ reset_sent_at: null }).eq("role", role);
  return ok ? "sent" : "failed";
}
/** Role and version inside a reset link, or null when it is wrong, expired or already used. */
export async function readReset(token: string): Promise<{ role: Role; version: number } | null> {
  const m = /^pw:(owner|hr):(\d+)$/.exec(readToken(token) ?? "");
  if (!m) return null;
  const row = (await accessRows()).find((r) => r.role === m[1]);
  return row?.version === Number(m[2]) ? { role: row.role, version: row.version } : null;
}
