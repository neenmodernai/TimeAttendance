// src/lib/requests.ts
// Request/ticket rules on the server: who may see what, status changes, Kaneo tasks and notifications.
import type { SupabaseClient } from "@supabase/supabase-js";
import { db, getSettings } from "./db";
import { commentTask, createTask, finishTask, kaneoConfigured, KaneoTarget } from "./kaneo";
import { pushLine } from "./line";
import { appUrl, btn, details, esc, footer, sendMail, wrap } from "./mail";
import { FieldKey, FIELD_KEYS, FIELDS, nextStatuses, ReqStatus, RequestRow, RequestType, statusLabel, Team, TEAMS, ticketNo, URGENCY } from "./requestDefs";
import { thDate, thDateTime } from "./time";

export const BUCKET = "requests";
export type Actor = { name: string; employeeId: string | null; teams: Team[] };
type Result = { ok: true; warn?: string } | { ok: false; error: string };

const SEL = "id,no,employee_id,team,title,urgency,mode,confidential,details,data,files,status,created_at,updated_at,kaneo_state,kaneo_url,kaneo_error,kaneo_task_id,employees!inner(name,dept,contact,is_test),request_events(status,note,by_name,created_at)";

export async function getTypes(sb: SupabaseClient = db(), all = false): Promise<RequestType[]> {
  let q = sb.from("request_types").select("code,team,category,name,urgency,mode,confidential,fields,hint,active,sort").order("sort").order("code");
  if (!all) q = q.eq("active", true);
  return ((await q).data ?? []) as RequestType[];
}
const tidy = (r: RequestRow) => ({ ...r, request_events: [...r.request_events].sort((a, b) => a.created_at.localeCompare(b.created_at)) });

export async function getRequest(id: string, sb: SupabaseClient = db()): Promise<RequestRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await sb.from("requests").select(SEL).eq("id", id).maybeSingle();
  return data ? tidy(data as unknown as RequestRow) : null;
}
export async function listMine(employeeId: string, sb: SupabaseClient = db()) {
  const { data } = await sb.from("requests").select(SEL).eq("employee_id", employeeId).order("created_at", { ascending: false }).limit(30);
  return ((data ?? []) as unknown as RequestRow[]).map(tidy);
}
/** Inbox: everything still open plus the latest closed ones. Test requests are only included for the owner. */
export async function listTeam(teams: Team[], withTest: boolean, sb: SupabaseClient = db()) {
  if (!teams.length) return { open: [], closed: [] };
  const get = async (open: boolean) => {
    let q = sb.from("requests").select(SEL).in("team", teams).order("created_at", { ascending: false }).limit(open ? 200 : 30);
    q = open ? q.in("status", ["pending", "acknowledged", "approved", "in_progress", "waiting"]) : q.in("status", ["done", "rejected"]);
    if (!withTest) q = q.eq("employees.is_test", false);
    return (((await q).data ?? []) as unknown as RequestRow[]).map(tidy);
  };
  const [open, closed] = await Promise.all([get(true), get(false)]);
  const rank = { urgent: 0, normal: 1, general: 2 };
  open.sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending") || rank[a.urgency] - rank[b.urgency] || a.created_at.localeCompare(b.created_at));
  return { open, closed };
}
/** Number of requests nobody has picked up yet. */
export async function openCount(teams: Team[], withTest: boolean, sb: SupabaseClient = db()) {
  if (!teams.length) return 0;
  let q = sb.from("requests").select("id,employees!inner(is_test)", { count: "exact", head: true }).in("team", teams).eq("status", "pending");
  if (!withTest) q = q.eq("employees.is_test", false);
  return (await q).count ?? 0;
}
export async function teamsOf(employeeId: string, sb: SupabaseClient = db()): Promise<Team[]> {
  const { data } = await sb.from("team_members").select("team").eq("employee_id", employeeId);
  return (data ?? []).map((t) => t.team as Team);
}

/** Checked form values, or the first problem in words. */
export function checkData(type: RequestType, input: Record<string, unknown>, fileCount: number): { data: Partial<Record<FieldKey, string>> } | { error: string } {
  const data: Partial<Record<FieldKey, string>> = {};
  for (const k of FIELD_KEYS) {
    const rule = type.fields[k]; if (!rule) continue;
    const f = FIELDS[k];
    if (k === "files") { if (rule === "req" && !fileCount) return { error: "กรุณาแนบรูปหรือไฟล์" }; continue; }
    let v = String(input[k] ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
    if (!v) { if (rule === "req") return { error: `กรุณากรอก “${f.label}”` }; continue; }
    if (f.type === "date" && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(+new Date(v)))) return { error: `“${f.label}” ไม่ถูกต้อง` };
    if (f.type === "money") {
      const n = Number(v.replace(/[,฿\s]/g, "").replace(/บาท$/, ""));
      if (!(n > 0 && n < 1e9)) return { error: `“${f.label}” ต้องเป็นตัวเลข` };
      v = n.toLocaleString("en-US", { maximumFractionDigits: 2 });
    }
    data[k] = v;
  }
  return { data };
}

