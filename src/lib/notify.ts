// src/lib/notify.ts
// Every notification the app sends, each with its own on/off switch (settings key "notifications").
export const NOTIFY = [
  { key: "leave_to_hr", label: "ใบลาใหม่ → อีเมลถึง HR (มีปุ่มอนุมัติ)", group: "ใบลา" },
  { key: "leave_result_to_staff", label: "ผลการอนุมัติลา → อีเมลถึงพนักงาน", group: "ใบลา" },
  { key: "morning_staff", label: "เช้า ~09:30: เตือนพนักงานที่ยังไม่ลงเวลาเข้า", group: "เตือนลงเวลา" },
  { key: "morning_hr", label: "เช้า ~09:30: สรุปรายชื่อคนไม่ลงเวลาเข้า → HR", group: "เตือนลงเวลา" },
  { key: "evening_staff", label: "เย็น ~19:00: เตือนพนักงานที่ยังไม่ลงเวลาออก", group: "เตือนลงเวลา" },
  { key: "evening_hr", label: "เย็น ~19:00: สรุปรายชื่อคนไม่ลงเวลาออก → HR", group: "เตือนลงเวลา" },
  { key: "staff_banner", label: "แถบเตือนในแอปพนักงาน (ยังไม่ลงเวลา / อย่าลืมออกงาน)", group: "ในแอป" },
  { key: "change_to_owner", label: "คำขอเปลี่ยนแปลงจาก HR → อีเมลถึงเจ้าของ", group: "เจ้าของ", ownerOnly: true },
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
