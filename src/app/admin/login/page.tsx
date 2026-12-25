// src/app/admin/login/page.tsx
import Link from "next/link";
import { adminLogin } from "../actions";

export default function AdminLogin({ searchParams }: { searchParams: { e?: string; ok?: string } }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-5">
      <form action={adminLogin} className="space-y-4 rounded-3xl bg-white p-6 shadow-xl">
        <h1 className="text-center text-xl font-bold text-slate-800">เข้าสู่หน้าจัดการ</h1>
        {searchParams.ok && <p role="status" className="rounded-lg bg-green-50 p-3 text-center text-sm text-green-700">ตั้งรหัสผ่านใหม่แล้ว เข้าสู่ระบบได้เลย</p>}
        <input name="password" type="password" autoFocus autoComplete="current-password" placeholder="รหัสผ่านเจ้าของ HR บัญชี หรือผู้บริหาร" aria-label="รหัสผ่าน"
          className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        {searchParams.e && <p role="alert" className="rounded-lg bg-red-50 p-2 text-center text-sm text-red-600">รหัสผ่านไม่ถูกต้อง</p>}
        <button className="w-full rounded-xl bg-slate-800 py-3 font-bold text-white">เข้าสู่ระบบ</button>
        <Link href="/admin/reset" className="block text-center text-sm text-indigo-700 underline">ลืมรหัสผ่าน?</Link>
      </form>
      <a href="/" className="mt-4 text-center text-sm text-slate-500">← กลับหน้าลงเวลา</a>
    </main>
  );
}
