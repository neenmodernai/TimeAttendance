// src/lib/me.ts
import { db } from "./db";
import { getEmployeeId, getRole } from "./session";
import { Actor, teamsOf } from "./requests";
import { TEAM_KEYS } from "./requestDefs";

/** The signed-in employee, checked against the database (a switched-off account stops working at once). */
export async function currentEmployee() {
  const id = getEmployeeId();
  if (!id) return null;
  const { data } = await db().from("employees").select("id,name,email,is_test").eq("id", id).eq("active", true).maybeSingle();
  return data as { id: string; name: string; email: string | null; is_test: boolean } | null;
}

/** Who is acting on a team inbox: the /admin area (owner = every team, HR = HR team) or a team member's own login. */
export async function currentActor(scope: "admin" | "staff"): Promise<(Actor & { withTest: boolean }) | null> {
  if (scope === "admin") {
    const role = getRole();
    if (!role) return null;
    return role === "owner" ? { name: "เจ้าของ", employeeId: null, teams: TEAM_KEYS, withTest: true } : { name: "HR", employeeId: null, teams: ["HR"], withTest: false };
  }
  const e = await currentEmployee();
  return e ? { name: e.name, employeeId: e.id, teams: e.is_test ? [] : await teamsOf(e.id), withTest: false } : null;
}
