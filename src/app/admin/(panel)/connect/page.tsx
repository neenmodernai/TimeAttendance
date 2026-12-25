// src/app/admin/(panel)/connect/page.tsx
import { allow } from "@/lib/access";
import { db } from "@/lib/db";
import { sheetUrl } from "@/lib/equipment";
import { kaneoConfigured, listProjects } from "@/lib/kaneo";
import { lineStatus } from "@/lib/line";
import { appUrl } from "@/lib/mail";
import { getKaneoMap } from "@/lib/requests";
import { TEAM_KEYS, TEAMS } from "@/lib/requestDefs";
import { thDateTime } from "@/lib/time";
import { pasteEquipment, saveKaneoMap, saveTeams, syncEquipment } from "../../requestActions";

const card = "space-y-3 rounded-2xl bg-white p-4 text-sm shadow-sm";
const main = "rounded-lg bg-indigo-600 px-5 py-2.5 font-semibold text-white";

export default async function Connect({ searchParams }: { searchParams: { e?: string; ok?: string } }) {
  const me = await allow("equipment");
  const owner = me.owner, sb = db();
  const [eq, emps, members, line, map, sheet, projects] = await Promise.all([
    sb.from("equipment").select("code,updated_at", { count: "exact" }).order("updated_at", { ascending: false }).limit(1),
    sb.from("employees").select("id,name,dept,line_linked_at").eq("active", true).eq("is_test", false).then((r) => (r.data ?? []).sort((a, b) => a.name.localeCompare(b.name, "th"))),
    sb.from("team_members").select("team,employee_id").then((r) => new Set((r.data ?? []).map((m) => `${m.team}:${m.employee_id}`))),
    lineStatus(), getKaneoMap(), sheetUrl(),
    owner && kaneoConfigured() ? listProjects().then((list) => ({ list, error: "" })).catch((e: Error) => ({ list: [], error: e.message })) : { list: [], error: "" },
  ]);
  const linked = emps.filter((e) => e.line_linked_at).length;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {searchParams.e && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{searchParams.e}</p>}
      {searchParams.ok && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{searchParams.ok}</p>}

      <section className={card}>
        <h2 className="font-bold">รายการเครื่องและอุปกรณ์</h2>
        <p className="text-slate-600">มี {eq.count ?? 0} รายการ{eq.data?.[0] && ` · อัปเดตล่าสุด ${thDateTime(eq.data[0].updated_at)}`}{sheet && <> · <a href={sheet} target="_blank" rel="noreferrer" className="text-indigo-700 underline">เปิดชีต OFMP PC Spec List</a></>}</p>
        <form action={syncEquipment}><button className={main}>ดึงข้อมูลจากชีต</button></form>
        <details className="rounded-lg bg-slate-50 p-3">
          <summary className="cursor-pointer font-semibold">ชีตไม่ได้แชร์แบบลิงก์? วางข้อมูลแทน</summary>
          <form action={pasteEquipment} className="mt-2 space-y-2">
            <p className="text-slate-600">เปิดชีตแท็บ PC กด Ctrl+A แล้ว Ctrl+C จากนั้นวางในช่องนี้</p>
            <textarea name="text" rows={5} required aria-label="ข้อมูลจากชีต" className="w-full rounded-lg border border-slate-300 p-2 font-mono text-xs" />
            <button className="rounded-lg bg-slate-800 px-4 py-2 font-semibold text-white">อัปเดตจากข้อมูลที่วาง</button>
          </form>
        </details>
      </section>

      <section className={card}>
        <h2 className="font-bold">LINE</h2>
        {line.ok ? (
          <p className="text-slate-700">เชื่อมกับ <b>{line.name}</b> ({line.basicId}) แล้ว · เดือนนี้ใช้ข้อความ {line.used ?? "-"}{line.limit !== null && ` / ${line.limit}`} · พนักงานเชื่อมแล้ว {linked}/{emps.length} คน</p>
        ) : <p className="text-amber-800">{line.error}</p>}
        {line.ok && linked < emps.length && <p className="text-slate-600">ยังไม่เชื่อม: {emps.filter((e) => !e.line_linked_at).map((e) => e.name.split(" ")[0]).join(", ")}</p>}
        <p className="break-all text-slate-600">Webhook URL: <code className="select-all rounded bg-slate-100 px-1">{appUrl()}/api/line/webhook</code></p>
        <a href="/guide" className="inline-block text-indigo-700 underline">คู่มือสำหรับส่งให้พนักงาน</a>
      </section>

      {owner && (
        <>
          <form action={saveTeams} className={card}>
            <h2 className="font-bold">ผู้รับผิดชอบแต่ละฝ่าย</h2>
            <p className="text-slate-600">คนที่ติ๊กจะเห็นแท็บ “งานทีม” ในแอป รวมถึงเรื่องส่วนตัว 🔒 ที่ส่งถึงฝ่ายนั้น เจ้าของเห็นทุกฝ่ายเสมอ</p>
            <table className="w-full"><thead><tr className="text-left text-xs text-slate-500"><th className="py-1">ชื่อ</th>{TEAM_KEYS.map((t) => <th key={t} className="text-center">{TEAMS[t]}</th>)}</tr></thead>
              <tbody className="divide-y">{emps.map((e) => (
                <tr key={e.id}><td className="py-2">{e.name} <span className="text-xs text-slate-400">{e.dept}</span></td>
                  {TEAM_KEYS.map((t) => <td key={t} className="text-center"><input type="checkbox" name="m" value={`${t}:${e.id}`} defaultChecked={members.has(`${t}:${e.id}`)} aria-label={`${e.name} ${TEAMS[t]}`} className="h-5 w-5" /></td>)}</tr>
              ))}</tbody></table>
            <button className={main}>บันทึกผู้รับผิดชอบ</button>
          </form>

          <form action={saveKaneoMap} className={card}>
            <h2 className="font-bold">Kaneo: สร้างงานในโปรเจกต์ไหน</h2>
            {!kaneoConfigured() ? <p className="text-amber-800">ยังไม่ได้ตั้งค่า KANEO_URL และ KANEO_API_KEY ใน Vercel</p>
            : projects.error ? <p className="text-red-600">{projects.error}</p>
            : (
              <>
                {projects.list.length === 0 && <p className="text-amber-800">ผู้ใช้ของ API key ยังไม่ได้อยู่ในโปรเจกต์ใด เพิ่มผู้ใช้นี้เข้า workspace ใน Kaneo ก่อน</p>}
                {TEAM_KEYS.map((t) => (
                  <label key={t} className="flex items-center gap-3"><span className="w-24 shrink-0">{TEAMS[t]}</span>
                    <select name={t} defaultValue={map[t]?.projectId ?? ""} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2">
                      <option value="">ไม่สร้างงาน</option>
                      {projects.list.map((p) => <option key={p.projectId} value={p.projectId}>{p.workspaceName} / {p.projectName}</option>)}
                    </select></label>
                ))}
                <button className={main}>บันทึกโปรเจกต์</button>
              </>
            )}
          </form>
        </>
      )}
    </div>
  );
}