export const shownData = (r: Pick<RequestRow, "data">): [string, string][] =>
  FIELD_KEYS.filter((k) => r.data[k]).map((k) => [FIELDS[k].label, FIELDS[k].type === "date" ? thDate(r.data[k]!) : r.data[k]!]);

const teamLink = (r: RequestRow) => `${appUrl()}/?tab=team&r=${r.id}`;
/** Title that is safe on a lock screen or in an inbox. */
const safeTitle = (r: RequestRow) => (r.confidential ? "🔒 เรื่องส่วนตัว" : r.title);
const mark = (r: RequestRow) => (r.employees?.is_test ? "[ทดสอบ] " : "");

/** Tells the team about a new request: LINE to each member who linked it, plus email. Test requests go to the owner only. */
export async function notifyTeam(r: RequestRow, sb: SupabaseClient = db()) {
  const [s, m] = await Promise.all([getSettings(sb),
    sb.from("team_members").select("employees!inner(email,line_user_id,active)").eq("team", r.team).eq("employees.active", true)]);
  const members = ((m.data ?? []) as unknown as { employees: { email: string | null; line_user_id: string | null } }[]).map((x) => x.employees);
  const test = !!r.employees?.is_test, who = r.employees?.name ?? "-", urgent = r.urgency === "urgent" ? "🔴 เร่งด่วน · " : "";
  const head = `${mark(r)}${urgent}${TEAMS[r.team]}: ${safeTitle(r)}`;
  if (!test && s.notify.line_team) {
    const body = r.confidential ? "เปิดดูรายละเอียดในแอป" : [r.details.slice(0, 300), ...shownData(r).map(([k, v]) => `${k}: ${v}`)].join("\n");
    await Promise.all(members.map((x) => pushLine(x.line_user_id, `📨 คำขอใหม่ ${ticketNo(r)}\n${urgent}${safeTitle(r)}\nจาก ${who}\n${body}\n\n${teamLink(r)}`)));
  }
  const owner = process.env.OWNER_EMAIL ?? "";
  const to = test ? [owner] : [
    ...(s.notify.request_to_team ? members.map((x) => x.email ?? "") : []),
    ...(s.notify.request_to_team && r.team === "HR" ? s.hrEmail.split(/[,;\s]+/) : []),
    ...(r.team === "MGMT" && s.notify.request_to_owner ? [owner] : []),
  ];
  const list = [...new Set(to.map((x) => x.trim().toLowerCase()).filter(Boolean))];
  if (list.length) await sendMail(list, `[คำขอ ${ticketNo(r)}] ${head} · ${who}`, wrap(`
    <h2 style="margin:0 0 4px">${esc(safeTitle(r))}</h2>
    <p style="margin:0;color:#64748b">${esc(TEAMS[r.team])} · ${URGENCY[r.urgency][0]} · ${r.mode === "approve" ? "รออนุมัติ" : "รอรับเรื่อง"}</p>
    ${details([["จาก", `${who}${r.employees?.dept ? ` (${r.employees.dept})` : ""}`], ["ติดต่อ", r.employees?.contact],
      ...(r.confidential ? [["รายละเอียด", "เปิดดูในแอป (ไม่ส่งทางอีเมล)"] as [string, string]] : [["รายละเอียด", r.details] as [string, string], ...shownData(r)]),
      ["ไฟล์แนบ", r.files.length ? `${r.files.length} ไฟล์ (เปิดดูในแอป)` : ""], ["ส่งเมื่อ", thDateTime(r.created_at)]])}
    ${btn(r.team === "MGMT" || test ? `${appUrl()}/admin/requests` : teamLink(r), "เปิดคำขอ", "#4f46e5")}
    ${footer("เข้าสู่ระบบด้วยชื่อและ PIN ลงเวลาตามปกติ")}`));
}

async function notifyRequester(r: RequestRow, note: string | null, sb: SupabaseClient) {
  const [s, { data: e }] = await Promise.all([getSettings(sb), sb.from("employees").select("email,line_user_id").eq("id", r.employee_id).maybeSingle()]);
  if (!s.notify.request_update) return;
  const st = statusLabel(r.status, r.mode), title = r.confidential ? "เรื่องที่คุณแจ้งไว้" : r.title;
  await pushLine(e?.line_user_id, `🔔 ${ticketNo(r)}: ${st}\n${title}${note && !r.confidential ? `\nหมายเหตุ: ${note}` : ""}\n\n${appUrl()}/?tab=request`);
  if (s.staffMailTo === "staff" && e?.email) {
    await sendMail(e.email, `[คำขอ ${ticketNo(r)}] ${st} · ${title}`, wrap(`<h2 style="margin:0 0 4px">${esc(st)}</h2><p>${esc(title)}</p>${note && !r.confidential ? `<p>หมายเหตุ: ${esc(note)}</p>` : ""}${btn(`${appUrl()}/?tab=request`, "ดูคำขอของฉัน", "#4f46e5")}`));
  }
}

