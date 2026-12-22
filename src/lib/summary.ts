// src/lib/summary.ts
// Half-month attendance summary for the owner (OWNER_EMAIL): covers the 1st–15th and the 16th–end of month.
// Sent by the morning cron on the first run on/after the 1st and the 16th; a settings marker stops repeats.
import type { SupabaseClient } from "@supabase/supabase-js";
import { db, getSettings } from "./db";
import { appUrl, btn, esc, footer, sendMail, wrap } from "./mail";
import { periodReport } from "./report";
import { hhmm, hrRows, hrSummary, HrRow } from "./hr";
import { fmtDays, getLeaveTypes } from "./quota";
import { changeToken } from "./changes";
import { addDays, bkkDate, thDate } from "./time";

/** The most recent half-month that has fully ended before `today`. */
export function lastHalf(today: string) {
  const day = Number(today.slice(8, 10)), ym = today.slice(0, 7);
  if (day >= 16) return { start: `${ym}-01`, end: `${ym}-15` };
  const end = addDays(`${ym}-01`, -1);
  return { start: `${end.slice(0, 7)}-16`, end };
}

const pct = (n: number | null) => (n === null ? "-" : `${Math.round(n)}%`);
const th = (s: string) => `<th style="text-align:left;padding:6px 8px 6px 0;color:#64748b;font-weight:600;border-bottom:1px solid #e2e8f0;white-space:nowrap">${s}</th>`;
const td = (s: string | number, warn = false) => `<td style="padding:6px 8px 6px 0;border-bottom:1px solid #f1f5f9;${warn ? "color:#dc2626;font-weight:600" : ""}">${s}</td>`;
const kpi = (label: string, value: string, sub = "") =>
  `<td style="padding:10px;background:#f8fafc;border-radius:8px;vertical-align:top"><div style="font-size:12px;color:#64748b">${label}</div><div style="font-size:22px;font-weight:700">${value}</div><div style="font-size:11px;color:#94a3b8">${sub}</div></td>`;

/** Who needs attention, in plain words. */
function flags(r: HrRow): string[] {
  const f: string[] = [];
  if (r.late >= 3) f.push(`สาย ${r.late} วัน`);
  if (r.norecord >= 2) f.push(`ไม่มีบันทึก ${r.norecord} วัน`);
  if (r.missing_out >= 3) f.push(`ไม่ลงเวลาออก ${r.missing_out} วัน`);
  if (r.late_streak >= 3) f.push(`สายติดกัน ${r.late_streak} วันล่าสุด`);
  return f;
}

