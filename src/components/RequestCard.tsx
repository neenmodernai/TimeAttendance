// src/components/RequestCard.tsx
"use client";
import { FIELD_KEYS, FIELDS, REQ_STATUS, RequestRow, statusLabel, ticketNo, URGENCY } from "@/lib/requestDefs";

const when = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const day = (ymd: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "2-digit" }).format(new Date(ymd + "T00:00:00Z"));
export type CardRow = Omit<RequestRow, "kaneo_state" | "kaneo_url" | "kaneo_error" | "kaneo_task_id"> & Partial<RequestRow>;

/** One request: tap the heading to open details. `children` = action area for the team. */
export function RequestCard({ r, open, onToggle, showWho, children }: { r: CardRow; open: boolean; onToggle: () => void; showWho?: boolean; children?: React.ReactNode }) {
  return (
    <li id={`r-${r.id}`} className={`overflow-hidden rounded-2xl bg-white shadow-sm ${r.urgency === "urgent" && r.status === "pending" ? "ring-2 ring-red-300" : ""}`}>
      <button onClick={onToggle} aria-expanded={open} className="w-full px-4 py-3 text-left">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0 font-semibold leading-snug">{r.confidential && <span title="เรื่องส่วนตัว">🔒 </span>}{r.title}</span>
          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${REQ_STATUS[r.status][1]}`}>{statusLabel(r.status, r.mode)}</span>
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
          {showWho && <b className="font-semibold text-slate-700">{r.employees?.name}{r.employees?.is_test ? " [ทดสอบ]" : ""}</b>}
          <span>{ticketNo(r)}</span><span>{when(r.created_at)}</span>
          {r.urgency !== "general" && <span className={`rounded-full px-2 py-0.5 ${URGENCY[r.urgency][1]}`}>{URGENCY[r.urgency][0]}</span>}
        </span>
      </button>
      {open && (
        <div className="space-y-3 border-t px-4 py-3 text-sm">
          <p className="whitespace-pre-wrap break-words">{r.details}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            {FIELD_KEYS.filter((k) => r.data[k]).map((k) => (
              <div key={k} className="contents"><dt className="text-slate-500">{FIELDS[k].label}</dt><dd className="break-words">{FIELDS[k].type === "date" ? day(r.data[k]!) : r.data[k]}</dd></div>
            ))}
            {showWho && r.employees?.contact && <div className="contents"><dt className="text-slate-500">ติดต่อ</dt><dd>{r.employees.contact}</dd></div>}
          </dl>
          {r.files.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {r.files.map((f, i) => <li key={f.path}><a href={`/api/requests/file?id=${r.id}&i=${i}`} target="_blank" rel="noreferrer" className="block max-w-[16rem] truncate rounded-lg border px-3 py-2 text-indigo-700">📎 {f.name}</a></li>)}
            </ul>
          )}
          <ol className="space-y-1.5 border-l-2 border-slate-200 pl-3">
            {r.request_events.map((e, i) => (
              <li key={i} className="text-xs text-slate-500">
                <b className="text-slate-700">{e.status === "pending" ? "ส่งคำขอ" : statusLabel(e.status, r.mode)}</b> · {e.by_name} · {when(e.created_at)}
                {e.note && <span className="block whitespace-pre-wrap text-sm text-slate-700">{e.note}</span>}
              </li>
            ))}
          </ol>
          {children}
        </div>
      )}
    </li>
  );
}
