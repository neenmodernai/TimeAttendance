// src/app/api/cron/remind/route.ts
import { NextResponse } from "next/server";
import { runReminders } from "@/lib/reminders";
import { maybeSendOwnerSummary } from "@/lib/summary";

export const dynamic = "force-dynamic";

/** Called by Vercel Cron (see vercel.json). Vercel sends "Authorization: Bearer $CRON_SECRET". */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const kind = new URL(req.url).searchParams.get("kind") === "evening" ? "evening" : "morning";
  const reminders = await runReminders(kind);
  // The morning run also sends the owner's half-month summary when a new one is due (1st / 16th).
  const ownerSummary = kind === "morning" ? await maybeSendOwnerSummary().catch((e) => ({ error: String(e) })) : undefined;
  return NextResponse.json({ ...reminders, ownerSummary });
}
