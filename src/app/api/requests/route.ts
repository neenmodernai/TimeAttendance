// src/app/api/requests/route.ts
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentEmployee } from "@/lib/me";
import { BUCKET, checkData, getRequest, getTypes, listMine, notifyTeam } from "@/lib/requests";
import { MAX_FILES, ReqFile } from "@/lib/requestDefs";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
const no = () => NextResponse.json({ error: "กรุณาเข้าสู่ระบบใหม่" }, { status: 401 });

/** Everything the "คำขอ" tab needs: topics, equipment codes and my own requests. */
export async function GET() {
  const me = await currentEmployee();
  if (!me) return no();
  const [types, equipment, mine] = await Promise.all([
    getTypes(), db().from("equipment").select("code,kind,model,holder,location").order("code").then((r) => r.data ?? []), listMine(me.id),
  ]);
  // Kaneo errors are for the team, not for the person asking
  return NextResponse.json({ types, equipment, mine: mine.map(({ kaneo_error: _e, kaneo_task_id: _t, kaneo_url: _u, kaneo_state: _s, ...r }) => r) });
}

export async function POST(req: Request) {
  const me = await currentEmployee();
  if (!me) return no();
  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
  const b = await req.json().catch(() => ({}));
  const sb = db();
  const type = (await getTypes(sb)).find((t) => t.code === b.type);
  if (!type) return bad("กรุณาเลือกเรื่องที่ต้องการแจ้ง");
  const text = String(b.details ?? "").trim().slice(0, 3000);
  if (!text) return bad("กรุณากรอกรายละเอียด");

  // Attachments must be files this person has just uploaded (their own folder, really there)
  const files: ReqFile[] = [];
  if (type.fields.files && Array.isArray(b.files) && b.files.length) {
    if (b.files.length > MAX_FILES) return bad(`แนบได้ไม่เกิน ${MAX_FILES} ไฟล์`);
    const own = new RegExp(`^${me.id}/([0-9a-f-]{36}\\.[a-z]{3,4})$`);
    for (const f of b.files as Record<string, unknown>[]) {
      const m = own.exec(String(f?.path ?? ""));
      const { data } = m ? await sb.storage.from(BUCKET).list(me.id, { search: m[1], limit: 1 }) : { data: null };
      if (!m || !data?.length) return bad("ไฟล์แนบอัปโหลดไม่สำเร็จ กรุณาแนบใหม่");
      files.push({ path: `${me.id}/${m[1]}`, name: String(f.name ?? "ไฟล์").slice(0, 120), size: Number(data[0].metadata?.size) || 0 });
    }
  }
  const checked = checkData(type, (b.data ?? {}) as Record<string, unknown>, files.length);
  if ("error" in checked) return bad(checked.error);
  if (checked.data.equipment && checked.data.equipment !== "ไม่ทราบรหัส") {
    const code = checked.data.equipment.toUpperCase();
    const { data } = await sb.from("equipment").select("code").eq("code", code).maybeSingle();
    if (!data) return bad("ไม่พบรหัสเครื่องนี้ กรุณาเลือกจากรายการ");
    checked.data.equipment = code;
  }

  const { count } = await sb.from("requests").select("id", { count: "exact", head: true }).eq("employee_id", me.id).gte("created_at", new Date(Date.now() - 86400_000).toISOString());
  if ((count ?? 0) >= 30) return bad("วันนี้ส่งคำขอครบ 30 เรื่องแล้ว กรุณาติดต่อฝ่ายที่เกี่ยวข้องโดยตรง", 429);

  const { data: made, error } = await sb.from("requests").insert({
    employee_id: me.id, type_code: type.code, team: type.team, title: type.name, urgency: type.urgency, mode: type.mode, confidential: type.confidential,
    details: text, data: checked.data, files,
  }).select("id").single();
  if (error) { console.error("request insert", error.message); return bad("ส่งไม่สำเร็จ ลองใหม่อีกครั้ง", 500); }
  await sb.from("request_events").insert({ request_id: made.id, status: "pending", by_name: me.name });
  try { const r = await getRequest(made.id, sb); if (r) await notifyTeam(r, sb); } catch (e) { console.error("notifyTeam", e); }
  return NextResponse.json({ ok: true });
}
