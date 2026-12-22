// src/lib/equipment.ts
// Equipment list for the request form, refreshed from the "OFMP PC Spec List" Google Sheet (tab "PC").
import type { SupabaseClient } from "@supabase/supabase-js";
import { db } from "./db";

export type Equipment = { code: string; kind: string; model: string | null; holder: string | null; location: string | null };
const KIND: Record<string, string> = { CPT: "คอมพิวเตอร์", PT: "เครื่องพิมพ์ / สแกน", UPS: "UPS", MN: "จอ", MS: "เมาส์", KB: "คีย์บอร์ด" };

/** Reads CSV (comma) or text pasted from Google Sheets (tab), including quoted cells with line breaks. */
export function parseTable(text: string): string[][] {
  const sep = text.split("\n", 1)[0].includes("\t") ? "\t" : ",";
  const rows: string[][] = []; let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** Columns A–D: ID, Brand/Model, ผู้ใช้, ตำแหน่งเครื่อง. Rows without a proper code (headings, spares, ".old") and sold machines are skipped. */
export function parseEquipment(text: string): Equipment[] {
  const clean = (s?: string) => (s ?? "").replace(/\s+/g, " ").trim() || null;
  const out = new Map<string, Equipment>();
  for (const r of parseTable(text)) {
    const code = (r[0] ?? "").trim().toUpperCase(), m = /^[A-Z]{2}-([A-Z]{2,4})\d{3}$/.exec(code);
    if (m && !/ขายแล้ว/.test(r[3] ?? "")) out.set(code, { code, kind: KIND[m[1]] ?? "อื่น ๆ", model: clean(r[1]), holder: clean(r[2]), location: clean(r[3]) });
  }
  return [...out.values()];
}

/** The sheet's address lives in the database, not in this public repository. */
export async function sheetUrl(sb: SupabaseClient = db()): Promise<string | null> {
  const { data } = await sb.from("settings").select("value").eq("key", "equipment_sheet_url").maybeSingle();
  return typeof data?.value === "string" ? data.value : null;
}
/** Works only when the sheet is shared as "anyone with the link can view". */
export async function downloadSheet(): Promise<string | null> {
  const id = /\/spreadsheets\/d\/([\w-]{20,})/.exec((await sheetUrl()) ?? "")?.[1];
  if (!id) return null;
  try {
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=0`, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    return r.ok && (r.headers.get("content-type") ?? "").includes("text/csv") ? await r.text() : null;
  } catch { return null; }
}

/** Makes the table match the list. Refuses a list that looks incomplete so a bad paste cannot wipe it. */
export async function replaceEquipment(list: Equipment[], sb: SupabaseClient = db()): Promise<{ ok: boolean; msg: string }> {
  if (!list.length) return { ok: false, msg: "ไม่พบรหัสเครื่องในข้อมูล — คัดลอกจากชีตแท็บ PC ให้รวมคอลัมน์ ID ด้วย" };
  const { data: old } = await sb.from("equipment").select("code");
  const before = (old ?? []).map((x) => x.code as string);
  if (before.length > 10 && list.length < before.length / 2) return { ok: false, msg: `ได้มาแค่ ${list.length} รายการ จากเดิม ${before.length} — น่าจะคัดลอกมาไม่ครบ จึงยังไม่เปลี่ยนข้อมูล` };
  const now = new Date().toISOString();
  const { error } = await sb.from("equipment").upsert(list.map((e) => ({ ...e, updated_at: now })), { onConflict: "code" });
  if (error) return { ok: false, msg: "บันทึกไม่สำเร็จ: " + error.message };
  const keep = new Set(list.map((e) => e.code)), gone = before.filter((c) => !keep.has(c)), added = list.filter((e) => !before.includes(e.code)).length;
  if (gone.length) await sb.from("equipment").delete().in("code", gone);
  return { ok: true, msg: `อัปเดตแล้ว ${list.length} รายการ (เพิ่ม ${added}, ลบ ${gone.length})` };
}
