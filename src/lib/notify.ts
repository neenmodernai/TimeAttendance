// src/lib/notify.ts
// Every notification the app sends, each with its own on/off switch (settings key "notifications").
export const NOTIFY = [
  { key: "leave_to_hr", label: "ใบลาใหม่ → อีเมลถึง HR (มีปุ่มอนุมัติ)", group: "ใบลา" },
  { key: "leave_result_to_staff", label: "ผลการอนุมัติลา → อีเมล (ถึงพนักงาน หรือ HR ตามที่ตั้งด้านบน)", group: "ใบลา" },
  { key: "morning_staff", label: "เช้า ~09:30: เตือนพนักงานที่ยังไม่ลงเวลาเข้า (ถ้าส่งให้ HR แทน = รวมในรายชื่อถึง HR)", group: "เตือนลงเวลา" },
  { key: "morning_hr", label: "เช้า ~09:30: สรุปรายชื่อคนไม่ลงเวลาเข้า → HR", group: "เตือนลงเวลา" },
  { key: "evening_staff", label: "เย็น ~19:00: เตือนพนักงานที่ยังไม่ลงเวลาออก (ถ้าส่งให้ HR แทน = รวมในรายชื่อถึง HR)", group: "เตือนลงเวลา" },
  { key: "evening_hr", label: "เย็น ~19:00: สรุปรายชื่อคนไม่ลงเวลาออก → HR", group: "เตือนลงเวลา" },
  { key: "line_reminder", label: "เช้าและเย็น: เตือนลงเวลาทาง LINE ถึงคนที่ยังไม่ลงเวลา (เฉพาะคนที่เชื่อม LINE แล้ว ไม่ขึ้นกับการตั้งอีเมลด้านบน)", group: "เตือนลงเวลา" },
  { key: "request_to_team", label: "คำขอใหม่ → อีเมลถึงผู้รับผิดชอบของฝ่ายนั้น", group: "คำขอ / แจ้งเรื่อง" },
  { key: "line_team", label: "คำขอใหม่ → LINE ถึงผู้รับผิดชอบของฝ่ายนั้น", group: "คำขอ / แจ้งเรื่อง" },
  { key: "request_update", label: "คำขอเปลี่ยนสถานะ → แจ้งผู้ขอทาง LINE (และอีเมล ถ้าตั้งให้ส่งถึงพนักงาน)", group: "คำขอ / แจ้งเรื่อง" },
  { key: "team_leave", label: "หน้าแรกพนักงาน: แสดงว่าวันนี้/สัปดาห์นี้ใครลา (ชื่อและวันที่เท่านั้น ไม่แสดงประเภทหรือเหตุผล)", group: "ในแอป" },
  { key: "staff_banner", label: "แถบเตือนในแอปพนักงาน (ยังไม่ลงเวลา / อย่าลืมออกงาน)", group: "ในแอป" },
  { key: "owner_summary", label: "สรุปครึ่งเดือน (วันที่ 1 และ 16) → อีเมลถึงเจ้าของ", group: "เจ้าของ", ownerOnly: true },
  { key: "request_to_owner", label: "คำขอถึงผู้บริหาร → อีเมลถึงเจ้าของ", group: "เจ้าของ", ownerOnly: true },
  { key: "change_to_owner", label: "คำขอเปลี่ยนแปลงจาก HR → อีเมลถึงเจ้าของทันที (ถ้าปิด จะรวมไว้ในสรุปครึ่งเดือน)", group: "เจ้าของ", ownerOnly: true },
] as const;

export type NotifyKey = (typeof NOTIFY)[number]["key"];
export type NotifySettings = Record<NotifyKey, boolean>;

/** Stored value merged over "everything on". Older installs only had remind_enabled. */
export function readNotify(stored: unknown, legacyRemindEnabled: unknown): NotifySettings {
  const all = Object.fromEntries(NOTIFY.map((n) => [n.key, true])) as NotifySettings;
  if (stored && typeof stored === "object") {
    for (const n of NOTIFY) { const v = (stored as Record<string, unknown>)[n.key]; if (typeof v === "boolean") all[n.key] = v; }
  } else if (legacyRemindEnabled === false) {
    all.morning_staff = all.morning_hr = all.evening_staff = all.evening_hr = false;
  }
  return all;
}
