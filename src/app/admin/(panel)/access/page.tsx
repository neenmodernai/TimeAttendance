// src/app/admin/(panel)/access/page.tsx
import { PasswordFields } from "@/components/PasswordFields";
import { accessRows, allow } from "@/lib/access";
import { PERMS, permsOf, ROLE_LABEL } from "@/lib/roles";
import { thDateTime } from "@/lib/time";
import { changeOwnPassword, savePerms, setTeamPassword } from "../../accessActions";

const card = "space-y-3 rounded-2xl bg-white p-4 shadow-sm";
const main = "rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white";
const TEAMS = ["hr", "acc", "mgmt"] as const;

export default async function AccessPage({ searchParams }: { searchParams: { e?: string; ok?: string } }) {
  const me = await allow("any");
  const rows = await accessRows();
  const row = (r: string) => rows.find((x) => x.role === r);
  const state = (r: string) => {
    const x = row(r);
    return x?.password_hash ? `เปลี่ยนล่าสุด ${x.changed_at ? thDateTime(x.changed_at) : "-"}` : r === "owner" || r === "hr" ? "ใช้รหัสที่ตั้งไว้ใน Vercel" : "ยังไม่มีรหัส เข้าหน้านี้ไม่ได้";
  };
  const k = Date.now(); // new keys on each load, so typed passwords never stay on screen
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {searchParams.e && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{searchParams.e}</p>}
      {searchParams.ok && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{searchParams.ok}</p>}

      <form key={`own-${k}`} action={changeOwnPassword} className={card}>
        <h2 className="font-bold">เปลี่ยนรหัสผ่านของฉัน ({ROLE_LABEL[me.role]})</h2>
        <p className="text-sm text-slate-600">{state(me.role)}</p>
        <label className="block text-sm">รหัสผ่านปัจจุบัน<input name="current" type="password" required autoComplete="current-password" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base" /></label>
        <PasswordFields id="own" />
        <button className={main}>เปลี่ยนรหัสผ่าน</button>
      </form>

      {me.owner && (
        <>
          <section className={card}>
            <h2 className="font-bold">รหัสผ่านของแต่ละฝ่าย</h2>
            <p className="text-sm text-slate-600">ใช้เข้าหน้าจัดการนี้เท่านั้น ส่วน PIN ลงเวลาของพนักงานเปลี่ยนที่แท็บพนักงาน เมื่อตั้งรหัสใหม่ คนที่ใช้รหัสเดิมจะหลุดจากระบบทันที</p>
            {TEAMS.map((r) => (
              <details key={r} className="rounded-xl bg-slate-50 p-3">
                <summary className="cursor-pointer text-sm"><b>{ROLE_LABEL[r]}</b> <span className="text-slate-600">· {state(r)}</span></summary>
                <form key={`${r}-${k}`} action={setTeamPassword} className="mt-3 space-y-3">
                  <input type="hidden" name="role" value={r} /><PasswordFields id={r} /><button className={main}>ตั้งรหัสผ่าน {ROLE_LABEL[r]}</button>
                </form>
              </details>
            ))}
          </section>

          <form key={`perms-${k}`} action={savePerms} className={card}>
            <h2 className="font-bold">แต่ละฝ่ายทำอะไรได้บ้าง</h2>
            <p className="text-sm text-slate-600">เจ้าของทำได้ทุกอย่างเสมอ และเป็นคนเดียวที่แก้หน้านี้ อนุมัติคำขอเปลี่ยนแปลง เลือกผู้รับผิดชอบ และตั้งค่า Kaneo ได้</p>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">เมนู</th>{TEAMS.map((r) => <th key={r} className="px-1 text-center">{ROLE_LABEL[r]}</th>)}</tr></thead>
              <tbody className="divide-y">
                {PERMS.map((p) => (
                  <tr key={p.key}><td className="py-2.5 pr-2"><b className="font-semibold">{p.label}</b><span className="block text-xs text-slate-500">{p.note}</span></td>
                    {TEAMS.map((r) => <td key={r} className="px-1 text-center"><input type="checkbox" name="p" value={`${r}:${p.key}`} defaultChecked={permsOf(r, row(r)?.perms).includes(p.key)} aria-label={`${ROLE_LABEL[r]}: ${p.label}`} className="h-5 w-5" /></td>)}</tr>
                ))}
              </tbody>
            </table>
            <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">คนที่ได้สิทธิ์ “พนักงาน” รีเซ็ต PIN ของทุกคนได้ จึงควรให้เฉพาะฝ่ายที่ไว้ใจ</p>
            <button className={main}>บันทึกสิทธิ์</button>
          </form>
        </>
      )}
    </div>
  );
}
