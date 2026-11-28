import type { ProjectStatus, WorkType } from "@/types/domain";

export const WORK_TYPE_LABEL: Record<WorkType, string> = { pc: "PC作業", offline: "オフライン作業" };

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  drafting: "下書き",
  ready: "確定済み",
  active: "進行中",
  completed: "完了",
  archived: "アーカイブ",
};

export function formatMinutes(min: number | null | undefined) {
  if (!min) return "";
  if (min < 60) return `約${min}分`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `約${h}時間${m}分` : `約${h}時間`;
}

export function formatDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

export function formatDate(iso: string) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function hostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
