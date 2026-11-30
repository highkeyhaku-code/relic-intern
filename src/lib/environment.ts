/**
 * 作業環境（フェーズ4）：工程ごとに「開くもの」を解決し、事前確認の一覧を作る
 * - 次工程で引き続き使うものは開き直さない・最小化しない（差分最小化）
 * - 前の工程だけで使っていたものは最小化（閉じない）
 * - このPCで場所が未設定のツールは開けないものとして一覧に出す
 */
import { emptyEnvironment, type BrowserMode, type StepEnvironment, type Tool, type ToolBinding, type ToolKind, type WindowLayout } from "@/types/domain";
import type { ApplyRequest, InspectResult, OpenWindow } from "@/lib/desktop";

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
  /** すでに開いているウィンドウ（開き直さずに使う） */
  window_id?: string | null;
}

export interface Preflight {
  open: EnvItem[];
  keep: EnvItem[];
  minimize: EnvItem[];
  missing: EnvItem[];
  layout: WindowLayout;
  arrange: EnvItem[];
  /** ブラウザのページの開き方 */
  browserMode: BrowserMode;
  /** 計画にないウィンドウも最小化するか（候補は事前確認で一覧表示） */
  hideOthers: boolean;
  /** 並べるウィンドウの数（ブラウザを別ウィンドウにする場合はページ数を数える） */
  windowCount: number;
}

export const LAYOUT_LABEL: Record<WindowLayout, string> = {
  split: "左右に並べる",
  focus: "1つを大きく表示",
  none: "開くだけ（並べない）",
};

export const BROWSER_MODE_LABEL: Record<BrowserMode, string> = {
  windows: "ページごとに別ウィンドウで並べる",
  tabs: "1つのウィンドウにタブでまとめる",
};

/** 未設定なら：左右に並べるときは別ウィンドウ、それ以外はタブ */
export function browserModeOf(env: StepEnvironment | null | undefined): BrowserMode {
  if (env?.browser_mode) return env.browser_mode;
  return env?.window_layout === "split" ? "windows" : "tabs";
}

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
  const browserMode = browserModeOf(nextEnv);
  // 並べる順番：アプリ → ブラウザ（別ウィンドウなら開くページの数だけ）
  const apps = next.filter((i) => i.available && i.kind === "app" && i.process_name);
  const arrange = [...apps, ...(nextUsesBrowser ? [{ key: "browser", kind: "url" as const, label: "ブラウザ", available: true, browser: true }] : [])];
  const pagesToOpen = open.filter((i) => i.browser).length;
  const browserWindows = !nextUsesBrowser ? 0 : browserMode === "windows" && pagesToOpen > 0 ? pagesToOpen : 1;
  return { open, keep, minimize, missing, layout, arrange, browserMode, hideOthers: !!nextEnv?.hide_others, windowCount: apps.length + browserWindows };
}

/**
 * 今の状態を反映する（事前確認の直前に呼ぶ）
 * - すでに開いているもの → 「そのまま使う」（開き直さない）
 * - 前の工程にあったが閉じられたもの → 「開く」に戻す
 */
export function applyInspection(p: Preflight, r: InspectResult): Preflight {
  const found = new Map<string, string>();
  for (const a of r.apps) if (a.window_id) found.set(a.key, a.window_id);
  for (const u of r.urls) if (u.window_id) found.set(u.key, u.window_id);
  const all = [...p.keep, ...p.open];
  const keep = all.filter((i) => found.has(i.key)).map((i) => ({ ...i, window_id: found.get(i.key)! }));
  const open = all.filter((i) => !found.has(i.key));
  const arrange = p.arrange.map((i) => (found.has(i.key) ? { ...i, window_id: found.get(i.key)! } : i));
  const pagesToOpen = open.filter((i) => i.browser).length;
  const reusedPages = new Set(keep.filter((i) => i.browser).map((i) => i.window_id)).size;
  const usesBrowser = all.some((i) => i.browser);
  const browserWindows = !usesBrowser ? 0 : p.browserMode === "windows" ? Math.max(1, pagesToOpen + reusedPages) : Math.max(1, (pagesToOpen ? 1 : 0) + reusedPages);
  return { ...p, keep, open, arrange, windowCount: p.arrange.filter((i) => !i.browser).length + browserWindows };
}

/** 事前確認で調べるもの（アプリはプロセス名、ページは URL） */
export function inspectRequest(p: Preflight) {
  const items = [...p.keep, ...p.open];
  return {
    apps: items.filter((i) => !i.browser && i.kind === "app" && i.process_name).map((i) => ({ key: i.key, process_name: i.process_name ?? null })),
    urls: items.filter((i) => i.browser && i.url).map((i) => ({ key: i.key, url: i.url!, label: i.label, site: i.kind === "site" })),
  };
}

/**
 * 計画にないウィンドウ（最小化の候補）
 * 除くもの：これから使うウィンドウ（開き直さずに使うもの）・計画のアプリ（ブラウザ以外）・前の工程の最小化対象
 * ブラウザは「使うウィンドウ」だけを守り、関係ないブラウザのウィンドウは候補に入れる
 */
export function otherWindows(p: Preflight, list: { browser: string; windows: OpenWindow[] }): OpenWindow[] {
  const reuse = new Set([...p.keep, ...p.open].map((i) => i.window_id).filter(Boolean));
  const apps = new Set(
    [...p.arrange, ...p.keep, ...p.open, ...p.minimize]
      .filter((i) => !i.browser)
      .map((i) => i.process_name)
      .filter((x): x is string => !!x)
      .map((x) => x.toLowerCase())
  );
  const browserMinimized = p.minimize.some((i) => i.browser);
  return list.windows.filter((w) => {
    const proc = w.process.toLowerCase();
    if (reuse.has(w.id) || apps.has(proc)) return false;
    if (browserMinimized && proc === list.browser.toLowerCase()) return false;
    return true;
  });
}

export function isPreflightEmpty(p: Preflight) {
  return p.open.length === 0 && p.minimize.length === 0 && p.missing.length === 0 && !p.hideOthers && (p.layout === "none" || p.arrange.length === 0);
}

export function toApplyRequest(p: Preflight, minimizeWindowIds: string[] = []): ApplyRequest {
  return {
    open: p.open.filter((i) => !i.browser && i.path).map((i) => ({ kind: i.kind as "app" | "file" | "folder", label: i.label, path: i.path!, process_name: i.process_name })),
    // 開くページ＋開いているページ（window_id つき：開き直さずに使う）
    // 状態を確認できなかった「そのまま使う」ページ（window_id なし）は、これまでどおり開き直さない
    urls: [...p.keep.filter((i) => i.window_id), ...p.open].filter((i) => i.browser && i.url).map((i) => ({ label: i.label, url: i.url!, window_id: i.window_id ?? null })),
    browser_mode: p.browserMode,
    arrange: p.arrange.map((i) => ({ label: i.label, process_name: i.process_name, browser: i.browser, window_id: i.window_id ?? null })),
    layout: p.layout,
    minimize: p.minimize.map((i) => ({ label: i.label, process_name: i.process_name, browser: i.browser })),
    minimize_window_ids: minimizeWindowIds,
  };
}
