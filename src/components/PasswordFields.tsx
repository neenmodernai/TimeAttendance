// src/components/PasswordFields.tsx
"use client";
import { useState } from "react";
import { MIN_PASSWORD } from "@/lib/roles";

/** New password + confirmation, with a show/hide switch so typing mistakes are visible before saving. */
export function PasswordFields({ id }: { id: string }) {
  const [show, setShow] = useState(false);
  const box = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base";
  const p = { type: show ? "text" : "password", required: true, minLength: MIN_PASSWORD, maxLength: 72, autoComplete: "new-password", className: box };
  return (
    <>
      <label className="block text-sm" htmlFor={`${id}-a`}>รหัสผ่านใหม่ (อย่างน้อย {MIN_PASSWORD} ตัว)<input id={`${id}-a`} name="password" {...p} /></label>
      <label className="block text-sm" htmlFor={`${id}-b`}>พิมพ์รหัสผ่านใหม่อีกครั้ง<input id={`${id}-b`} name="confirm" {...p} /></label>
      <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-4 w-4" />แสดงรหัสผ่าน</label>
    </>
  );
}
