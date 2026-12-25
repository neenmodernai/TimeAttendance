// src/app/admin/(panel)/request-types/page.tsx
import Link from "next/link";
import { getTypes } from "@/lib/requests";
import { FIELD_KEYS, FIELDS, RequestType, Team, TEAM_KEYS, TEAMS, URGENCY } from "@/lib/requestDefs";
import { allow } from "@/lib/access";
import { editTopics, saveRequestType } from "../../requestActions";

const box = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

export default async function RequestTypes({ searchParams }: { searchParams: { team?: string; edit?: string; cat?: string; e?: string; ok?: string } }) {
  const me = await allow("request_types");
  const teams: Team[] = TEAM_KEYS.filter((t) => me.teams.includes(t));
  const team = teams.find((t) => t === searchParams.team) ?? teams[0];
  const list = (await getTypes(undefined, true)).filter((t) => t.team === team);
  const cats = [...new Set(list.map((t) => t.category))];
  const cur: Partial<RequestType> | undefined = searchParams.edit === "new" ? { category: searchParams.cat, fields: { files: "opt" }, urgency: "normal", mode: "ack", active: true } : list.find((t) => t.code === searchParams.edit);
  const base = `/admin/request-types?team=${team}`;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-lg font-bold">หัวข้อคำขอ</h1><Link href="/admin/requests" className="text-sm text-indigo-700 underline">← คำขอพนักงาน</Link></div>
      <p className="text-sm text-slate-600">แตะหัวข้อเพื่อแก้ไข ลบ หรือย้ายลำดับ พนักงานเห็นการเปลี่ยนแปลงทันที</p>
      {searchParams.e && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{searchParams.e}</p>}
      {searchParams.ok && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{searchParams.ok}</p>}
      <div className="flex flex-wrap gap-2">
        {teams.length > 1 && teams.map((t) => <Link key={t} href={`/admin/request-types?team=${t}`} className={`rounded-full px-4 py-2 text-sm font-semibold ${t === team ? "bg-indigo-600 text-white" : "bg-white text-slate-600 shadow-sm"}`}>{TEAMS[t]}</Link>)}
        <Link href={`${base}&edit=new`} className="rounded-full bg-slate-800 px-4 py-2 text-sm font-semibold text-white">+ เพิ่มหัวข้อ</Link>
      </div>
      {cur && (
        <div className="space-y-3 rounded-2xl border-2 border-indigo-200 bg-white p-4 text-sm">
        <form key={cur.code ?? "new"} action={saveRequestType} className="space-y-3">
          <h2 className="text-base font-bold">{cur.code ? "แก้ไขหัวข้อ" : `เพิ่มหัวข้อของ${TEAMS[team]}`}</h2>
          <input type="hidden" name="code" value={cur.code ?? ""} /><input type="hidden" name="team" value={team} />
          <label className="block">ชื่อหัวข้อ<input name="name" required maxLength={120} defaultValue={cur.name} className={box} /></label>
          <label className="block">หมวด<input name="category" required maxLength={80} list="cats" defaultValue={cur.category} className={box} /><datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></label>
          <div className="grid grid-cols-2 gap-3">
            <label>ความเร่งด่วน<select name="urgency" defaultValue={cur.urgency} className={box}>{Object.entries(URGENCY).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select></label>
            <label>ขั้นตอน<select name="mode" defaultValue={cur.mode} className={box}><option value="ack">รับเรื่อง</option><option value="approve">ต้องอนุมัติ</option></select></label>
          </div>
          <label className="block">คำแนะนำในฟอร์ม (ไม่บังคับ)<input name="hint" maxLength={300} defaultValue={cur.hint ?? ""} className={box} /></label>
          <fieldset><legend className="mb-1 font-semibold">ช่องที่ให้กรอก (รายละเอียดมีทุกหัวข้อ)</legend>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
              {FIELD_KEYS.map((k) => <label key={k} className="text-xs text-slate-600">{FIELDS[k].label}<select name={`f_${k}`} defaultValue={cur.fields?.[k] ?? ""} className={box}><option value="">ไม่ใช้</option><option value="opt">ไม่บังคับ</option><option value="req">บังคับ</option></select></label>)}
            </div>
          </fieldset>
          <label className="flex items-start gap-2"><input type="checkbox" name="confidential" defaultChecked={cur.confidential} className="mt-1 h-4 w-4" />🔒 เรื่องส่วนตัว: ไม่สร้างงานใน Kaneo และไม่ส่งหัวข้อหรือรายละเอียดทาง LINE/อีเมล</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={cur.active} className="h-4 w-4" />เปิดใช้งาน</label>
          <div className="flex gap-3"><button className="rounded-lg bg-indigo-600 px-5 py-2.5 font-semibold text-white">บันทึก</button><Link href={base} className="px-3 py-2.5 text-slate-500">ยกเลิก</Link></div>
        </form>
        {cur.code && (
          <div className="flex flex-wrap items-start gap-2 border-t pt-3">
            {([["up", "↑ เลื่อนขึ้น"], ["down", "↓ เลื่อนลง"]] as const).map(([d, l]) => (
              <form key={d} action={editTopics}><input type="hidden" name="team" value={team} /><input type="hidden" name="code" value={cur.code} /><button name="do" value={d} className="rounded-lg border px-3 py-2">{l}</button></form>
            ))}
            <details className="ml-auto text-right"><summary className="cursor-pointer px-3 py-2 text-red-600">ลบหัวข้อ…</summary>
              <form action={editTopics} className="mt-2 space-y-2"><input type="hidden" name="team" value={team} /><input type="hidden" name="code" value={cur.code} />
                <p className="text-xs text-slate-600">คำขอเดิมยังอยู่ครบ ถ้าอาจใช้อีก ให้เอาติ๊ก “เปิดใช้งาน” ออกแทน</p><button name="do" value="delete" className="rounded-lg bg-red-600 px-4 py-2 font-semibold text-white">ยืนยันลบ</button></form>
            </details>
          </div>
        )}
        </div>
      )}
      {cats.map((c) => (
        <section key={c} className="overflow-hidden rounded-2xl bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-x-4 bg-slate-50 px-4 py-2 text-sm">
            <h2 className="mr-auto font-semibold text-slate-600">{c}</h2>
            <Link href={`${base}&edit=new&cat=${encodeURIComponent(c)}`} className="text-xs font-semibold text-indigo-700 underline">+ เพิ่มในหมวดนี้</Link>
            <details><summary className="cursor-pointer text-xs text-slate-500">เปลี่ยนชื่อหมวด</summary>
              <form action={editTopics} className="mt-2 flex gap-2"><input type="hidden" name="team" value={team} /><input type="hidden" name="category" value={c} /><input name="to" required maxLength={80} defaultValue={c} aria-label="ชื่อหมวดใหม่" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5" /><button name="do" value="rename" className="rounded-lg bg-slate-800 px-3 text-white">บันทึก</button></form>
            </details>
          </div>
          <ul className="divide-y">
            {list.filter((t) => t.category === c).map((t) => (
              <li key={t.code}><Link href={`${base}&edit=${t.code}`} className={`flex items-center justify-between gap-3 px-4 py-2.5 text-sm ${t.active ? "" : "text-slate-400 line-through"}`}>
                <span>{t.confidential && "🔒 "}{t.name}</span><span className="shrink-0 text-xs text-slate-500">{t.mode === "approve" ? "อนุมัติ" : "รับเรื่อง"} · {URGENCY[t.urgency][0]}</span></Link></li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
