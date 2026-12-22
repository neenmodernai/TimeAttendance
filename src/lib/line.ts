// src/lib/line.ts
// The company's LINE Official Account (Messaging API). Server only.
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { db } from "./db";

const token = () => process.env.LINE_CHANNEL_ACCESS_TOKEN;
export const lineConfigured = () => !!(token() && process.env.LINE_CHANNEL_SECRET);

async function api(method: string, path: string, body?: unknown) {
  return fetch(`https://api.line.me/v2/bot${path}`, {
    method, cache: "no-store", signal: AbortSignal.timeout(8_000),
    headers: { Authorization: `Bearer ${token()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}

/** Sends one text to one person. Uses 1 message of the account's monthly quota. Never throws. */
export async function pushLine(userId: string | null | undefined, text: string): Promise<boolean> {
  if (!userId || !lineConfigured()) return false;
  try {
    const r = await api("POST", "/message/push", { to: userId, messages: [{ type: "text", text: text.slice(0, 4900) }] });
    if (!r.ok) console.error("LINE push", r.status, (await r.text()).slice(0, 200));
    return r.ok;
  } catch (e) { console.error("LINE push", e instanceof Error ? e.message : e); return false; }
}
/** Replies are free (not counted in the quota). */
export async function replyLine(replyToken: string, text: string) {
  try { await api("POST", "/message/reply", { replyToken, messages: [{ type: "text", text }] }); } catch { /* the link itself already succeeded */ }
}

/** Account name, @id and this month's usage, for the setup page. */
export async function lineStatus() {
  if (!lineConfigured()) return { ok: false as const, error: "ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN / LINE_CHANNEL_SECRET" };
  try {
    const [info, quota, used] = await Promise.all([api("GET", "/info"), api("GET", "/message/quota"), api("GET", "/message/quota/consumption")]);
    if (!info.ok) return { ok: false as const, error: `LINE ตอบกลับ ${info.status} — ตรวจ Channel access token` };
    const i = await info.json(), q = quota.ok ? await quota.json() : {}, u = used.ok ? await used.json() : {};
    return { ok: true as const, name: i.displayName as string, basicId: i.basicId as string, limit: (q.type === "limited" ? q.value : null) as number | null, used: (u.totalUsage ?? null) as number | null };
  } catch { return { ok: false as const, error: "ติดต่อ LINE ไม่ได้ ลองใหม่อีกครั้ง" }; }
}

export function validSignature(raw: string, signature: string | null): boolean {
  const secret = process.env.LINE_CHANNEL_SECRET;
  if (!secret || !signature) return false;
  const a = createHmac("sha256", secret).update(raw).digest(), b = Buffer.from(signature, "base64");
  return a.length === b.length && timingSafeEqual(a, b);
}

const PREFIX = "ลงเวลา";
const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
/** Fresh one-time code (15 min) the employee sends to the LINE account. */
export async function newLineCode(employeeId: string, sb: SupabaseClient = db()) {
  const code = [...randomBytes(8)].map((b) => ABC[b % ABC.length]).join("");
  await sb.from("line_codes").delete().eq("employee_id", employeeId);
  const { error } = await sb.from("line_codes").insert({ code, employee_id: employeeId, expires_at: new Date(Date.now() + 15 * 60_000).toISOString() });
  return error ? null : `${PREFIX}-${code}`;
}

type LineEvent = { type: string; replyToken?: string; source?: { type?: string; userId?: string }; message?: { type: string; text?: string } };
/**
 * Only reacts to a linking code. Every other message is ignored, because customers may use the same account.
 */
export async function handleLineEvent(e: LineEvent, sb: SupabaseClient = db()): Promise<string> {
  const user = e.source?.userId;
  if (!user) return "ignored";
  if (e.type === "unfollow") {
    await sb.from("employees").update({ line_user_id: null, line_linked_at: null }).eq("line_user_id", user);
    return "unlinked";
  }
  const m = e.type === "message" && e.source?.type === "user" && e.message?.type === "text" ? /^\s*ลงเวลา\s*-?\s*([A-Z2-9]{8})\s*$/i.exec(e.message.text ?? "") : null;
  if (!m) return "ignored";
  const { data: hit } = await sb.from("line_codes").delete().eq("code", m[1].toUpperCase()).select("employee_id,expires_at").maybeSingle();
  if (!hit || +new Date(hit.expires_at) < Date.now()) {
    if (e.replyToken) await replyLine(e.replyToken, "รหัสไม่ถูกต้องหรือหมดอายุแล้ว กรุณากด “เชื่อม LINE” ในแอปลงเวลาอีกครั้ง");
    return "bad-code";
  }
  await sb.from("employees").update({ line_user_id: null, line_linked_at: null }).eq("line_user_id", user); // one LINE account = one employee
  const { data: emp } = await sb.from("employees").update({ line_user_id: user, line_linked_at: new Date().toISOString() })
    .eq("id", hit.employee_id).eq("active", true).select("name").maybeSingle();
  if (e.replyToken) await replyLine(e.replyToken, emp ? `เชื่อมบัญชีเรียบร้อย ✅\n${emp.name}\nจากนี้คุณจะได้รับแจ้งเตือนลงเวลาและความคืบหน้าของคำขอทาง LINE` : "ไม่พบพนักงานในระบบ กรุณาติดต่อ HR");
  return emp ? "linked" : "no-employee";
}