export type KaneoMap = Partial<Record<Team, KaneoTarget>>;
export async function getKaneoMap(sb: SupabaseClient = db()): Promise<KaneoMap> {
  const { data } = await sb.from("settings").select("value").eq("key", "kaneo_map").maybeSingle();
  return (data?.value as KaneoMap) ?? {};
}

/** Creates the Kaneo task once. The state column is claimed first, so two clicks can't create two tasks. */
export async function sendToKaneo(r: RequestRow, sb: SupabaseClient = db()): Promise<string | null> {
  if (r.confidential || r.kaneo_task_id) return null;
  const target = (await getKaneoMap(sb))[r.team];
  if (!kaneoConfigured() || !target) return `ยังไม่ได้เลือกโปรเจกต์ Kaneo ของ${TEAMS[r.team]}`;
  const { data: claimed } = await sb.from("requests").update({ kaneo_state: "creating", kaneo_error: null, updated_at: new Date().toISOString() })
    .eq("id", r.id).is("kaneo_task_id", null).or(`kaneo_state.in.(none,error),and(kaneo_state.eq.creating,updated_at.lt.${new Date(Date.now() - 120_000).toISOString()})`).select("id");
  if (!claimed?.length) return null;
  try {
    const t = await createTask(target, {
      title: `${mark(r)}[${ticketNo(r)}] ${r.title} – ${r.employees?.name ?? ""}`, urgency: r.urgency, dueDate: r.data.date,
      description: [r.details, ...shownData(r).map(([k, v]) => `${k}: ${v}`), r.files.length ? `ไฟล์แนบ: ${r.files.length} ไฟล์ (เปิดดูในแอป)` : "",
        `ผู้แจ้ง: ${r.employees?.name ?? "-"}${r.employees?.contact ? ` · ${r.employees.contact}` : ""}`, `เปิดคำขอในแอปลงเวลา: ${teamLink(r)}`].filter(Boolean).join("\n\n"),
    });
    await sb.from("requests").update({ kaneo_state: "ok", kaneo_task_id: t.id, kaneo_url: t.url }).eq("id", r.id);
    return null;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await sb.from("requests").update({ kaneo_state: "error", kaneo_error: msg.slice(0, 300) }).eq("id", r.id);
    return msg;
  }
}

/** One status change by a team member, HR or the owner. */
export async function changeStatus(id: string, to: ReqStatus, note: string, actor: Actor, sb: SupabaseClient = db()): Promise<Result> {
  const r = await getRequest(id, sb);
  if (!r || !actor.teams.includes(r.team)) return { ok: false, error: "ไม่พบคำขอ หรือไม่มีสิทธิ์" };
  if (!nextStatuses(r.mode, r.status).includes(to)) return { ok: false, error: "สถานะเปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่" };
  if (to === "approved" && actor.employeeId === r.employee_id) return { ok: false, error: "อนุมัติคำขอของตัวเองไม่ได้ ให้คนอื่นในทีมหรือเจ้าของอนุมัติ" };
  const text = note.trim().slice(0, 500) || null;
  if (to === "rejected" && !text) return { ok: false, error: "กรุณาระบุเหตุผล" };
  const { data: moved } = await sb.from("requests").update({ status: to, updated_at: new Date().toISOString() }).eq("id", id).eq("status", r.status).select("id");
  if (!moved?.length) return { ok: false, error: "มีคนอื่นอัปเดตคำขอนี้พร้อมกัน กรุณาโหลดหน้าใหม่" };
  await sb.from("request_events").insert({ request_id: id, status: to, note: text, by_name: actor.name });
  const now = { ...r, status: to };

  let warn: string | undefined;
  const accepted = to === (r.mode === "approve" ? "approved" : "acknowledged");
  if (accepted && !r.confidential) { const e = await sendToKaneo(now, sb); if (e) warn = `บันทึกแล้ว แต่ยังไม่ได้สร้างงานใน Kaneo: ${e}`; }
  if (r.kaneo_task_id && (to === "done" || to === "rejected")) {
    try {
      if (to === "rejected") await commentTask(r.kaneo_task_id, `ไม่สามารถดำเนินการ: ${text}`);
      await finishTask(r.kaneo_task_id);
    } catch (e) { warn = `บันทึกแล้ว แต่ปิดงานใน Kaneo ไม่สำเร็จ: ${e instanceof Error ? e.message : e}`; }
  }
  await notifyRequester(now, text, sb);
  return { ok: true, warn };
}
