// src/components/WhoIsOut.tsx
"use client";
import { useState } from "react";
import type { OutDay } from "@/lib/teamLeave";

const shortDate = (ymd: string) =>
  new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(ymd + "T00:00:00Z"));
const firstName = (n: string) => n.split(" ")[0];

/** "Who's off" strip: one line for today, tap to see the coming work days. Names and dates only.
 * Used on the staff home screen and, with `always` (also shown when nobody is off), on the HR/owner overview. */
export function WhoIsOut({ days, today, always }: { days: OutDay[]; today: string; always?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!always && !days.some((d) => d.people.length)) return null;
  const todays = days.find((d) => d.date === today)?.people ?? [];
  const upcoming = days.filter((d) => d.date !== today && d.people.length);
  const next = upcoming[0];
  const dayLabel = (d: string, i: number) => (d === today ? "วันนี้" : i === 1 && days[0].date === today ? "พรุ่งนี้" : shortDate(d));
  // "until" is shown once, on the first day a person appears in the list
  const firstSeen = new Map<string, string>();
  for (const d of days) for (const p of d.people) if (!firstSeen.has(p.id)) firstSeen.set(p.id, d.date);
  const tag = (p: OutDay["people"][number], date: string) =>
    p.half ? "ครึ่งวัน" : p.until !== date && firstSeen.get(p.id) === date ? `ถึง ${shortDate(p.until)}` : "";
  return (
    <section className="overflow-hidden rounded-2xl border border-sky-200 bg-sky-50">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className="text-xl" aria-hidden>🌴</span>
        <span className="min-w-0 flex-1">
          {todays.length ? (
            <>
              <span className="block text-xs font-semibold text-sky-700">วันนี้ลา {todays.length} คน</span>
              <span className="block truncate text-sm font-medium text-slate-800">
                {todays.map((p) => `${p.isMe ? "คุณ" : firstName(p.name)}${p.half ? " (ครึ่งวัน)" : ""}`).join(" · ")}
              </span>
            </>
          ) : (
            <>
              <span className="block text-xs font-semibold text-sky-700">วันนี้ไม่มีใครลา</span>
              {next && <span className="block truncate text-sm text-slate-700">ถัดไป: {next.people.map((p) => firstName(p.name)).join(", ")} · {shortDate(next.date)}</span>}
            </>
          )}
        </span>
        <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-sky-700">
          {open ? "ปิด" : `สัปดาห์นี้${upcoming.length ? ` (${upcoming.length} วัน)` : ""}`}
        </span>
      </button>
      {open && (
        <ul className="divide-y divide-sky-100 border-t border-sky-200 bg-white">
          {days.map((d, i) => (
            <li key={d.date} className="flex gap-3 px-4 py-2.5">
              <span className={`w-20 shrink-0 text-xs font-semibold ${d.date === today ? "text-sky-700" : "text-slate-500"}`}>{dayLabel(d.date, i)}</span>
              <span className="flex flex-1 flex-wrap gap-1.5">
                {d.people.length === 0 && <span className="text-xs text-slate-300">ไม่มีใครลา</span>}
                {d.people.map((p) => (
                  <span key={p.id} className={`rounded-full px-2.5 py-0.5 text-xs ${p.isMe ? "bg-indigo-100 font-semibold text-indigo-700" : "bg-slate-100 text-slate-700"}`}>
                    {p.isMe ? "คุณ" : p.name}{tag(p, d.date) && <span className="ml-1 text-slate-400">{tag(p, d.date)}</span>}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
