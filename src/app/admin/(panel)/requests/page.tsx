// src/app/admin/(panel)/requests/page.tsx
import { allow } from "@/lib/access";
import Link from "next/link";
import { TeamInbox } from "@/components/TeamInbox";

export default async function Requests() {
  const me = await allow("requests");
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-lg font-bold">คำขอพนักงาน</h1>{me.can("request_types") && <Link href="/admin/request-types" className="text-sm font-semibold text-indigo-700 underline">เพิ่ม / แก้หัวข้อคำขอ</Link>}</div>
      <TeamInbox scope="admin" />
    </div>
  );
}
