// src/app/admin/requestActions.ts
"use server";
import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { downloadSheet, parseEquipment, replaceEquipment } from "@/lib/equipment";
import { listProjects } from "@/lib/kaneo";
import { getTypes, KaneoMap } from "@/lib/requests";
import { FIELD_KEYS, FieldRules, Team, TEAM_KEYS, URGENCY } from "@/lib/requestDefs";
import { allow } from "@/lib/access";

const go = (path: string, key: "e" | "ok", msg: string): never => { revalidatePath("/admin", "layout"); redirect(`${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}`); };
const CONNECT = "/admin/connect";

/** Each team edits its own topics; the owner edits every team's. */
export async function saveRequestType(fd: FormData) {
  const me = await allow("request_types");
  const text = (k: string, n: number) => String(fd.get(k) ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const team = TEAM_KEYS.find((t) => t === fd.get("team"));
  if (!team || !me.teams.includes(team)) return go("/admin/request-types", "e", "ไม่มีสิทธิ์แก้หัวข้อของฝ่ายนี้");
  const page = `/admin/request-types?team=${team}`;
  const all = await getTypes(undefined, true), code = text("code", 20);
  const before = all.find((t) => t.code === code);
  if (code && before?.team !== team) return go(page, "e", "ไม่พบหัวข้อนี้");
  const name = text("name", 120), category = text("category", 80);
  if (!name || !category) return go(page, "e", "กรุณากรอกชื่อหัวข้อและหมวด");
  const fields: FieldRules = {};
  for (const k of FIELD_KEYS) { const v = fd.get(`f_${k}`); if (v === "req" || v === "opt") fields[k] = v; }
  const sameCat = all.filter((t) => t.team === team && t.category === category);
  const { error } = await db().from("request_types").upsert({
    code: before?.code ?? `${team.toLowerCase()}_${randomBytes(4).toString("hex")}`, team, name, category, fields,
    urgency: String(fd.get("urgency")) in URGENCY ? String(fd.get("urgency")) : "normal", mode: fd.get("mode") === "approve" ? "approve" : "ack",
    confidential: fd.get("confidential") === "on", active: fd.get("active") === "on", hint: text("hint", 300) || null,
    sort: before?.sort ?? (sameCat.length ? Math.max(...sameCat.map((t) => t.sort)) + 1 : 9999),
  }, { onConflict: "code" });
  return error ? go(page, "e", "บันทึกไม่สำเร็จ: " + error.message) : go(page, "ok", `บันทึก “${name}” แล้ว`);
}

/** Delete, move up/down inside its category, or rename a whole category. Old requests keep their own title. */
export async function editTopics(fd: FormData) {
  const me = await allow("request_types");
  const team = TEAM_KEYS.find((t) => t === fd.get("team"));
  if (!team || !me.teams.includes(team)) return go("/admin/request-types", "e", "ไม่มีสิทธิ์แก้หัวข้อของฝ่ายนี้");
  const page = `/admin/request-types?team=${team}`, sb = db(), what = String(fd.get("do"));
  const list = (await getTypes(sb, true)).filter((t) => t.team === team);
  if (what === "rename") {
    const from = String(fd.get("category")), to = String(fd.get("to") ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!to || !list.some((t) => t.category === from)) return go(page, "e", "กรุณาใส่ชื่อหมวด");
    const { error } = await sb.from("request_types").update({ category: to }).eq("team", team).eq("category", from);
    return error ? go(page, "e", error.message) : go(page, "ok", `เปลี่ยนชื่อหมวดเป็น “${to}” แล้ว`);
  }
  const i = list.findIndex((t) => t.code === fd.get("code"));
  if (i < 0) return go(page, "e", "ไม่พบหัวข้อนี้");
  if (what === "delete") {
    const { error } = await sb.from("request_types").delete().eq("code", list[i].code).eq("team", team);
    return error ? go(page, "e", error.message) : go(page, "ok", `ลบ “${list[i].name}” แล้ว คำขอเดิมยังอยู่ครบ`);
  }
  // move: swap with the neighbour in the same category, then renumber what changed
  const step = what === "up" ? -1 : 1;
  let j = i + step;
  while (list[j] && list[j].category !== list[i].category) j += step;
  if (!list[j]) return go(page, "ok", "อยู่ตำแหน่งสุดท้ายแล้ว");
  const base = Math.min(...list.map((t) => t.sort));
  const next = [...list]; [next[i], next[j]] = [next[j], next[i]];
  const moved = next.map((t, n) => ({ ...t, sort: base + n * 10 })).filter((t) => list.find((x) => x.code === t.code)!.sort !== t.sort);
  const { error } = await sb.from("request_types").upsert(moved, { onConflict: "code" });
  return error ? go(page, "e", error.message) : go(page, "ok", `ย้าย “${list[i].name}” แล้ว`);
}

export async function syncEquipment() {
  await allow("equipment");
  const csv = await downloadSheet();
  if (!csv) return go(CONNECT, "e", "อ่านชีตไม่ได้ เพราะชีตยังไม่ได้แชร์แบบ “ทุกคนที่มีลิงก์ดูได้” ใช้วิธีวางข้อมูลด้านล่างแทนได้");
  const r = await replaceEquipment(parseEquipment(csv));
  return go(CONNECT, r.ok ? "ok" : "e", r.msg);
}
export async function pasteEquipment(fd: FormData) {
  await allow("equipment");
  const r = await replaceEquipment(parseEquipment(String(fd.get("text") ?? "").slice(0, 400_000)));
  return go(CONNECT, r.ok ? "ok" : "e", r.msg);
}

export async function saveTeams(fd: FormData) {
  await allow("owner");
  const sb = db();
  const { data: emps } = await sb.from("employees").select("id").eq("active", true).eq("is_test", false);
  const ok = new Set((emps ?? []).map((e) => e.id as string));
  const rows = fd.getAll("m").map((m) => String(m).split(":")).filter(([t, id]) => TEAM_KEYS.includes(t as Team) && ok.has(id)).map(([team, employee_id]) => ({ team, employee_id }));
  if (rows.length) { const { error } = await sb.from("team_members").upsert(rows, { onConflict: "team,employee_id" }); if (error) return go(CONNECT, "e", error.message); }
  const keep = new Set(rows.map((r) => `${r.team}:${r.employee_id}`));
  const { data: now } = await sb.from("team_members").select("team,employee_id");
  await Promise.all((now ?? []).filter((m) => !keep.has(`${m.team}:${m.employee_id}`)).map((m) => sb.from("team_members").delete().eq("team", m.team).eq("employee_id", m.employee_id)));
  return go(CONNECT, "ok", "บันทึกผู้รับผิดชอบแล้ว");
}

export async function saveKaneoMap(fd: FormData) {
  await allow("owner");
  let list: Awaited<ReturnType<typeof listProjects>>;
  try { list = await listProjects(); } catch (e) { return go(CONNECT, "e", e instanceof Error ? e.message : String(e)); }
  const map: KaneoMap = {};
  for (const t of TEAM_KEYS) {
    const p = list.find((x) => x.projectId === fd.get(t));
    if (p) map[t] = { workspaceId: p.workspaceId, projectId: p.projectId, projectName: p.projectName };
  }
  const { error } = await db().from("settings").upsert({ key: "kaneo_map", value: map });
  return error ? go(CONNECT, "e", error.message) : go(CONNECT, "ok", "บันทึกโปรเจกต์ Kaneo แล้ว");
}
