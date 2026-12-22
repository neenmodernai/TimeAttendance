// src/app/api/line/webhook/route.ts
import { NextResponse } from "next/server";
import { handleLineEvent, validSignature } from "@/lib/line";

export const dynamic = "force-dynamic";

/** Called by LINE for messages to the company account. Only linking codes are used; nothing else is stored or answered. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get("x-line-signature"))) return NextResponse.json({ error: "bad signature" }, { status: 401 });
  let events: unknown[] = [];
  try { events = JSON.parse(raw).events ?? []; } catch { /* LINE's "Verify" button sends an empty list */ }
  for (const e of events.slice(0, 50)) try { await handleLineEvent(e as Parameters<typeof handleLineEvent>[0]); } catch (x) { console.error("line event", x); }
  return NextResponse.json({ ok: true });
}
