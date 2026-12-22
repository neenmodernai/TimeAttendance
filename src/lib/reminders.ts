// src/lib/reminders.ts
import type { SupabaseClient } from "@supabase/supabase-js";
import { db, getSettings } from "./db";
import { lineConfigured, pushLine } from "./line";
import { appUrl, btn, esc, footer, sendMail, wrap } from "./mail";
import { BoardRow, todayBoard } from "./report";
import { bkkDate, bkkTime, isoWeekday, thDate } from "./time";

export type ReminderKind = "morning" | "evening";

const th = (s: string) => `<th style="text-align:left;padding:6px 10px 6px 0;color:#64748b;font-weight:600;border-bottom:1px solid #e2e8f0">${s}</th>`;
const td = (s: string) => `<td style="padding:6px 10px 6px 0;border-bottom:1px solid #f1f5f9">${s}</td>`;

/**
 * morning: active staff with no punch today (and not on approved leave)
 * evening: checked in but never checked out
 * Staff reminders go to each person only when staffMailTo = "staff"; HR always gets the full list (when enabled).
 * dry = true only reports who WOULD be contacted.
 */
export async function runReminders(kind: ReminderKind, opts: { dry?: boolean; force?: boolean; sb?: SupabaseClient } = {}) {
  const sb = opts.sb ?? db();
  const today = bkkDate();
  const s = await getSettings(sb);
  const base = { date: today, kind };
  if (!opts.force) {
    if (!s.workDays.includes(isoWeekday(today)) || s.holidays.includes(today)) return { ...base, skipped: "not a work day" };
  }
  const staffOn = s.notify[kind === "morning" ? "morning_staff" : "evening_staff"];
  // While staff mail is redirected to HR, a "staff" reminder means "include them in HR's list".
  const toStaff = staffOn && s.staffMailTo === "staff";
  const toHr = s.notify[kind === "morning" ? "morning_hr" : "evening_hr"] || (staffOn && s.staffMailTo === "hr");
  const toLine = s.notify.line_reminder && lineConfigured();
  if (!opts.force && !toStaff && !toHr && !toLine) return { ...base, skipped: `${kind} reminders switched off in settings` };
  const board = await todayBoard(sb);
  const targets = board.filter((r) => (kind === "morning" ? r.state === "none" : r.state === "in" || r.state === "late"));
  const list = targets.map((t) => ({ name: t.name, email: t.email }));
  const { data: linked } = toLine && targets.length
    ? await sb.from("employees").select("id,line_user_id").in("id", targets.map((t) => t.id)).not("line_user_id", "is", null)
    : { data: [] as { id: string; line_user_id: string }[] };
  const lineOf = new Map((linked ?? []).map((l) => [l.id as string, l.line_user_id as string]));
  if (opts.dry) return { ...base, dry: true, sendsTo: { staff: toStaff, hr: toHr, line: lineOf.size }, targets: list };

  const text = kind === "morning"
    ? { subj: `⏰ ยังไม่ได้ลงเวลาเข้างาน · ${thDate(today)}`, body: `ระบบยังไม่พบการลงเวลาเข้างานของคุณวันนี้ (${thDate(today)}) — เข้างานตั้งแต่ ${s.lateFrom} น. ถือว่าสาย กรุณาลงเวลาทันที หากลาให้แจ้งลาในระบบ`, label: "ลงเวลาเข้างาน" }
    : { subj: `⏰ ยังไม่ได้ลงเวลาออกงาน · ${thDate(today)}`, body: `คุณลงเวลาเข้างานวันนี้ (${thDate(today)}) แล้ว แต่ยังไม่ได้ลงเวลาออกงาน`, label: "ลงเวลาออกงาน" };
  let emailed = 0;
  if (toStaff || opts.force) {
    for (const t of targets) {
      if (!t.email || s.staffMailTo !== "staff") continue;
      const { error } = await sb.from("notification_log").insert({ kind, employee_id: t.id, for_date: today });
      if (error) continue; // already sent today (unique violation)
      const extra = kind === "evening" && t.first_in ? `<p>เวลาเข้างาน: <b>${bkkTime(t.first_in)} น.</b></p>` : "";
      const ok = await sendMail(t.email, text.subj, wrap(`<h2 style="margin:0 0 8px">${esc(t.name)}</h2><p>${esc(text.body)}</p>${extra}${btn(appUrl(), text.label, "#4f46e5")}
        ${toHr ? footer("รายชื่อผู้ที่ไม่ได้ลงเวลาถูกส่งให้ HR ทุกวัน") : ""}`));
      if (ok) emailed++;
    }
  }

  let lined = 0;
  await Promise.all(targets.filter((t) => lineOf.has(t.id)).map(async (t) => {
    const { error } = await sb.from("notification_log").insert({ kind: `line_${kind}`, employee_id: t.id, for_date: today });
    if (error) return; // already sent today
    if (await pushLine(lineOf.get(t.id), `⏰ ${t.name}\n${text.body}\n\n${text.label}: ${appUrl()}`)) lined++;
    else await sb.from("notification_log").delete().eq("kind", `line_${kind}`).eq("employee_id", t.id).eq("for_date", today);
  }));

  let digest = false;
  if (targets.length && s.hrEmail && (toHr || opts.force)) {
    digest = await sendMail(s.hrEmail, hrSubject(kind, targets.length, today), hrDigest(kind, targets, board, today, s.lateFrom));
  }
  return { ...base, targets: list, emailed, line: lined, digest };
}

