// src/components/RequestTab.tsx
"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FIELD_KEYS, FIELDS, FieldKey, MAX_FILE_BYTES, MAX_FILES, RequestType, Team, TEAM_KEYS, TEAMS, URGENCY } from "@/lib/requestDefs";
import { CardRow, RequestCard } from "./RequestCard";

type Equip = { code: string; kind: string; model: string | null; holder: string | null; location: string | null };
type Data = { types: RequestType[]; equipment: Equip[]; mine: CardRow[] };
type Up = { key: number; name: string; size: number; path?: string; error?: string };
const input = "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500";
const TEAM_NOTE: Record<Team, string> = { HR: "แจ้งซ่อม เบิกของ เอกสาร สวัสดิการ IT", ACC: "เบิกเงิน ส่งสลิป ใบกำกับภาษี", MGMT: "ขออนุมัติ อัปเกรดเครื่อง เสนอแนะ" };
const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Phone photos are several MB; shrink them before upload. Anything the browser cannot read is sent as it is. */
async function shrink(f: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 600_000) return f;
  try {
    const bmp = await createImageBitmap(f), k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
    return b && b.size < f.size ? new File([b], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : f;
  } catch { return f; }
}

function EquipmentPicker({ list, value, onChange, me }: { list: Equip[]; value: string; onChange: (v: string) => void; me: string }) {
  const [q, setQ] = useState("");
  const cur = list.find((e) => e.code === value);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const mine = (e: Equip) => !!e.holder && me.split(" ")[0].length > 1 && e.holder.includes(me.split(" ")[0]);
  const hits = list.filter((e) => words.every((w) => `${e.code} ${e.kind} ${e.model} ${e.holder} ${e.location}`.toLowerCase().includes(w)))
    .sort((a, b) => Number(mine(b)) - Number(mine(a))).slice(0, 8);
  const sub = (e: Equip) => [e.kind, e.model, e.holder, e.location].filter(Boolean).join(" · ");
  if (value) return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-3">
      <span className="min-w-0"><b>{value}</b>{cur && <span className="block truncate text-xs text-slate-600">{sub(cur)}</span>}</span>
      <button type="button" className="shrink-0 text-sm font-semibold text-indigo-700 underline" onClick={() => onChange("")}>เปลี่ยน</button>
    </div>
  );
  return (
    <div>
      <input id="f-equipment" className={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={FIELDS.equipment.placeholder} autoComplete="off" />
      <ul className="mt-1 max-h-64 divide-y overflow-auto rounded-xl border bg-white">
        {hits.map((e) => <li key={e.code}><button type="button" onClick={() => onChange(e.code)} className="w-full px-4 py-2.5 text-left text-sm"><b>{e.code}</b><span className="block truncate text-xs text-slate-500">{sub(e)}</span></button></li>)}
        <li><button type="button" onClick={() => onChange("ไม่ทราบรหัส")} className="w-full px-4 py-2.5 text-left text-sm text-slate-600">ไม่ทราบรหัส / ไม่มีป้ายติดเครื่อง</button></li>
      </ul>
    </div>
  );
}

