// src/app/api/requests/file/route.ts
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentActor } from "@/lib/me";
import { BUCKET, getRequest } from "@/lib/requests";

export const dynamic = "force-dynamic";

/** Opens an attachment for the person who sent it, that team's members, or HR/owner. The link lasts one minute. */
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  const [r, staff, admin] = await Promise.all([getRequest(u.get("id") ?? ""), currentActor("staff"), currentActor("admin")]);
  const f = r?.files[Number(u.get("i"))];
  const ok = r && (staff?.employeeId === r.employee_id || staff?.teams.includes(r.team) || admin?.teams.includes(r.team));
  if (!ok || !f) return new NextResponse("ไม่พบไฟล์ หรือไม่มีสิทธิ์เปิด", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const { data } = await db().storage.from(BUCKET).createSignedUrl(f.path, 60);
  return data ? NextResponse.redirect(data.signedUrl) : new NextResponse("เปิดไฟล์ไม่ได้", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
