// src/app/admin/reset/[token]/page.tsx
import Link from "next/link";
import { PasswordFields } from "@/components/PasswordFields";
import { readReset } from "@/lib/access";
import { ROLE_LABEL } from "@/lib/roles";
import { finishReset } from "../../accessActions";

export const metadata = { title: "ตั้งรหัสผ่านใหม่", referrer: "no-referrer" as const, robots: { index: false } };

/** Opening the link changes nothing (mail scanners open links too); only the button does. */
export default async function ResetForm({ params, searchParams }: { params: { token: string }; searchParams: { e?: string } }) {
  const token = decodeURIComponent(params.token), t = await readReset(token);
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-5">
      <div className="space-y-4 rounded-3xl bg-white p-6 shadow-xl">
        {!t ? <p className="text-center text-sm">ลิงก์นี้ถูกใช้ไปแล้วหรือหมดอายุ<br /><Link href="/admin/reset" className="font-semibold text-indigo-700 underline">ขอลิงก์ใหม่</Link></p> : (
          <form action={finishReset} className="space-y-3">
            <h1 className="text-center text-xl font-bold">ตั้งรหัสผ่าน {ROLE_LABEL[t.role]} ใหม่</h1>
            {searchParams.e && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{searchParams.e}</p>}
            <input type="hidden" name="token" value={token} /><PasswordFields id="reset" />
            <button className="w-full rounded-xl bg-indigo-600 py-3 font-bold text-white">บันทึกรหัสผ่านใหม่</button>
          </form>
        )}
      </div>
    </main>
  );
}