function Form({ type, equipment, me, back, done }: { type: RequestType; equipment: Equip[]; me: string; back: () => void; done: () => void }) {
  const [v, setV] = useState<Partial<Record<FieldKey, string>>>({});
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Up[]>([]);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  const set = (k: FieldKey, x: string) => setV((p) => ({ ...p, [k]: x }));
  const req = (k: FieldKey) => type.fields[k] === "req";
  const uploading = files.some((f) => !f.path && !f.error);

  async function add(picked: FileList | null) {
    if (!picked) return;
    for (const raw of [...picked].slice(0, MAX_FILES - files.length)) {
      const key = ++seq.current;
      const upd = (p: Partial<Up>) => setFiles((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
      setFiles((l) => [...l, { key, name: raw.name, size: raw.size }]);
      (async () => {
        const f = await shrink(raw);
        if (f.size > MAX_FILE_BYTES) return upd({ error: "ใหญ่เกิน 10 MB" });
        try {
          const r = await post("/api/requests/upload", { name: f.name, size: f.size }), j = await r.json();
          if (!r.ok) return upd({ error: j.error });
          const p = await fetch(j.url, { method: "PUT", headers: { "Content-Type": j.contentType }, body: f });
          upd(p.ok ? { path: j.path, name: f.name, size: f.size } : { error: "อัปโหลดไม่สำเร็จ" });
        } catch { upd({ error: "อัปโหลดไม่สำเร็จ" }); }
      })();
    }
  }
  async function submit() {
    setBusy(true); setErr("");
    try {
      const r = await post("/api/requests", { type: type.code, details: text, data: v, files: files.filter((f) => f.path).map(({ path, name }) => ({ path, name })) });
      if (r.ok) return done();
      setErr((await r.json()).error ?? "ส่งไม่สำเร็จ");
    } catch { setErr("ส่งไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่"); }
    setBusy(false);
  }
  const missing = !text.trim() || FIELD_KEYS.some((k) => req(k) && (k === "files" ? !files.some((f) => f.path) : !v[k]?.trim()));

  return (
    <div className="space-y-4">
      <button onClick={back} className="py-1 text-sm font-semibold text-indigo-700">← เลือกเรื่องอื่น</button>
      <div className="rounded-2xl bg-white p-4 shadow-sm">
        <p className="text-xs text-slate-500">{TEAMS[type.team]} · {type.category}</p>
        <h2 className="text-lg font-bold leading-snug">{type.name}</h2>
        <p className="mt-1 flex flex-wrap gap-2 text-xs">
          <span className={`rounded-full px-2.5 py-0.5 font-semibold ${URGENCY[type.urgency][1]}`}>{URGENCY[type.urgency][0]}</span>
          {type.mode === "approve" && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800">ต้องรออนุมัติ</span>}
          {type.confidential && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">🔒 เห็นเฉพาะ{TEAMS[type.team]}และเจ้าของ</span>}
        </p>
        {type.hint && <p className={`mt-3 rounded-lg p-3 text-sm ${type.hint.includes("199") ? "bg-red-50 font-semibold text-red-700" : "bg-slate-50 text-slate-600"}`}>{type.hint}</p>}
      </div>
      <div>
        <label htmlFor="f-text" className="mb-1 block text-sm font-medium text-slate-600">รายละเอียด <span className="text-red-600">*</span></label>
        <textarea id="f-text" rows={4} className={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={3000} />
      </div>
      {FIELD_KEYS.filter((k) => type.fields[k]).map((k) => {
        const f = FIELDS[k];
        return (
          <div key={k}>
            <label htmlFor={`f-${k}`} className="mb-1 block text-sm font-medium text-slate-600">{f.label} {req(k) ? <span className="text-red-600">*</span> : <span className="text-slate-400">(ถ้ามี)</span>}</label>
            {f.type === "equipment" ? <EquipmentPicker list={equipment} value={v[k] ?? ""} onChange={(x) => set(k, x)} me={me} />
            : f.type === "files" ? (
              <div className="space-y-2">
                {files.map((x) => (
                  <p key={x.key} className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${x.error ? "bg-red-50 text-red-700" : "bg-white shadow-sm"}`}>
                    <span className="min-w-0 flex-1 truncate">{x.name}</span><span className="shrink-0 text-xs">{x.error ?? (x.path ? "✓" : "กำลังอัปโหลด…")}</span>
                    <button type="button" aria-label={`ลบ ${x.name}`} className="px-2 text-lg leading-none text-slate-500" onClick={() => setFiles((l) => l.filter((y) => y.key !== x.key))}>×</button>
                  </p>
                ))}
                {files.length < MAX_FILES && (
                  <label className="block cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-white py-4 text-center text-sm font-semibold text-slate-600">
                    + ถ่ายรูปหรือเลือกไฟล์
                    <input id="f-files" type="file" multiple className="sr-only" accept="image/*,.pdf,.docx,.xlsx" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
                  </label>
                )}
              </div>
            ) : <input id={`f-${k}`} type={f.type === "date" ? "date" : "text"} inputMode={f.type === "money" ? "decimal" : undefined} className={input} value={v[k] ?? ""} placeholder={f.placeholder} onChange={(e) => set(k, e.target.value)} />}
          </div>
        );
      })}
      {err && <p role="alert" className="rounded-lg bg-red-50 p-3 text-center text-sm text-red-600">{err}</p>}
      <button disabled={busy || uploading || missing} onClick={submit} className="w-full rounded-xl bg-indigo-600 py-3.5 text-lg font-bold text-white shadow disabled:opacity-40">{busy ? "กำลังส่ง…" : uploading ? "รออัปโหลดไฟล์…" : "ส่งคำขอ"}</button>
    </div>
  );
}

/** Staff "คำขอ" tab: pick a team, find the topic, fill in only what that topic needs, follow the status. */
export function RequestTab({ me, goLeave, children }: { me: string; goLeave: () => void; children?: React.ReactNode }) {
  const [d, setD] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [team, setTeam] = useState<Team | null>(null);
  const [type, setType] = useState<RequestType | null>(null);
  const [q, setQ] = useState(""); const [cat, setCat] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const load = useCallback(async () => { const r = await fetch("/api/requests", { cache: "no-store" }).catch(() => null); if (r?.ok) { setD(await r.json()); setFailed(false); } else setFailed(true); }, []);
  useEffect(() => { load(); }, [load]);

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = useMemo(() => (d?.types ?? []).filter((t) => !team || t.team === team), [d, team]);
  const found = words.length ? list.filter((t) => words.every((w) => `${t.name} ${t.category}`.toLowerCase().includes(w))) : [];
  const cats = [...new Set(list.map((t) => t.category))];
  const choose = (t: RequestType) => { setType(t); setSent(false); window.scrollTo(0, 0); };
  const row = (t: RequestType) => (
    <li key={t.code}><button onClick={() => choose(t)} className="w-full px-4 py-3 text-left text-sm">{t.name}{!team && <span className="block text-xs text-slate-400">{TEAMS[t.team]}</span>}</button></li>
  );

  if (!d) return <p className="p-6 text-center text-slate-400">{failed ? <button className="underline" onClick={load}>โหลดไม่สำเร็จ แตะเพื่อลองใหม่</button> : "กำลังโหลด…"}</p>;
  if (type) return <Form key={type.code} type={type} equipment={d.equipment} me={me} back={() => setType(null)} done={() => { setType(null); setTeam(null); setCat(null); setQ(""); setSent(true); load(); window.scrollTo(0, 0); }} />;
  return (
    <div className="space-y-5">
      {sent && <p role="status" className="rounded-xl bg-green-50 p-3 text-center text-sm font-medium text-green-700">ส่งคำขอแล้ว ติดตามสถานะได้ด้านล่าง</p>}
      <section className="space-y-3">
        <input type="search" className={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาเรื่อง เช่น แอร์ เบิก ใบกำกับ" aria-label="ค้นหาเรื่อง" />
        {words.length > 0 ? (
          <ul className="divide-y rounded-2xl bg-white shadow-sm">{found.length ? found.slice(0, 30).map(row) : <li className="p-4 text-sm text-slate-500">ไม่พบเรื่องนี้ ลองคำอื่น หรือเลือก “ติดต่อเรื่องอื่น ๆ” ของฝ่าย HR</li>}</ul>
        ) : !team ? (
          <div className="space-y-2">
            {TEAM_KEYS.filter((t) => d.types.some((x) => x.team === t)).map((t) => (
              <button key={t} onClick={() => { setTeam(t); setCat(null); }} className="flex w-full items-center justify-between rounded-2xl bg-white px-4 py-4 text-left shadow-sm">
                <span><b className="block text-base">{TEAMS[t]}</b><span className="text-sm text-slate-500">{TEAM_NOTE[t]}</span></span><span aria-hidden className="text-slate-400">›</span>
              </button>
            ))}
            <button onClick={goLeave} className="w-full py-2 text-sm font-semibold text-indigo-700 underline">ต้องการลาป่วย ลากิจ ลาพักร้อน? ไปที่แจ้งลา</button>
          </div>
        ) : (
          <div className="space-y-2">
            <button onClick={() => setTeam(null)} className="py-1 text-sm font-semibold text-indigo-700">← {TEAMS[team]}</button>
            {cats.map((c) => {
              const isOpen = cats.length === 1 || cat === c;
              return (
                <div key={c} className="overflow-hidden rounded-2xl bg-white shadow-sm">
                  <button aria-expanded={isOpen} onClick={() => setCat(isOpen ? null : c)} className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold ${c.startsWith("เร่งด่วน") ? "text-red-700" : ""}`}>{c}<span aria-hidden className="text-slate-400">{isOpen ? "–" : "+"}</span></button>
                  {isOpen && <ul className="divide-y border-t">{list.filter((t) => t.category === c).map(row)}</ul>}
                </div>
              );
            })}
          </div>
        )}
      </section>
      {!team && !words.length && (
        <>
          <section>
            <h2 className="mb-2 text-sm font-semibold text-slate-500">คำขอของฉัน</h2>
            {d.mine.length === 0 ? <p className="text-sm text-slate-500">ยังไม่มีคำขอ</p>
              : <ul className="space-y-2">{d.mine.map((r) => <RequestCard key={r.id} r={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />)}</ul>}
          </section>
          {children}
        </>
      )}
    </div>
  );
}
