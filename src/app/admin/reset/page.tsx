// src/app/admin/reset/page.tsx
import Link from "next/link";
import { requestReset } from "../accessActions";

export default function ResetRequest({ searchParams }: { searchParams: { e?: string; ok?: string } }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-5">
      <div className="space-y-4 rounded-3xl bg-white p-6 shadow-xl">
        <h1 className="text-center text-xl font-bold">ลืมรหัสผ่าน</h1>
        {searchParams.e && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{searchParams.e}</p>}
        {searchParams.ok && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{searchParams.ok}</p>}
        <p className="text-sm text-slate-600">ระบบจะส่งลิงก์ตั้งรหัสใหม่ไปที่อีเมลที่ลงทะเบียนไว้</p>
        <form action={requestReset} className="space-y-2">
          <button name="role" value="hr" className="w-full rounded-xl bg-slate-800 py-3 font-bold text-white">ส่งลิงก์ให้ HR</button>
          <button name="role" value="owner" className="w-full rounded-xl border border-slate-300 py-3 font-bold text-slate-700">ส่งลิงก์ให้เจ้าของ</button>
        </form>
        <p className="text-sm text-slate-600">ฝ่ายบัญชีและผู้บริหาร: ให้เจ้าของตั้งรหัสใหม่ให้<br />พนักงานลืม PIN ลงเวลา: ให้ HR รีเซ็ตที่แท็บพนักงาน</p>
      </div>
      <Link href="/admin/login" className="mt-4 text-center text-sm text-slate-500">← กลับหน้าเข้าสู่ระบบ</Link>
    </main>
  );
}
