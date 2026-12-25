// src/app/admin/accessActions.ts
"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { allow, checkPassword, readReset, sendResetLink, setPassword } from "@/lib/access";
import { db } from "@/lib/db";
import { PERM_KEYS, Role, ROLE_LABEL } from "@/lib/roles";
import { setSession } from "@/lib/session";

const PAGE = "/admin/access";
const go = (path: string, key: "e" | "ok", msg: string): never => redirect(`${path}?${key}=${encodeURIComponent(msg)}`);
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const TEAM_ROLES = ["hr", "acc", "mgmt"] as const;

/** Any admin: change my own password (needs the current one). */
export async function changeOwnPassword(fd: FormData) {
  const me = await allow("any");
  const cur = await checkPassword(str(fd, "current"));
  if (cur?.role !== me.role) { await new Promise((r) => setTimeout(r, 1000)); return go(PAGE, "e", "รหัสผ่านปัจจุบันไม่ถูกต้อง"); }
  const r = await setPassword(me.role, str(fd, "password"), str(fd, "confirm"), ROLE_LABEL[me.role]);
  if (!r.ok) return go(PAGE, "e", r.error);
  setSession("admin", me.role, 0.5, r.version); // keep this browser signed in; every other one is signed out
  return go(PAGE, "ok", "เปลี่ยนรหัสผ่านแล้ว อุปกรณ์อื่นต้องเข้าสู่ระบบใหม่");
}

/** Owner: set the password of HR, ACC or Management. */
export async function setTeamPassword(fd: FormData) {
  await allow("owner");
  const role = TEAM_ROLES.find((r) => r === fd.get("role"));
  if (!role) return go(PAGE, "e", "ไม่พบฝ่ายนี้");
  const r = await setPassword(role, str(fd, "password"), str(fd, "confirm"), "เจ้าของ");
  return r.ok ? go(PAGE, "ok", `ตั้งรหัสผ่าน ${ROLE_LABEL[role]} แล้ว แจ้งให้ฝ่ายนั้นทราบด้วยตัวเอง`) : go(PAGE, "e", r.error);
}

/** Owner: tick what each team may do. Takes effect on their next click. */
export async function savePerms(fd: FormData) {
  await allow("owner");
  const ticked = new Set(fd.getAll("p").map(String));
  const res = await Promise.all(TEAM_ROLES.map((r: Role) => db().from("admin_access").update({ perms: PERM_KEYS.filter((k) => ticked.has(`${r}:${k}`)) }).eq("role", r)));
  const bad = res.find((r) => r.error);
  revalidatePath("/admin", "layout");
  return bad ? go(PAGE, "e", "บันทึกไม่สำเร็จ: " + bad.error!.message) : go(PAGE, "ok", "บันทึกสิทธิ์แล้ว");
}

export async function requestReset(fd: FormData) {
  const role = fd.get("role") === "owner" ? "owner" : "hr";
  const r = await sendResetLink(role);
  if (r === "failed") return go("/admin/reset", "e", role === "owner" ? "ส่งอีเมลไม่สำเร็จ ตรวจ OWNER_EMAIL และ Gmail ใน Vercel" : "ส่งอีเมลไม่สำเร็จ ให้เจ้าของตั้งรหัสใหม่ให้ที่หน้า รหัสผ่านและสิทธิ์");
  return go("/admin/reset", "ok", r === "wait" ? "เพิ่งส่งลิงก์ไปเมื่อครู่ ตรวจกล่องจดหมายและ Spam หรือรอ 2 นาทีแล้วลองใหม่" : `ส่งลิงก์ไปที่อีเมลของ${role === "owner" ? "เจ้าของ" : " HR"}แล้ว ใช้ได้ภายใน 30 นาที`);
}

export async function finishReset(fd: FormData) {
  const token = str(fd, "token"), page = `/admin/reset/${encodeURIComponent(token)}`;
  const t = await readReset(token);
  if (!t) return go("/admin/reset", "e", "ลิงก์นี้ถูกใช้ไปแล้วหรือหมดอายุ ขอลิงก์ใหม่ได้ด้านล่าง");
  const r = await setPassword(t.role, str(fd, "password"), str(fd, "confirm"), "ลิงก์ลืมรหัสผ่านทางอีเมล", t.version);
  return r.ok ? redirect("/admin/login?ok=1") : go(page, "e", r.error);
}
