// src/app/admin/(panel)/requests/page.tsx
import Link from "next/link";
import { TeamInbox } from "@/components/TeamInbox";

export default function Requests() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-lg font-bold">คำขอพนักงาน</h1><Link href="/admin/request-types" className="text-sm font-semibold text-indigo-700 underline">แก้ไขหัวข้อคำขอ</Link></div>
      <TeamInbox scope="admin" />
    </div>
  );
}
