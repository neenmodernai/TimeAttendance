// src/lib/kaneo.ts
// Talks to the company's Kaneo with the API key of its "robot" user (e.g. neen-ai). Server only.
import type { Urgency } from "./requestDefs";

const base = () => (process.env.KANEO_URL ?? "").replace(/\/+$/, "").replace(/\/api$/, "");
export const kaneoConfigured = () => !!(base() && process.env.KANEO_API_KEY);

export type KaneoTarget = { workspaceId: string; projectId: string; projectName: string };
export type KaneoColumn = { id: string; name: string; slug: string; position: number; isFinal: boolean };

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!kaneoConfigured()) throw new Error("ยังไม่ได้ตั้งค่า KANEO_URL / KANEO_API_KEY");
  let r: Response;
  try {
    r = await fetch(`${base()}/api${path}`, {
      method, cache: "no-store", signal: AbortSignal.timeout(12_000),
      headers: { Authorization: `Bearer ${process.env.KANEO_API_KEY}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new Error("ติดต่อ Kaneo ไม่ได้ (เซิร์ฟเวอร์ปิดหรืออินเทอร์เน็ตขัดข้อง)"); }
  if (!r.ok) {
    const why = r.status === 401 ? "API key ไม่ถูกต้อง" : r.status === 403 ? "ผู้ใช้ของ API key ไม่มีสิทธิ์ในโปรเจกต์นี้" : (await r.text().catch(() => "")).slice(0, 160);
    throw new Error(`Kaneo ตอบกลับ ${r.status}: ${why}`);
  }
  return r.json() as Promise<T>;
}

/** Every project the robot user can see, for the setup page. */
export async function listProjects(): Promise<(KaneoTarget & { workspaceName: string })[]> {
  const ws = await call<{ id: string; name: string }[]>("GET", "/workspace");
  const all = await Promise.all(ws.map(async (w) =>
    (await call<{ id: string; name: string }[]>("GET", `/project?workspaceId=${encodeURIComponent(w.id)}`))
      .map((p) => ({ workspaceId: w.id, workspaceName: w.name, projectId: p.id, projectName: p.name }))));
  return all.flat();
}

const columns = async (projectId: string) =>
  (await call<KaneoColumn[]>("GET", `/column/${encodeURIComponent(projectId)}`)).sort((a, b) => a.position - b.position);

export async function createTask(t: KaneoTarget, task: { title: string; description: string; urgency: Urgency; dueDate?: string }) {
  const first = (await columns(t.projectId)).find((c) => !c.isFinal);
  if (!first) throw new Error(`โปรเจกต์ ${t.projectName} ไม่มีคอลัมน์สำหรับงานใหม่`);
  const made = await call<{ id: string }>("POST", `/task/${encodeURIComponent(t.projectId)}`, {
    title: task.title, description: task.description, status: first.slug,
    priority: { urgent: "urgent", normal: "medium", general: "low" }[task.urgency],
    ...(task.dueDate ? { dueDate: `${task.dueDate}T10:00:00.000Z` } : {}), // 17:00 Bangkok
  });
  return { id: made.id, url: `${base()}/dashboard/workspace/${t.workspaceId}/project/${t.projectId}/task/${made.id}` };
}

/** Moves the task to the project's final ("done") column. */
export async function finishTask(taskId: string) {
  const task = await call<{ projectId: string }>("GET", `/task/${encodeURIComponent(taskId)}`);
  const last = (await columns(task.projectId)).filter((c) => c.isFinal).pop();
  if (last) await call("PUT", `/task/status/${encodeURIComponent(taskId)}`, { status: last.slug });
}

export const commentTask = (taskId: string, content: string) => call("POST", `/comment/${encodeURIComponent(taskId)}`, { content });
