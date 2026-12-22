// src/app/api/profile/route.ts
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentEmployee } from "@/lib/me";

/** Staff can add or correct their own email (used for request updates and team notifications). */
export async function POST(req: Request) {
  const me = await currentEmployee();
  if (!me) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบใหม่" }, { status: 401 });
  const email = String((await req.json().catch(() => ({}))).email ?? "").trim().toLowerCase().slice(0, 120);
  if (email && !/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(email)) return NextResponse.json({ error: "รูปแบบอีเมลไม่ถูกต้อง" }, { status: 400 });
  const { error } = await db().from("employees").update({ email: email || null }).eq("id", me.id);
  return error ? NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 500 }) : NextResponse.json({ ok: true });
}
