// src/lib/quota.ts
import type { SupabaseClient } from "@supabase/supabase-js";
import { db } from "./db";

/** Seniority step: from `years` completed years of service, the yearly limit is `days`. */
export type Tier = { years: number; days: number };
export type LeaveTypeRow = {
  code: string; name_th: string; annual_days: number | null; allow_over: boolean; active: boolean; sort: number;
  tiers: Tier[] | null;      // optional; when set, the limit depends on years of service
};
export type QuotaRow = {
  code: string; name_th: string; allow_over: boolean;
  limit: number | null;      // null = no limit
  custom: boolean;           // limit comes from a per-employee override
  source: "custom" | "tier" | "default";
  serviceYears: number | null; // completed years of service on 1 Jan of the year (null = no hire date)
  used: number;              // approved days this year
  pending: number;           // waiting for approval
  remaining: number | null;  // limit - used - pending (never below 0)
};

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function getLeaveTypes(sb: SupabaseClient = db(), includeInactive = false): Promise<LeaveTypeRow[]> {
  let q = sb.from("leave_types").select("code,name_th,annual_days,allow_over,active,sort,tiers").order("sort").order("code");
  if (!includeInactive) q = q.eq("active", true);
  const { data } = await q;
  return (data ?? []).map((t) => ({ ...t, annual_days: n(t.annual_days), tiers: cleanTiers(t.tiers) })) as LeaveTypeRow[];
}

export const typeName = (types: LeaveTypeRow[], code: string) => types.find((t) => t.code === code)?.name_th ?? code;

/** Sorted, de-duplicated tiers; anything invalid is dropped. */
export function cleanTiers(v: unknown): Tier[] | null {
  if (!Array.isArray(v)) return null;
  const m = new Map<number, number>();
  for (const x of v) {
    const years = Number((x as Tier)?.years), days = Number((x as Tier)?.days);
    if (Number.isInteger(years) && years >= 0 && years <= 60 && Number.isFinite(days) && days >= 0 && days <= 365 && (days * 2) % 1 === 0) m.set(years, days);
  }
  const out = [...m.entries()].sort((a, b) => a[0] - b[0]).map(([years, days]) => ({ years, days }));
  return out.length ? out : null;
}

/**
 * Completed years of service on 1 January of `year` (so the entitlement is fixed for the whole year).
 * Hired 2024-06-01 -> 2025: 0 years, 2026: 1 year.
 */
export function serviceYears(startedOn: string | null | undefined, year: number): number | null {
  if (!startedOn) return null;
  const [y, m, d] = startedOn.split("-").map(Number);
  const asOf = { y: year, m: 1, d: 1 };
  let years = asOf.y - y;
  if (asOf.m < m || (asOf.m === m && asOf.d < d)) years--;
  return Math.max(0, years);
}

/** Highest tier the employee has reached; falls back to the type's plain limit. */
export function tierLimit(t: Pick<LeaveTypeRow, "annual_days" | "tiers">, svc: number | null): { limit: number | null; tier: boolean } {
  if (!t.tiers?.length || svc === null) return { limit: t.annual_days, tier: false };
  const hit = [...t.tiers].reverse().find((x) => svc >= x.years);
  return hit ? { limit: hit.days, tier: true } : { limit: t.annual_days, tier: false };
}

/** "0 ปี: 6 · 1 ปี: 7 · 5 ปี+: 10" */
export const tiersText = (tiers: Tier[] | null) =>
  !tiers?.length ? "" : tiers.map((x, i) => `${x.years} ปี${i === tiers.length - 1 ? "+" : ""}: ${fmtDays(x.days)}`).join(" · ");

/** Pure: combine types, overrides and this year's requests into a balance per type. */
export function buildQuota(
  types: LeaveTypeRow[],
  overrides: { leave_type: string; annual_days: number }[],
  requests: { leave_type: string; days: number; status: string }[],
  startedOn: string | null = null,
  year: number = new Date().getFullYear(),
): QuotaRow[] {
  const svc = serviceYears(startedOn, year);
  return types.filter((t) => t.active).map((t) => {
    const ov = overrides.find((o) => o.leave_type === t.code);
    const byTier = tierLimit(t, svc);
    const limit = ov ? Number(ov.annual_days) : byTier.limit;
    const source = ov ? "custom" as const : byTier.tier ? "tier" as const : "default" as const;
    const mine = requests.filter((r) => r.leave_type === t.code);
    const sum = (s: string) => mine.filter((r) => r.status === s).reduce((a, r) => a + Number(r.days), 0);
    const used = sum("approved"), pending = sum("pending");
    return {
      code: t.code, name_th: t.name_th, allow_over: t.allow_over, limit, custom: !!ov, source, serviceYears: svc, used, pending,
      remaining: limit === null ? null : Math.max(0, limit - used - pending),
    };
  });
}

/** Balance for one employee in a calendar year (leave counted by its start date). */
export async function quotaFor(employeeId: string, year: number, sb: SupabaseClient = db(), types?: LeaveTypeRow[]): Promise<QuotaRow[]> {
  const [t, ov, rq, emp] = await Promise.all([
    types ? Promise.resolve(types) : getLeaveTypes(sb),
    sb.from("employee_leave_quotas").select("leave_type,annual_days").eq("employee_id", employeeId).then((r) => r.data ?? []),
    sb.from("leave_requests").select("leave_type,days,status").eq("employee_id", employeeId)
      .gte("start_date", `${year}-01-01`).lte("start_date", `${year}-12-31`).in("status", ["approved", "pending"]).then((r) => r.data ?? []),
    sb.from("employees").select("started_on").eq("id", employeeId).maybeSingle().then((r) => r.data),
  ]);
  return buildQuota(t, ov as { leave_type: string; annual_days: number }[], rq as { leave_type: string; days: number; status: string }[],
    (emp as { started_on: string | null } | null)?.started_on ?? null, year);
}

/** Balances for every employee at once (HR overview). */
export async function quotaAll(year: number, sb: SupabaseClient = db()) {
  const [types, ov, rq, emps] = await Promise.all([
    getLeaveTypes(sb),
    sb.from("employee_leave_quotas").select("employee_id,leave_type,annual_days").then((r) => r.data ?? []),
    sb.from("leave_requests").select("employee_id,leave_type,days,status")
      .gte("start_date", `${year}-01-01`).lte("start_date", `${year}-12-31`).in("status", ["approved", "pending"]).then((r) => r.data ?? []),
    sb.from("employees").select("id,started_on").then((r) => (r.data ?? []) as { id: string; started_on: string | null }[]),
  ]);
  const started = new Map(emps.map((e) => [e.id, e.started_on]));
  return {
    types,
    forEmployee: (id: string) => buildQuota(
      types,
      (ov as { employee_id: string; leave_type: string; annual_days: number }[]).filter((o) => o.employee_id === id),
      (rq as { employee_id: string; leave_type: string; days: number; status: string }[]).filter((r) => r.employee_id === id),
      started.get(id) ?? null, year,
    ),
  };
}

export const fmtDays = (d: number | null) => (d === null ? "ไม่จำกัด" : Number.isInteger(d) ? String(d) : d.toFixed(1));
