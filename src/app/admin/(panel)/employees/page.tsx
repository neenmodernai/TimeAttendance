// src/app/admin/(panel)/employees/page.tsx
import { allow } from "@/lib/access";
import Link from "next/link";
import { db } from "@/lib/db";
import { DEPTS } from "@/lib/types";
import { addEmployee, resetPin, setEmail, setStartDate, toggleActive } from "../../actions";
import { bkkDate } from "@/lib/time";

const box = "rounded-lg border border-slate-300 px-3 py-2 text-sm";

/** "3 ปี 2 เดือน" from hire date to today */
function tenure(start: string) {
  const [y, m] = start.split("-").map(Number), [ty, tm, td] = bkkDate().split("-").map(Number);
  let months = (ty - y) * 12 + (tm - m) - (td < Number(start.slice(8, 10)) ? 1 : 0);
  months = Math.max(0, months);
  return `${Math.floor(months / 12)} ปี ${months % 12} เดือน`;
}

export default async function Employees({ searchParams }: { searchParams: { e?: string; ok?: string; former?: string } }) {
  const me = await allow("employees");
  const today = bkkDate();
  const renderedAt = Date.now(); // new key on every load, so a saved PIN never stays visible in its box
  const { data } = await db().from("employees").select("id,name,dept,active,email,started_on,ended_on,line_linked_at").eq("is_test", false).order("name");
  const former = searchParams.former === "1";
  const formerCount = (data ?? []).filter((e) => !e.active).length;
  const list = (data ?? []).filter((e) => e.active !== former).sort((a, b) => a.name.localeCompare(b.name, "th"));
  return (
    <div className="space-y-6">
      {searchParams.e && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{searchParams.e}</p>}
      {searchParams.ok && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{searchParams.ok}</p>}

      {former ? <h1 className="text-lg font-bold">พนักงานที่ลาออกแล้ว</h1> : <>
      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="mb-2 font-bold">เพิ่มพนักงาน</h2>
        <form action={addEmployee} className="flex flex-wrap gap-2">
          <input name="name" placeholder="ชื่อ-นามสกุล" className={`${box} flex-1`} required />
          <input name="pin" placeholder="PIN 3–6 หลัก" inputMode="numeric" className={`${box} w-36`} required />
          <select name="dept" className={box}><option value="">แผนก</option>{DEPTS.map((d) => <option key={d}>{d}</option>)}</select>
          <label className="flex items-center gap-1 text-xs text-slate-500">วันเริ่มงาน<input type="date" name="started_on" max={today} className={box} /></label>
          <button className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">เพิ่ม</button>
        </form>
      </section>

      <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
        “วันเริ่มงาน” ใช้คำนวณสิทธิ์ลาตามอายุงาน — ของเดิมในระบบเป็นวันที่ลงเวลาครั้งแรกในระบบเก่า (ต.ค. 68 เป็นต้นไป) ไม่ใช่วันเริ่มงานจริง กรุณาแก้ให้ตรงกับวันเริ่มงานจริงของแต่ละคน
      </p>
      </>}
      <section className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-3">ชื่อ</th><th>แผนก</th><th>วันเริ่มงาน (อายุงาน)</th><th>อีเมล (รับแจ้งเตือน)</th><th>{former ? "ประวัติ" : "รีเซ็ต PIN"}</th><th></th></tr></thead>
          <tbody className="divide-y">
            {list.map((e) => (
              <tr key={e.id} className={e.active ? "" : "text-slate-400"}>
                <td className="p-3 font-medium">{e.name}{e.line_linked_at && <span className="ml-1.5 rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-semibold text-green-700">LINE</span>}</td><td>{e.dept ?? "-"}</td>
                <td>
                  <form action={setStartDate} className="flex items-center gap-1">
                    <input type="hidden" name="id" value={e.id} />
                    <input type="date" name="started_on" defaultValue={e.started_on ?? ""} max={today} className={`${box} w-36 py-1`} />
                    <button className="rounded-lg border px-2 text-xs">บันทึก</button>
                  </form>
                  <span className="text-[11px] text-slate-400">{e.started_on ? `ทำงานมาแล้ว ${tenure(e.started_on)}` : "ยังไม่ระบุ"}{e.ended_on && ` · ออก ${e.ended_on}`}</span>
                </td>
                <td>
                  <form action={setEmail} className="flex gap-1">
                    <input type="hidden" name="id" value={e.id} />
                    <input name="email" type="email" defaultValue={e.email ?? ""} placeholder="ยังไม่มี" className={`${box} w-44 py-1`} />
                    <button className="rounded-lg border px-2 text-xs">บันทึก</button>
                  </form>
                </td>
                <td>
                  {former ? <Link href={`/admin/report?emp=${e.id}&ym=${(e.ended_on ?? today).slice(0, 7)}`} className="text-xs text-indigo-700 underline">ดูประวัติ</Link> : (
                  <form key={`pin-${renderedAt}`} action={resetPin} className="flex gap-1">
                    <input type="hidden" name="id" value={e.id} />
                    <input name="pin" placeholder="PIN ใหม่" inputMode="numeric" autoComplete="off" maxLength={6} pattern="[0-9]{3,6}" title="ตัวเลข 3–6 หลัก" required aria-label={`PIN ใหม่ของ ${e.name}`} className={`${box} w-24 py-1`} />
                    <button className="rounded-lg border px-2 text-xs">บันทึก</button>
                  </form>
                  )}
                </td>
                <td>
                  <form action={toggleActive}>
                    <input type="hidden" name="id" value={e.id} /><input type="hidden" name="activate" value={e.active ? "0" : "1"} />
                    <button className="text-xs underline">{e.active ? "ลาออก / ปิดการใช้งาน" : "เปิดใช้งานอีกครั้ง"}</button>
                  </form>
                  {!e.active && <Link href={`/admin/employees/delete?id=${e.id}`} className="mt-1 block text-xs text-red-600 underline">ลบถาวร…</Link>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {former ? <Link href="/admin/employees" className="inline-block text-sm text-indigo-700 underline">← พนักงานปัจจุบัน</Link>
        : formerCount > 0 && <Link href="/admin/employees?former=1" className="inline-block text-xs text-slate-500 underline">พนักงานที่ลาออกแล้ว ({formerCount})</Link>}
    </div>
  );
}
