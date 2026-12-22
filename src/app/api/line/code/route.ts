// src/app/api/line/code/route.ts
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lineStatus, newLineCode } from "@/lib/line";
import { currentEmployee } from "@/lib/me";

/** Linking code + ready-made links: add the company account, and open its chat with the code already typed. */
export async function POST() {
  const me = await currentEmployee();
  if (!me) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบใหม่" }, { status: 401 });
  const s = await lineStatus();
  if (!s.ok) return NextResponse.json({ error: "ยังไม่เปิดใช้ LINE กรุณาแจ้ง HR" }, { status: 503 });
  const code = await newLineCode(me.id);
  if (!code) return NextResponse.json({ error: "สร้างรหัสไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const id = encodeURIComponent(s.basicId);
  return NextResponse.json({ code, account: s.name, basicId: s.basicId, addUrl: `https://line.me/R/ti/p/${id}`, sendUrl: `https://line.me/R/oaMessage/${id}/?${encodeURIComponent(code)}` });
}

export async function DELETE() {
  const me = await currentEmployee();
  if (!me) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบใหม่" }, { status: 401 });
  await db().from("employees").update({ line_user_id: null, line_linked_at: null }).eq("id", me.id);
  return NextResponse.json({ ok: true });
}
