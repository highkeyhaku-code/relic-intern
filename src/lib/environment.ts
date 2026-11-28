/**
 * 作業環境（フェーズ4）：工程ごとに「開くもの」を解決し、事前確認の一覧を作る
 * - 次工程で引き続き使うものは開き直さない・最小化しない（差分最小化）
 * - 前の工程だけで使っていたものは最小化（閉じない）
 * - このPCで場所が未設定のツールは開けないものとして一覧に出す
 */
import { emptyEnvironment, type StepEnvironment, type Tool, type ToolBinding, type ToolKind, type WindowLayout } from "@/types/domain";
import type { ApplyRequest } from "@/lib/desktop";

export interface EnvItem {
  key: string;
  kind: ToolKind | "url";
  label: string;
  toolId?: string;
  url?: string;
  path?: string;
  process_name?: string | null;
  available: boolean;
  /** URL・サイトはブラウザで開く */
  browser: boolean;
}

export interface Preflight {
  open: EnvItem[];
  keep: EnvItem[];
  minimize: EnvItem[];
  missing: EnvItem[];
  layout: WindowLayout;
  arrange: EnvItem[];
}

export const LAYOUT_LABEL: Record<WindowLayout, string> = {
  split: "左右に並べる",
  focus: "1つを大きく表示",
  none: "開くだけ（並べない）",
};

export const KIND_LABEL: Record<ToolKind, string> = { app: "アプリ", site: "サイト", file: "ファイル", folder: "フォルダ" };

export function hasEnvironment(env: StepEnvironment | null | undefined): boolean {
  return !!env && (env.app_ids.length > 0 || env.open_urls.length > 0);
}

export function normalizeEnv(env: Partial<StepEnvironment> | null | undefined): StepEnvironment {
  return { ...emptyEnvironment(), ...(env ?? {}) };
}

export function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** 工程の環境 → 開くものの一覧 */
export function resolveItems(env: StepEnvironment | null | undefined, tools: Tool[], bindings: Record<string, ToolBinding>): EnvItem[] {
  if (!env) return [];
  const byId = new Map(tools.map((t) => [t.id, t]));
  const items: EnvItem[] = [];
  const seen = new Set<string>();
  for (const id of env.app_ids) {
    const t = byId.get(id);
    if (!t) continue;
    if (t.kind === "site") {
      if (!t.url || seen.has(`url:${t.url}`)) continue;
      seen.add(`url:${t.url}`);
      items.push({ key: `url:${t.url}`, kind: "site", label: t.name, toolId: t.id, url: t.url, available: true, browser: true });
    } else {
      const b = bindings[t.id];
      items.push({ key: `tool:${t.id}`, kind: t.kind, label: t.name, toolId: t.id, path: b?.path, process_name: b?.process_name ?? null, available: !!b, browser: false });
    }
  }
  for (const url of env.open_urls) {
    if (seen.has(`url:${url}`)) continue;
    seen.add(`url:${url}`);
    items.push({ key: `url:${url}`, kind: "url", label: hostOf(url), url, available: true, browser: true });
  }
  return items;
}

/** 事前確認の一覧（前の工程 → 次の工程の差分） */
export function buildPreflight(
  prevEnv: StepEnvironment | null | undefined,
  nextEnv: StepEnvironment | null | undefined,
  tools: Tool[],
  bindings: Record<string, ToolBinding>
): Preflight {
  const next = resolveItems(nextEnv, tools, bindings);
  const prev = resolveItems(prevEnv, tools, bindings);
  const prevKeys = new Set(prev.map((i) => i.key));
  const nextKeys = new Set(next.map((i) => i.key));
  const nextUsesBrowser = next.some((i) => i.browser);

  const keep = next.filter((i) => i.available && prevKeys.has(i.key));
  const open = next.filter((i) => i.available && !prevKeys.has(i.key));
  const missing = next.filter((i) => !i.available);
  // 最小化：前の工程だけで使ったアプリ（ウィンドウを特定できるもの）＋ 次で使わないならブラウザ
  const minimize: EnvItem[] = prev.filter((i) => !nextKeys.has(i.key) && !i.browser && i.available && !!i.process_name && i.kind === "app");
  if (!nextUsesBrowser && prev.some((i) => i.browser)) {
    minimize.push({ key: "browser", kind: "url", label: "ブラウザ", available: true, browser: true });
  }
  const layout = (nextEnv?.window_layout ?? "none") as WindowLayout;
  // 並べる順番：アプリ → ブラウザ（1つにまとめる）
  const apps = next.filter((i) => i.available && i.kind === "app" && i.process_name);
  const arrange = [...apps, ...(nextUsesBrowser ? [{ key: "browser", kind: "url" as const, label: "ブラウザ", available: true, browser: true }] : [])];
  return { open, keep, minimize, missing, layout, arrange };
}

export function isPreflightEmpty(p: Preflight) {
  return p.open.length === 0 && p.minimize.length === 0 && p.missing.length === 0 && (p.layout === "none" || p.arrange.length === 0);
}

export function toApplyRequest(p: Preflight): ApplyRequest {
  return {
    open: p.open.map((i) =>
      i.browser ? { kind: "url" as const, label: i.label, url: i.url } : { kind: i.kind as "app" | "file" | "folder", label: i.label, path: i.path, process_name: i.process_name }
    ),
    arrange: p.arrange.map((i) => ({ label: i.label, process_name: i.process_name, browser: i.browser })),
    layout: p.layout,
    minimize: p.minimize.map((i) => ({ label: i.label, process_name: i.process_name, browser: i.browser })),
  };
}
