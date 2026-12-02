// src/lib/db.ts
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { readNotify } from "./notify";

let client: SupabaseClient | null = null;
/** Server-only Supabase client (service role). RLS blocks every other key. */
export function db(): SupabaseClient {
  if (!client) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set");
    client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      // Next.js keeps a server-side "data cache" of fetch() results that survives deploys. Database reads
      // must never come from it, or new staff/punches/settings can stay invisible (seen with a new employee
      // missing from the check-in list). no-store makes every query go to Supabase.
      global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
    });
  }
  return client;
}

export async function getSettings(sb: SupabaseClient = db()) {
  const { data } = await sb.from("settings").select("key,value");
  const m = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  return {
    lateFrom: (m.late_from as string) ?? "09:15",
    workDays: (m.work_days as number[]) ?? [1, 2, 3, 4, 5],
    holidays: (m.holidays as string[]) ?? [],
    hrEmail: ((m.hr_email as string) || process.env.HR_EMAIL || "").trim(),
    notify: readNotify(m.notifications, m.remind_enabled),
    /** "hr" (default for now): emails meant for staff go to HR instead. "staff": to each employee's own email. */
    staffMailTo: (m.staff_mail_to === "staff" ? "staff" : "hr") as "staff" | "hr",
  };
}
