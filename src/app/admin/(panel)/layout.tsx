// src/app/admin/(panel)/layout.tsx
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getRole } from "@/lib/session";
import { openCount } from "@/lib/requests";
import { TEAM_KEYS } from "@/lib/requestDefs";
import { AdminNav } from "@/components/AdminNav";
import { adminLogout } from "../actions";

export const dynamic = "force-dynamic";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const role = getRole();
  if (!role) redirect("/admin/login");
  const [{ count }, { count: changes }, requests] = await Promise.all([
    db().from("leave_requests").select("id,employees!inner(is_test)", { count: "exact", head: true }).eq("employees.is_test", false).eq("employees.active", true).eq("status", "pending"),
    db().from("change_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    openCount(role === "owner" ? TEAM_KEYS : ["HR"], role === "owner"),
  ]);
  return (
    <div className="mx-auto max-w-5xl px-4 pb-10">
      <AdminNav pending={count ?? 0} changes={changes ?? 0} requests={requests} role={role} logout={adminLogout} />
      {children}
    </div>
  );
}
