// src/app/admin/(panel)/employees/export/route.ts
// Full history of one employee (punches + leave) as CSV, e.g. to keep before a permanent delete.
import { db } from "@/lib/db";
import { getLeaveTypes } from "@/lib/quota";
import { currentAccess } from "@/lib/access";
import { bkkTime } from "@/lib/time";
import { KIND_TH, Kind, STATUS_TH, LeaveStatus } from "@/lib/types";

export const dynamic = "force-dynamic";
const q = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export async function GET(req: Request) {
  if (!(await currentAccess())?.can("employees")) return new Response("unauthorized", { status: 401 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const sb = db();
  const { data: emp } = await sb.from("employees").select("name,dept").eq("id", id).maybeSingle();
  if (!emp) return new Response("not found", { status: 404 });
  const punches: { kind: Kind; punched_at: string; work_date: string; gps_ok: boolean; distance_m: number | null; note: string | null }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await sb.from("punches").select("kind,punched_at,work_date,gps_ok,distance_m,note").eq("employee_id", id).order("punched_at").range(from, from + 999);
    punches.push(...((data ?? []) as typeof punches));
    if (!data || data.length < 1000) break;
  }
  const [{ data: leaves }, types] = await Promise.all([
    sb.from("leave_requests").select("leave_type,start_date,days,reason,status,requested_at").eq("employee_id", id).order("start_date"),
    getLeaveTypes(sb, true),
  ]);
  const lines = [
    [`ประวัติ: ${emp.name}`, emp.dept ?? ""].map(q).join(","), "",
    ["ประเภทรายการ", "วันที่", "เวลา / จำนวนวัน", "รายการ", "GPS", "ระยะ (ม.)", "หมายเหตุ / เหตุผล", "สถานะ"].map(q).join(","),
    ...punches.map((p) => ["ลงเวลา", p.work_date, bkkTime(p.punched_at), KIND_TH[p.kind] ?? p.kind, p.gps_ok ? "ในพื้นที่" : "นอกพื้นที่", p.distance_m, p.note, ""].map(q).join(",")),
    ...(leaves ?? []).map((l) => ["ใบลา", l.start_date, l.days, types.find((t) => t.code === l.leave_type)?.name_th ?? l.leave_type, "", "", l.reason, STATUS_TH[l.status as LeaveStatus] ?? l.status].map(q).join(",")),
  ];
  const safe = emp.name.replace(/[^\p{L}\p{N}]+/gu, "_");
  return new Response("﻿" + lines.join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`history-${safe}.csv`)}` },
  });
}
