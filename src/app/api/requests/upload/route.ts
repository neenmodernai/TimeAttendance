// src/app/api/requests/upload/route.ts
import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentEmployee } from "@/lib/me";
import { BUCKET } from "@/lib/requests";
import { FILE_TYPES, MAX_FILE_BYTES } from "@/lib/requestDefs";

/** Gives the browser a one-time address to upload one file straight to private storage. */
export async function POST(req: Request) {
  const me = await currentEmployee();
  if (!me) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบใหม่" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const ext = /\.([a-z0-9]+)$/i.exec(String(b.name ?? ""))?.[1].toLowerCase() ?? "";
  if (!FILE_TYPES[ext]) return NextResponse.json({ error: "แนบได้เฉพาะรูป, PDF, Word (.docx), Excel (.xlsx)" }, { status: 400 });
  if (!(Number(b.size) > 0 && Number(b.size) <= MAX_FILE_BYTES)) return NextResponse.json({ error: "ไฟล์ใหญ่เกิน 10 MB" }, { status: 400 });
  const path = `${me.id}/${randomUUID()}.${ext}`;
  const { data, error } = await db().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error) { console.error("upload url", error.message); return NextResponse.json({ error: "อัปโหลดไม่ได้ในขณะนี้" }, { status: 500 }); }
  return NextResponse.json({ url: data.signedUrl, path, contentType: FILE_TYPES[ext] });
}