export async function buildOwnerSummary(start: string, end: string, sb: SupabaseClient = db()) {
  const [report, types, reqs, pendingAll, changes] = await Promise.all([
    periodReport(start, end, sb),
    getLeaveTypes(sb, true),
    sb.from("leave_requests").select("status,over_quota,days,employees!inner(is_test)").eq("employees.is_test", false)
      .gte("requested_at", `${start}T00:00:00+07:00`).lte("requested_at", `${end}T23:59:59+07:00`).then((r) => r.data ?? []),
    sb.from("leave_requests").select("requested_at,employees!inner(is_test)").eq("employees.is_test", false).eq("status", "pending").order("requested_at").then((r) => r.data ?? []),
    sb.from("change_requests").select("id,summary,created_at").eq("status", "pending").order("created_at").then((r) => r.data ?? []),
  ]);
  const rows = hrRows(report).sort((a, b) => a.name.localeCompare(b.name, "th"));
  const sum = hrSummary(report);
  const t = sum.totals;
  const tName = (c: string) => types.find((x) => x.code === c)?.name_th ?? c;
  const leaveBy = Object.entries(sum.leaveBy).map(([k, v]) => `${tName(k)} ${fmtDays(v)}`).join(" · ");
  const label = `${thDate(start)} – ${thDate(end)}`;
  const attention = rows.map((r) => ({ r, f: flags(r) })).filter((x) => x.f.length);
  const reqCount = (s: string) => reqs.filter((r) => r.status === s).length;
  const oldest = pendingAll[0]?.requested_at ? Math.floor((Date.now() - +new Date(pendingAll[0].requested_at)) / 86400_000) : 0;

  const table = rows.map((r) => `<tr>${td(`<b>${esc(r.name)}</b><div style="font-size:11px;color:#94a3b8">${esc(r.dept ?? "")}</div>`)}${td(r.present)}${td(pct(r.onTimePct), (r.onTimePct ?? 100) < 70)}${td(r.late, r.late >= 3)}${td(r.norecord, r.norecord >= 2)}${td(fmtDays(r.leave_days))}${td(r.missing_out, r.missing_out >= 3)}${td(hhmm(r.avgIn))}</tr>`).join("");

  const html = wrap(`
    <h2 style="margin:0 0 2px">สรุปการลงเวลา ครึ่งเดือน</h2>
    <p style="margin:0 0 12px;color:#64748b">${label} · ${sum.headcount} คน</p>
    <table style="width:100%;border-spacing:6px;margin:0 -6px 8px"><tr>
      ${kpi("ตรงเวลา", pct(sum.onTimePct), `${t.ok} จาก ${t.ok + t.late} วันที่มา`)}
      ${kpi("สาย", String(t.late), "วัน")}
      ${kpi("ไม่มีบันทึก", String(t.norecord), "วันทำงานที่ไม่ลงเวลา/ไม่ลา")}
      ${kpi("วันลา", fmtDays(t.leave), leaveBy || "-")}
    </tr></table>

    <h3 style="margin:16px 0 6px">ต้องดู</h3>
    ${attention.length
      ? `<ul style="margin:0;padding-left:18px">${attention.map(({ r, f }) => `<li><b>${esc(r.name)}</b> — ${esc(f.join(", "))}</li>`).join("")}</ul>`
      : `<p style="margin:0;color:#16a34a">ไม่มีใครเข้าเกณฑ์ (สาย ≥3, ไม่มีบันทึก ≥2, ไม่ลงออก ≥3)</p>`}

    <h3 style="margin:16px 0 6px">ใบลา</h3>
    <p style="margin:0">ยื่นในช่วงนี้ ${reqs.length} ใบ: อนุมัติ ${reqCount("approved")} · ไม่อนุมัติ ${reqCount("denied")} · รอ ${reqCount("pending")}${reqs.some((r) => r.over_quota) ? ` · เกินสิทธิ์ ${reqs.filter((r) => r.over_quota).length}` : ""}</p>
    <p style="margin:4px 0 0;${pendingAll.length ? "color:#ea580c" : "color:#64748b"}">ค้างรอ HR อนุมัติทั้งหมด ${pendingAll.length} ใบ${pendingAll.length ? ` (เก่าสุด ${oldest} วัน)` : ""}</p>

    ${changes.length ? `
    <h3 style="margin:16px 0 6px">HR ขอเปลี่ยนแปลง รอคุณอนุมัติ (${changes.length})</h3>
    <ul style="margin:0;padding-left:18px">${changes.map((c) => {
      const link = `${appUrl()}/owner/change/${changeToken(c.id)}`;
      return `<li style="margin-bottom:6px">${esc(c.summary)} <span style="color:#94a3b8">· ${thDate(bkkDate(c.created_at))}</span><br>
        <a href="${esc(link)}?d=approved" style="color:#16a34a;font-weight:600">อนุมัติ</a> · <a href="${esc(link)}?d=rejected" style="color:#dc2626;font-weight:600">ไม่อนุมัติ</a></li>`;
    }).join("")}</ul>` : ""}

    <h3 style="margin:16px 0 6px">รายคน</h3>
    <table style="font-size:13px;border-collapse:collapse;width:100%">
      <tr>${th("ชื่อ")}${th("มา")}${th("ตรงเวลา")}${th("สาย")}${th("ไม่มีบันทึก")}${th("ลา")}${th("ไม่ลงออก")}${th("เข้าเฉลี่ย")}</tr>${table}
    </table>
    ${btn(`${appUrl()}/admin?p=custom&from=${start}&to=${end}`, "เปิดภาพรวมช่วงนี้", "#4f46e5")}
    ${footer("ส่งทุกวันที่ 1 และ 16 · ตัวเลขสีแดง = สาย ≥3, ไม่มีบันทึก ≥2, ไม่ลงออก ≥3 หรือตรงเวลาต่ำกว่า 70% · ปิดได้ที่ ตั้งค่า > การแจ้งเตือน (เจ้าของเท่านั้น)")}`);
  return { subject: `[สรุปครึ่งเดือน] ${label} · ตรงเวลา ${pct(sum.onTimePct)} · สาย ${t.late} · ไม่มีบันทึก ${t.norecord}`, html, label };
}

/** Called from the morning cron. force = send even if this period was already sent (developer menu). */
export async function maybeSendOwnerSummary(opts: { force?: boolean; dry?: boolean; sb?: SupabaseClient } = {}) {
  const sb = opts.sb ?? db();
  const { start, end } = lastHalf(bkkDate());
  const marker = `${start}_${end}`;
  const s = await getSettings(sb);
  const to = process.env.OWNER_EMAIL;
  const { data: last } = await sb.from("settings").select("value").eq("key", "last_owner_summary").maybeSingle();
  const base = { period: marker, to: to ? to.replace(/^(.).*(@.*)$/, "$1***$2") : null, alreadySent: last?.value === marker };
  if (!to) return { ...base, skipped: "OWNER_EMAIL not set" };
  if (!opts.force && !s.notify.owner_summary) return { ...base, skipped: "owner summary switched off" };
  if (!opts.force && base.alreadySent) return { ...base, skipped: "already sent for this period" };
  if (opts.dry) return { ...base, dry: true };
  const { subject, html } = await buildOwnerSummary(start, end, sb);
  const sent = await sendMail(to, subject, html);
  if (sent) await sb.from("settings").upsert({ key: "last_owner_summary", value: marker });
  return { ...base, sent };
}
