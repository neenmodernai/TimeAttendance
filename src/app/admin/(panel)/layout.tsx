// src/app/admin/(panel)/layout.tsx
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { currentAccess } from "@/lib/access";
import { openCount } from "@/lib/requests";
import { AdminNav } from "@/components/AdminNav";
import { adminLogout } from "../actions";

export const dynamic = "force-dynamic";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const me = await currentAccess();
  if (!me) redirect("/admin/login");
  const [{ count }, { count: changes }, requests] = await Promise.all([
    db().from("leave_requests").select("id,employees!inner(is_test)", { count: "exact", head: true }).eq("employees.is_test", false).eq("employees.active", true).eq("status", "pending"),
    db().from("change_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    me.can("requests") ? openCount(me.teams, me.owner) : 0,
  ]);
  return (
    <div className="mx-auto max-w-5xl px-4 pb-10">
      <AdminNav pending={count ?? 0} changes={changes ?? 0} requests={requests} role={me.role} perms={me.perms} logout={adminLogout} />
      {children}
    </div>
  );
}
