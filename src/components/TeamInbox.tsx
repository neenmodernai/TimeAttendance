// src/components/TeamInbox.tsx
"use client";
import { useCallback, useEffect, useState } from "react";
import { nextStatuses, ReqStatus, RequestRow, statusLabel, Team, TEAMS } from "@/lib/requestDefs";
import { RequestCard } from "./RequestCard";

type Data = { teams: Team[]; open: RequestRow[]; closed: RequestRow[] };
const ACTION: Record<string, [string, string]> = {
  acknowledged: ["รับเรื่อง", "bg-sky-600"], approved: ["อนุมัติ", "bg-green-600"], in_progress: ["กำลังดำเนินการ", "bg-indigo-600"],
  waiting: ["รอผู้เกี่ยวข้อง", "bg-violet-600"], done: ["เสร็จสิ้น", "bg-emerald-600"], rejected: ["ไม่สามารถดำเนินการ", "bg-white !text-red-600 border border-red-300"],
};

/** Inbox for HR / ACC / Management. scope "staff" = a team member's normal login, "admin" = the HR area. */
export function TeamInbox({ scope, onChange }: { scope: "staff" | "admin"; onChange?: () => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [team, setTeam] = useState<Team | "">("");
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showClosed, setShowClosed] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/requests/team?scope=${scope}`, { cache: "no-store" });
    if (r.ok) setD(await r.json()); else setMsg({ ok: false, text: (await r.json().catch(() => ({}))).error ?? "โหลดไม่สำเร็จ" });
  }, [scope]);
  useEffect(() => { load(); }, [load]);
  // a link from LINE or email opens that request directly
  useEffect(() => {
    if (!d) return;
    const id = new URLSearchParams(window.location.search).get("r");
    if (!id) return;
    if (d.closed.some((x) => x.id === id)) setShowClosed(true);
    setOpen(id);
    window.history.replaceState(null, "", window.location.pathname);
    setTimeout(() => document.getElementById(`r-${id}`)?.scrollIntoView({ block: "center" }), 50);
  }, [d]);

  async function send(body: object) {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/requests/team", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope, ...body }) });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? (j.warn ? { ok: false, text: j.warn } : { ok: true, text: "บันทึกแล้ว" }) : { ok: false, text: j.error ?? "บันทึกไม่สำเร็จ" });
    if (r.ok) setNote("");
    await load(); setBusy(false); onChange?.();
  }

  if (!d) return <p className={msg ? "rounded-lg bg-red-50 p-3 text-sm text-red-600" : "p-6 text-center text-slate-400"}>{msg?.text ?? "กำลังโหลด…"}</p>;
  const pick = (l: RequestRow[]) => l.filter((r) => !team || r.team === team);
  const card = (r: RequestRow) => {
    const next = nextStatuses(r.mode, r.status);
    const accepted = !["pending", "rejected"].includes(r.status) && !(r.mode === "approve" && r.status === "acknowledged");
    return (
      <RequestCard key={r.id} r={r} showWho open={open === r.id} onToggle={() => { setOpen(open === r.id ? null : r.id); setNote(""); setMsg(null); }}>
        {r.confidential ? <p className="text-xs text-slate-500">🔒 เรื่องส่วนตัว: ไม่สร้างงานใน Kaneo และไม่ส่งรายละเอียดทาง LINE/อีเมล</p>
          : r.kaneo_url ? <a href={r.kaneo_url} target="_blank" rel="noreferrer" className="inline-block text-indigo-700 underline">เปิดงานใน Kaneo</a>
          : accepted && (
            <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
              {r.kaneo_state === "error" ? `สร้างงานใน Kaneo ไม่สำเร็จ: ${r.kaneo_error}` : "ยังไม่มีงานใน Kaneo"}
              <button disabled={busy} onClick={() => send({ action: "kaneo", id: r.id })} className="ml-2 font-semibold underline">ส่งไป Kaneo</button>
            </div>
          )}
        {next.length > 0 && (
          <div className="space-y-2 border-t pt-3">
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="หมายเหตุถึงผู้ขอ (จำเป็นเมื่อไม่อนุมัติ)" aria-label="หมายเหตุถึงผู้ขอ"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base" />
            <div className="flex flex-wrap gap-2">
              {next.map((s: ReqStatus) => (
                <button key={s} disabled={busy || (s === "rejected" && !note.trim())} onClick={() => send({ id: r.id, status: s, note })}
                  className={`min-h-11 flex-1 whitespace-nowrap rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-40 ${ACTION[s][1]}`}>
                  {s === "rejected" ? statusLabel(s, r.mode) : ACTION[s][0]}
                </button>
              ))}
            </div>
          </div>
        )}
      </RequestCard>
    );
  };
  const live = pick(d.open), closed = pick(d.closed);
  return (
    <div className="space-y-4">
      {scope === "staff" && <a href="/admin" className="block text-right text-sm text-indigo-700 underline">หน้าจัดการของฝ่าย (ใช้รหัสผ่านฝ่าย)</a>}
      {d.teams.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {(["", ...d.teams] as const).map((t) => (
            <button key={t} onClick={() => setTeam(t)} className={`rounded-full px-4 py-2 text-sm font-semibold ${team === t ? "bg-indigo-600 text-white" : "bg-white text-slate-600 shadow-sm"}`}>
              {t ? TEAMS[t] : "ทั้งหมด"} ({d.open.filter((r) => !t || r.team === t).length})
            </button>
          ))}
        </div>
      )}
      {msg && <p role="status" className={`rounded-xl p-3 text-sm font-medium ${msg.ok ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-800"}`}>{msg.text}</p>}
      {live.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500 shadow-sm">ไม่มีคำขอค้างอยู่</p>}
      <ul className="space-y-2">{live.map(card)}</ul>
      {closed.length > 0 && (
        <section>
          <button onClick={() => setShowClosed((s) => !s)} className="py-2 text-sm font-semibold text-slate-500 underline">{showClosed ? "ซ่อน" : "ดู"}เรื่องที่ปิดแล้ว ({closed.length} ล่าสุด)</button>
          {showClosed && <ul className="mt-2 space-y-2">{closed.map(card)}</ul>}
        </section>
      )}
    </div>
  );
}
