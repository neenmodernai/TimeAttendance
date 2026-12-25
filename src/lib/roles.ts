// src/lib/roles.ts
// Admin roles and what each may do. Shared by browser and server: no secrets or database access here.
import type { Team } from "./requestDefs";

export type Role = "owner" | "hr" | "acc" | "mgmt";
export const ROLES: Role[] = ["owner", "hr", "acc", "mgmt"];
export const ROLE_LABEL: Record<Role, string> = { owner: "เจ้าของ", hr: "HR", acc: "บัญชี", mgmt: "ผู้บริหาร" };
export const ROLE_TEAM: Record<Exclude<Role, "owner">, Team> = { hr: "HR", acc: "ACC", mgmt: "MGMT" };

export const PERMS = [
  { key: "overview", label: "ภาพรวม", note: "สถิติการลงเวลา รายบุคคล และ CSV", tab: ["/admin", "ภาพรวม"] },
  { key: "leaves", label: "ใบลา", note: "ดูและอนุมัติใบลา", tab: ["/admin/leaves", "ใบลา"] },
  { key: "requests", label: "คำขอ", note: "รับเรื่องและอนุมัติคำขอของฝ่ายตัวเอง", tab: ["/admin/requests", "คำขอพนักงาน"] },
  { key: "request_types", label: "หัวข้อคำขอ", note: "เพิ่ม แก้ไข ลบหัวข้อของฝ่ายตัวเอง", tab: ["/admin/request-types", "หัวข้อคำขอ"] },
  { key: "policy", label: "สิทธิ์การลา", note: "แก้สิทธิ์การลา (เจ้าของต้องอนุมัติ)", tab: ["/admin/leave-types", "สิทธิ์การลา"] },
  { key: "employees", label: "พนักงาน", note: "เพิ่มพนักงาน รีเซ็ต PIN อีเมล ลาออก", tab: ["/admin/employees", "พนักงาน"] },
  { key: "equipment", label: "เชื่อมต่อ", note: "รายการเครื่อง และสถานะ LINE", tab: ["/admin/connect", "เชื่อมต่อ"] },
  { key: "settings", label: "ตั้งค่า", note: "เวลาทำงาน วันหยุด การแจ้งเตือน", tab: ["/admin/settings", "ตั้งค่า"] },
] as const;
export type Perm = (typeof PERMS)[number]["key"];
export const PERM_KEYS = PERMS.map((p) => p.key) as Perm[];

export const DEFAULT_PERMS: Record<Exclude<Role, "owner">, Perm[]> = {
  hr: PERM_KEYS, acc: ["requests", "request_types"], mgmt: ["overview", "requests", "request_types"],
};
/** Stored list cleaned of anything unknown; the owner always has everything. */
export const permsOf = (role: Role, stored: unknown): Perm[] =>
  role === "owner" ? PERM_KEYS : Array.isArray(stored) ? PERM_KEYS.filter((k) => stored.includes(k)) : DEFAULT_PERMS[role];
export const homeOf = (perms: readonly Perm[]) => PERMS.find((p) => perms.includes(p.key))?.tab[0] ?? "/admin/access";
export const MIN_PASSWORD = 8;