const hrSubject = (kind: ReminderKind, n: number, today: string) =>
  `[${kind === "morning" ? "ยังไม่ลงเวลาเข้า" : "ยังไม่ลงเวลาออก"}] ${n} คน · ${thDate(today)}`;

/** HR list: who, department, phone/Line to follow up, and (evening) when they checked in. */
export function hrDigest(kind: ReminderKind, targets: BoardRow[], board: BoardRow[], today: string, lateFrom: string) {
  const count = (st: BoardRow["state"]) => board.filter((b) => b.state === st).length;
  const present = count("in") + count("late") + count("out");
  const onLeave = board.filter((b) => b.state === "leave");
  const rows = targets.map((t) => `<tr>${td(`<b>${esc(t.name)}</b>`)}${td(esc(t.dept ?? "-"))}${td(esc(t.contact ?? "-"))}${
    kind === "evening" ? td(t.first_in ? `${bkkTime(t.first_in)} น.${t.state === "late" ? " (สาย)" : ""}` : "-") : ""}</tr>`).join("");
  const head = kind === "morning"
    ? `ยังไม่ลงเวลาเข้างาน ${targets.length} คน`
    : `ลงเวลาเข้าแล้ว แต่ยังไม่ลงเวลาออก ${targets.length} คน`;
  return wrap(`
    <h2 style="margin:0 0 4px">${head}</h2>
    <p style="margin:0 0 10px;color:#64748b">${thDate(today)} · มาทำงาน ${present}/${board.length} คน · ลา ${onLeave.length} คน${kind === "morning" ? ` · เข้างานตั้งแต่ ${lateFrom} น. ถือว่าสาย` : ""}</p>
    <table style="font-size:14px;border-collapse:collapse;width:100%">
      <tr>${th("ชื่อ")}${th("แผนก")}${th("โทร / Line")}${kind === "evening" ? th("เข้างาน") : ""}</tr>${rows}
    </table>
    ${onLeave.length ? `<p style="margin-top:12px;color:#64748b">ลาวันนี้ (อนุมัติแล้ว): ${onLeave.map((b) => esc(b.name)).join(", ")}</p>` : ""}
    ${btn(appUrl() + "/admin", "เปิดหน้า HR", "#4f46e5")}
    ${footer("ไม่รวมคนที่ลาอนุมัติแล้ว และวันหยุดที่ตั้งไว้ · เปิด/ปิดได้ที่ ตั้งค่า > การแจ้งเตือน")}`);
}
