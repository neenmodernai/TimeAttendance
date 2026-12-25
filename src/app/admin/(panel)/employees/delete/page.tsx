// src/app/admin/(panel)/employees/delete/page.tsx
import { allow } from "@/lib/access";
import Link from "next/link";
import { db } from "@/lib/db";
import { thDate } from "@/lib/time";
import { deleteEmployee } from "../../../actions";

export default async function DeleteEmployee({ searchParams }: { searchParams: { id?: string; e?: string } }) {
  const me = await allow("employees");
  const id = searchParams.id ?? "";
  const sb = db();
  const { data: emp } = await sb.from("employees").select("id,name,dept,active,started_on,ended_on").eq("id", id).maybeSingle();
  if (!emp) return <p className="rounded-2xl bg-white p-4 shadow-sm">ไม่พบพนักงาน · <Link className="underline" href="/admin/employees">กลับ</Link></p>;
  const owner = me.owner;
  const [{ count: punches }, { count: leaves }, { data: first }, { data: last }, { count: pending }] = await Promise.all([
    sb.from("punches").select("id", { count: "exact", head: true }).eq("employee_id", id),
    sb.from("leave_requests").select("id", { count: "exact", head: true }).eq("employee_id", id),
    sb.from("punches").select("work_date").eq("employee_id", id).order("work_date").limit(1),
    sb.from("punches").select("work_date").eq("employee_id", id).order("work_date", { ascending: false }).limit(1),
    sb.from("change_requests").select("id", { count: "exact", head: true }).eq("status", "pending").eq("kind", "delete_employee").eq("payload->>employee_id", id),
  ]);
  const span = first?.[0] && last?.[0] ? `${thDate(first[0].work_date)} – ${thDate(last[0].work_date)}` : "ไม่มี";

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Link href="/admin/employees" className="text-sm text-slate-500">← กลับหน้าพนักงาน</Link>
      <section className="space-y-4 rounded-2xl border-2 border-red-200 bg-white p-5 shadow-sm">
        <h1 className="text-lg font-bold text-red-700">ลบพนักงานถาวร</h1>
        {searchParams.e && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{searchParams.e}</p>}
        <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
          <dt className="text-slate-500">ชื่อ</dt><dd className="font-semibold">{emp.name}</dd>
          <dt className="text-slate-500">แผนก</dt><dd>{emp.dept ?? "-"}</dd>
          <dt className="text-slate-500">ช่วงที่ลงเวลา</dt><dd>{span}</dd>
          <dt className="text-slate-500">ข้อมูลที่จะหายไป</dt><dd>ลงเวลา {punches ?? 0} รายการ · ใบลา {leaves ?? 0} รายการ · คำขอทั้งหมดพร้อมไฟล์แนบ · สิทธิ์ลาเฉพาะคน · PIN</dd>
        </dl>

        {emp.active ? (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">พนักงานคนนี้ยังเปิดใช้งานอยู่ ต้องกด “ปิดการใช้งาน” ในหน้าพนักงานก่อน จึงจะลบได้</p>
        ) : pending ? (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">มีคำขอลบคนนี้รอเจ้าของอนุมัติอยู่แล้ว · <Link className="underline" href="/admin/approvals">ดูคำขอ</Link></p>
        ) : (
          <>
            <div className="rounded-lg bg-slate-50 p-3 text-sm">
              <p className="font-semibold">ก่อนลบ แนะนำให้ดาวน์โหลดเก็บไว้</p>
              <p className="text-slate-500">กฎหมายแรงงานกำหนดให้นายจ้างเก็บเอกสารเกี่ยวกับค่าจ้างและเวลาทำงานไว้ระยะหนึ่งหลังเลิกจ้าง (โดยทั่วไปไม่น้อยกว่า 2 ปี) ลบแล้วกู้คืนในระบบไม่ได้</p>
              <a href={`/admin/employees/export?id=${emp.id}`} className="mt-2 inline-block rounded-lg border bg-white px-3 py-1.5 font-medium">ดาวน์โหลดประวัติทั้งหมด (CSV)</a>
            </div>
            <form action={deleteEmployee} className="space-y-3">
              <input type="hidden" name="id" value={emp.id} />
              <label className="block text-sm">พิมพ์ชื่อ-นามสกุล <b>{emp.name}</b> เพื่อยืนยัน
                <input name="confirm_name" autoComplete="off" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <button className="w-full rounded-xl bg-red-600 py-3 font-bold text-white">
                {owner ? "ลบถาวร (กู้คืนไม่ได้)" : "ส่งคำขอลบให้เจ้าของอนุมัติ"}
              </button>
              {!owner && <p className="text-center text-xs text-slate-400">ข้อมูลจะถูกลบเมื่อเจ้าของกดอนุมัติเท่านั้น</p>}
            </form>
          </>
        )}
      </section>
    </div>
  );
}
