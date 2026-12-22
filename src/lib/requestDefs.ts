// src/lib/requestDefs.ts
// Shared by browser and server: teams, statuses, form fields. No database access here.
export type Team = "HR" | "ACC" | "MGMT";
export const TEAMS: Record<Team, string> = { HR: "ฝ่าย HR", ACC: "ฝ่ายบัญชี", MGMT: "ผู้บริหาร" };
export const TEAM_KEYS = Object.keys(TEAMS) as Team[];

export type Urgency = "urgent" | "normal" | "general";
export const URGENCY: Record<Urgency, [string, string]> = {
  urgent: ["เร่งด่วน", "bg-red-100 text-red-700"], normal: ["ปกติ", "bg-sky-100 text-sky-700"], general: ["ทั่วไป", "bg-slate-100 text-slate-600"],
};

export type Mode = "ack" | "approve";
export type ReqStatus = "pending" | "acknowledged" | "approved" | "in_progress" | "waiting" | "done" | "rejected";
export const REQ_STATUS: Record<ReqStatus, [string, string]> = {
  pending: ["รอรับเรื่อง", "bg-amber-100 text-amber-700"], acknowledged: ["รับเรื่องแล้ว", "bg-sky-100 text-sky-700"],
  approved: ["อนุมัติแล้ว", "bg-green-100 text-green-700"], in_progress: ["กำลังดำเนินการ", "bg-indigo-100 text-indigo-700"],
  waiting: ["รอผู้เกี่ยวข้อง", "bg-violet-100 text-violet-700"], done: ["เสร็จสิ้น", "bg-emerald-100 text-emerald-700"],
  rejected: ["ไม่สามารถดำเนินการ", "bg-red-100 text-red-600"],
};
export const statusLabel = (s: ReqStatus, mode: Mode) => (s === "rejected" && mode === "approve" ? "ไม่อนุมัติ" : REQ_STATUS[s][0]);

/** What a team member can do next. "approve" requests must be approved before work starts. */
export function nextStatuses(mode: Mode, s: ReqStatus): ReqStatus[] {
  if (s === "done" || s === "rejected") return [];
  const work = (["in_progress", "waiting", "done"] as ReqStatus[]).filter((x) => x !== s);
  if (mode === "approve" && (s === "pending" || s === "acknowledged")) return s === "pending" ? ["acknowledged", "approved", "rejected"] : ["approved", "rejected"];
  if (s === "pending") return ["acknowledged", "rejected"];
  return [...work, "rejected"];
}

export type FieldKey = "date" | "time" | "location" | "amount" | "qty" | "qt_no" | "customer" | "vendor" | "doc_no" | "equipment" | "system" | "new_value" | "files";
export const FIELDS: Record<FieldKey, { label: string; type: "date" | "text" | "money" | "equipment" | "files"; placeholder?: string }> = {
  date: { label: "วันที่", type: "date" },
  time: { label: "เวลา", type: "text", placeholder: "เช่น 09:00 หรือ 13:00–15:00" },
  location: { label: "สถานที่", type: "text", placeholder: "เช่น OFM ชั้น 2" },
  amount: { label: "จำนวนเงิน (บาท)", type: "money", placeholder: "เช่น 12,500" },
  qty: { label: "จำนวน", type: "text", placeholder: "เช่น 2 รีม" },
  qt_no: { label: "เลขที่ QT", type: "text", placeholder: "เช่น QT202612010001" },
  customer: { label: "ลูกค้า", type: "text" },
  vendor: { label: "ร้านค้า / ซัพพลายเออร์", type: "text" },
  doc_no: { label: "เลขที่เอกสาร", type: "text" },
  equipment: { label: "รหัสเครื่อง / อุปกรณ์", type: "equipment", placeholder: "พิมพ์รหัสหรือชื่อ เช่น CPT008" },
  system: { label: "ระบบที่ใช้", type: "text", placeholder: "เช่น Kaneo, FlowAccount" },
  new_value: { label: "ข้อมูลใหม่", type: "text" },
  files: { label: "แนบรูป / ไฟล์", type: "files" },
};
export const FIELD_KEYS = Object.keys(FIELDS) as FieldKey[];
export type FieldRules = Partial<Record<FieldKey, "req" | "opt">>;

export type RequestType = {
  code: string; team: Team; category: string; name: string; urgency: Urgency; mode: Mode;
  confidential: boolean; fields: FieldRules; hint: string | null; active: boolean; sort: number;
};
export type ReqFile = { path: string; name: string; size: number };
export type ReqEvent = { status: ReqStatus; note: string | null; by_name: string; created_at: string };
export type RequestRow = {
  id: string; no: number; employee_id: string; team: Team; title: string; urgency: Urgency; mode: Mode; confidential: boolean;
  details: string; data: Partial<Record<FieldKey, string>>; files: ReqFile[]; status: ReqStatus; created_at: string; updated_at: string;
  kaneo_state: "none" | "creating" | "ok" | "error"; kaneo_url: string | null; kaneo_error: string | null; kaneo_task_id: string | null;
  employees: { name: string; dept: string | null; contact: string | null; is_test: boolean } | null; request_events: ReqEvent[];
};
export const ticketNo = (r: { team: Team; no: number }) => `${r.team}-${String(r.no).padStart(4, "0")}`;

export const MAX_FILES = 6, MAX_FILE_BYTES = 10 * 1024 * 1024;
export const FILE_TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif", pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
