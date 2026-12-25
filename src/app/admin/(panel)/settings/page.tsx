// src/app/admin/(panel)/settings/page.tsx
import { allow } from "@/lib/access";
import { db, getSettings } from "@/lib/db";
import { NOTIFY } from "@/lib/notify";
import { saveNotifications, saveSettings } from "../../actions";

const box = "rounded-lg border border-slate-300 px-3 py-2 text-sm";
const DAYS = ["จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส.", "อา."];

export default async function Settings({ searchParams }: { searchParams: { e?: string; ok?: string } }) {
  const me = await allow("settings");
  const [settings, sites] = await Promise.all([
    getSettings(),
    db().from("sites").select("name,lat,lng,radius_m,active").then((r) => r.data ?? []),
  ]);
  return (
    <div className="space-y-4">
      {searchParams.e && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{searchParams.e}</p>}
      {searchParams.ok && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">บันทึกแล้ว</p>}
      <form action={saveSettings} className="space-y-5 rounded-2xl bg-white p-4 text-sm shadow-sm">
        <section className="space-y-2">
          <h2 className="font-bold">เวลาทำงาน</h2>
          <label className="flex flex-wrap items-center gap-2">เข้างานตั้งแต่เวลา
            <input type="time" name="late_from" defaultValue={settings.lateFrom} className={box} /> ถือว่า “สาย”
          </label>
          <div className="flex flex-wrap items-center gap-3">วันทำงาน
            {DAYS.map((d, i) => (
              <label key={d} className="flex items-center gap-1"><input type="checkbox" name={`d${i + 1}`} defaultChecked={settings.workDays.includes(i + 1)} />{d}</label>
            ))}
          </div>
          <label className="block">วันหยุดนักขัตฤกษ์ / วันหยุดบริษัท (วันละบรรทัด รูปแบบ 2026-12-31) — ไม่นับเป็น “ไม่มีบันทึก”
            <textarea name="holidays" rows={5} defaultValue={settings.holidays.join("\n")} className={`${box} mt-1 w-full font-mono`} />
          </label>
        </section>
        <section className="space-y-2 border-t pt-4">
          <h2 className="font-bold">อีเมล HR</h2>
          <label className="block">อีเมล HR (รับใบลา + สรุปคนไม่ลงเวลา; หลายอีเมลคั่นด้วย ,)
            <input name="hr_email" readOnly={!me.owner && me.role !== "hr"} defaultValue={settings.hrEmail} placeholder="hr@example.com" className={`${box} mt-1 w-full`} />
          </label>
        </section>
        <button className="rounded-lg bg-indigo-600 px-5 py-2.5 font-semibold text-white">บันทึกการตั้งค่า</button>
      </form>
      <form action={saveNotifications} className="space-y-3 rounded-2xl bg-white p-4 text-sm shadow-sm">
        <h2 className="font-bold">การแจ้งเตือน</h2>
        <p className="text-xs text-slate-400">ติ๊กออก = ไม่ส่งอีเมล/ไม่แสดงเตือนนั้นอีก (ข้อมูลยังบันทึกตามปกติ) · ใบลายังดูและอนุมัติได้ที่แท็บใบลาเสมอ</p>
        <fieldset className="space-y-1.5 rounded-xl bg-slate-50 p-3">
          <legend className="mb-1 text-xs font-semibold text-slate-500">อีเมลที่ปกติส่งถึงพนักงาน (ผลการลา, เตือนลงเวลา)</legend>
          <label className="flex items-center gap-2"><input type="radio" name="staff_mail_to" value="hr" defaultChecked={settings.staffMailTo === "hr"} />ส่งให้ HR แทน (พนักงานไม่ได้รับอีเมล)</label>
          <label className="flex items-center gap-2"><input type="radio" name="staff_mail_to" value="staff" defaultChecked={settings.staffMailTo === "staff"} />ส่งถึงพนักงานแต่ละคน (ต้องมีอีเมลในหน้าพนักงาน)</label>
        </fieldset>
        {[...new Set(NOTIFY.map((n) => n.group))].map((g) => (
          <fieldset key={g} className="space-y-1.5">
            <legend className="mb-1 text-xs font-semibold text-slate-500">{g}</legend>
            {NOTIFY.filter((n) => n.group === g).map((n) => {
              const locked = "ownerOnly" in n && n.ownerOnly && !me.owner;
              return (
                <label key={n.key} className={`flex items-center gap-2 ${locked ? "text-slate-400" : ""}`}>
                  <input type="checkbox" name={n.key} defaultChecked={settings.notify[n.key]} disabled={locked} className="h-4 w-4" />
                  {n.label}{locked && <span className="text-[11px]">(เจ้าของเท่านั้น)</span>}
                </label>
              );
            })}
          </fieldset>
        ))}
        <button className="rounded-lg bg-indigo-600 px-5 py-2.5 font-semibold text-white">บันทึกการแจ้งเตือน</button>
      </form>
      <section className="rounded-2xl bg-white p-4 text-sm shadow-sm">
        <h2 className="mb-1 font-bold">จุดลงเวลา</h2>
        <p className="mb-2 text-xs text-slate-400">แก้ไขที่ Supabase &gt; Table Editor &gt; sites</p>
        <ul className="space-y-1 text-slate-600">
          {sites.map((s) => <li key={s.name}>{s.name}: {s.lat}, {s.lng} · รัศมี {s.radius_m} ม. {s.active ? "" : "(ปิด)"}</li>)}
        </ul>
      </section>
    </div>
  );
}
