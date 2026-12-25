// src/components/AdminNav.tsx
"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Perm, PERMS, Role, ROLE_LABEL } from "@/lib/roles";
import { APP_VERSION } from "@/lib/version";

export function AdminNav({ pending, changes, requests, role, perms, logout }: { pending: number; changes: number; requests: number; role: Role; perms: Perm[]; logout: () => Promise<void> }) {
  const path = usePathname();
  const count: Record<string, number> = { "/admin/leaves": pending, "/admin/requests": requests };
  const tabs: [string, string][] = PERMS.filter((p) => perms.includes(p.key)).map((p) => [p.tab[0], count[p.tab[0]] ? `${p.tab[1]} (${count[p.tab[0]]})` : p.tab[1]]);
  const at = (h: string) => tabs.findIndex((t) => t[0] === h) + 1;
  if (perms.includes("overview")) tabs.splice(at("/admin"), 0, ["/admin/report", "รายบุคคล"]);
  if (perms.includes("policy")) tabs.splice(at("/admin/leave-types"), 0, ["/admin/approvals", changes ? `รออนุมัติ (${changes})` : "คำขอเปลี่ยนแปลง"]);
  tabs.push(["/admin/access", role === "owner" ? "รหัสผ่านและสิทธิ์" : "รหัสผ่าน"]);
  const active = (h: string) => (h === "/admin" ? path === "/admin" : path === h || path.startsWith(h + "/"));
  return (
    <header className="sticky top-0 z-30 -mx-4 mb-4 border-b bg-white/95 px-4 backdrop-blur">
      <div className="flex items-center gap-3 py-2">
        <Link href="/" className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100">← หน้าลงเวลา</Link>
        <span className="font-bold text-indigo-600">จัดการ</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${role === "owner" ? "bg-purple-100 text-purple-700" : "bg-slate-100 text-slate-600"}`}>{ROLE_LABEL[role]}</span>
        <span className="text-[10px] text-slate-300">v{APP_VERSION}</span>
        <form action={logout} className="ml-auto"><button className="text-xs text-slate-400 hover:text-slate-600">ออกจากระบบ</button></form>
      </div>
      <nav className="-mb-px flex gap-1 overflow-x-auto">
        {tabs.map(([h, t]) => (
          <Link key={h} href={h}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${active(h) ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-700"} ${h === "/admin/approvals" && changes && role === "owner" ? "text-purple-700" : ""}`}>
            {t}
          </Link>
        ))}
      </nav>
    </header>
  );
}
