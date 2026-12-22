// src/components/NotifyCard.tsx
"use client";
import { useState } from "react";

type Code = { code: string; account: string; basicId: string; addUrl: string; sendUrl: string };
const call = (url: string, method = "POST", body: unknown = {}) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** "How I get notified": link LINE, and add or fix my email. */
export function NotifyCard({ email, linked, lineReady, reload }: { email: string | null; linked: boolean; lineReady: boolean; reload: () => void }) {
  const [code, setCode] = useState<Code | null>(null);
  const [mail, setMail] = useState(email ?? "");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function getCode() {
    setBusy(true); setMsg("");
    const r = await call("/api/line/code"); const j = await r.json();
    setBusy(false);
    if (r.ok) setCode(j); else setMsg(j.error);
  }
  async function saveMail() {
    const r = await call("/api/profile", "POST", { email: mail }); const j = await r.json();
    setMsg(r.ok ? "บันทึกอีเมลแล้ว" : j.error); if (r.ok) reload();
  }
  const step = "block rounded-xl py-3 text-center font-semibold";
  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 text-sm shadow-sm">
      <h2 className="font-semibold text-slate-700">การแจ้งเตือนของฉัน</h2>
      {linked ? (
        <p className="flex items-center justify-between gap-2"><span className="font-medium text-green-700">เชื่อม LINE แล้ว ✓</span>
          <button className="text-xs text-slate-500 underline" onClick={async () => { if (confirm("เลิกรับแจ้งเตือนทาง LINE?")) { await call("/api/line/code", "DELETE"); setCode(null); reload(); } }}>ยกเลิกการเชื่อม</button></p>
      ) : !lineReady ? <p className="text-slate-500">แจ้งเตือนทาง LINE จะเปิดให้ใช้เร็ว ๆ นี้</p>
      : !code ? <button disabled={busy} onClick={getCode} className={`${step} w-full bg-[#067a3c] text-white disabled:opacity-50`}>เชื่อม LINE เพื่อรับแจ้งเตือน</button>
      : (
        <div className="space-y-2 rounded-xl bg-green-50 p-3">
          <a className={`${step} border border-green-700 bg-white text-green-800`} href={code.addUrl} target="_blank" rel="noreferrer">1. เพิ่มเพื่อน {code.account}</a>
          <a className={`${step} bg-[#067a3c] text-white`} href={code.sendUrl} target="_blank" rel="noreferrer">2. เปิดแชทแล้วกดส่งรหัส</a>
          <p className="text-center text-xs text-slate-600">ถ้ารหัสไม่ขึ้นเอง ให้พิมพ์ <b className="select-all font-mono text-sm">{code.code}</b> ส่งในแชท {code.basicId} (ใช้ได้ 15 นาที)</p>
          <button className="w-full py-2 text-xs font-semibold underline" onClick={reload}>ส่งแล้ว ตรวจสอบอีกครั้ง</button>
        </div>
      )}
      <div>
        <label htmlFor="my-mail" className="mb-1 block text-slate-600">อีเมล</label>
        <div className="flex gap-2">
          <input id="my-mail" type="email" value={mail} onChange={(e) => setMail(e.target.value)} placeholder="ยังไม่มีอีเมล" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-base" />
          <button disabled={mail === (email ?? "")} onClick={saveMail} className="rounded-xl bg-slate-800 px-4 font-semibold text-white disabled:opacity-30">บันทึก</button>
        </div>
      </div>
      {msg && <p role="status" className="text-center text-xs text-slate-600">{msg}</p>}
      <a href="/guide" className="block text-center text-xs text-indigo-700 underline">วิธีเปิดแจ้งเตือน LINE และ Kaneo (Android / iPhone)</a>
    </section>
  );
}
