// src/lib/teamLeave.ts
// "Who is off" for the staff home screen: approved leave of active staff, today and the next few work days.
// Shows names and dates only — never the leave type or reason.
import type { SupabaseClient } from "@supabase/supabase-js";
import { db, getSettings } from "./db";
import { addDays, isoWeekday } from "./time";

export type OutPerson = { id: string; name: string; dept: string | null; half: boolean; until: string; isMe: boolean };
export type OutDay = { date: string; people: OutPerson[] };

type LeaveRow = { employee_id: string; start_date: string; days: number; employees: { name: string; dept: string | null; active: boolean } | null };

/** Pure: spread each leave over its working days, then group by date for `horizon` work days from today. */
export function buildOutDays(leaves: LeaveRow[], today: string, workDays: number[], holidays: string[], meId: string, horizon = 6): OutDay[] {
  const isWork = (d: string) => workDays.includes(isoWeekday(d)) && !holidays.includes(d);
  const dates: string[] = [];
  for (let d = today, i = 0; dates.length < horizon && i < 30; d = addDays(d, 1), i++) if (isWork(d) || d === today) dates.push(d);
  const byDate = new Map<string, OutPerson[]>(dates.map((d) => [d, []]));
  for (const l of leaves) {
    if (!l.employees?.active) continue;
    // working dates of this leave; the last one is "half" when the day count ends in .5
    const spans: { date: string; half: boolean }[] = [];
    let left = Number(l.days);
    for (let d = l.start_date, i = 0; left > 0 && i < 120; d = addDays(d, 1), i++) {
      if (!isWork(d)) continue;
      spans.push({ date: d, half: left < 1 });
      left -= 1;
    }
    const until = spans[spans.length - 1]?.date ?? l.start_date;
    for (const s of spans) {
      const list = byDate.get(s.date);
      if (list) list.push({ id: l.employee_id, name: l.employees.name, dept: l.employees.dept, half: s.half, until, isMe: l.employee_id === meId });
    }
  }
  return dates.map((date) => ({ date, people: (byDate.get(date) ?? []).sort((a, b) => a.name.localeCompare(b.name, "th")) }));
}

export async function whoIsOut(today: string, meId: string, sb: SupabaseClient = db()): Promise<OutDay[]> {
  const s = await getSettings(sb);
  const { data } = await sb.from("leave_requests").select("employee_id,start_date,days,employees!inner(name,dept,active)")
    .eq("employees.is_test", false).eq("status", "approved").gte("start_date", addDays(today, -60)).lte("start_date", addDays(today, 21));
  return buildOutDays((data ?? []) as unknown as LeaveRow[], today, s.workDays, s.holidays, meId);
}
