// src/app/api/requests/team/route.ts
import { NextResponse } from "next/server";
import { currentActor } from "@/lib/me";
import { changeStatus, getRequest, listTeam, sendToKaneo } from "@/lib/requests";
import { REQ_STATUS, ReqStatus } from "@/lib/requestDefs";

export const dynamic = "force-dynamic";
export const maxDuration = 45;
const scopeOf = (v: unknown) => (v === "admin" ? "admin" : "staff");
const no = () => NextResponse.json({ error: "ไม่มีสิทธิ์ กรุณาเข้าสู่ระบบใหม่" }, { status: 401 });

export async function GET(req: Request) {
  const a = await currentActor(scopeOf(new URL(req.url).searchParams.get("scope")));
  if (!a?.teams.length) return no();
  return NextResponse.json({ teams: a.teams, ...(await listTeam(a.teams, a.withTest)) });
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const a = await currentActor(scopeOf(b.scope));
  if (!a?.teams.length) return no();
  const id = String(b.id ?? "");
  if (b.action === "kaneo") {
    const r = await getRequest(id);
    if (!r || !a.teams.includes(r.team) || r.confidential || ["pending", "rejected"].includes(r.status) || (r.mode === "approve" && r.status === "acknowledged"))
      return NextResponse.json({ error: "คำขอนี้ส่งไป Kaneo ไม่ได้" }, { status: 400 });
    const e = await sendToKaneo(r);
    return NextResponse.json(e ? { error: e } : { ok: true }, { status: e ? 502 : 200 });
  }
  if (!(String(b.status) in REQ_STATUS)) return NextResponse.json({ error: "สถานะไม่ถูกต้อง" }, { status: 400 });
  const r = await changeStatus(id, b.status as ReqStatus, String(b.note ?? ""), a);
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
