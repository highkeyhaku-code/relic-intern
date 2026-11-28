/**
 * デスクトップ版（Electron）との橋渡し
 * Web ブラウザで動いているときは desktop は undefined。
 */
import type { ToolBinding } from "@/types/domain";

export interface DetectedApp {
  name: string;
  path: string;
  process_name: string | null;
}

/** electron/os.ts の ApplyRequest と同じ形 */
export interface ApplyRequest {
  open: { kind: "app" | "file" | "folder"; label: string; path: string; process_name?: string | null }[];
  urls: { label: string; url: string }[];
  browser_mode: "windows" | "tabs";
  arrange: { label: string; process_name?: string | null; browser?: boolean }[];
  layout: "none" | "split" | "focus";
  minimize: { label: string; process_name?: string | null; browser?: boolean }[];
  minimize_window_ids: string[];
}

export interface OpenWindow {
  id: string;
  process: string;
  title: string;
}

export interface ActionResult {
  action: "open" | "arrange" | "minimize";
  label: string;
  ok: boolean;
  message?: string;
}

export interface DiagnoseResult {
  platform: string;
  browser: string;
  items: { label: string; process: string; ok: boolean; titles: string[]; message?: string }[];
}

export interface DesktopBridge {
  isDesktop: true;
  platform: string;
  showMain(route?: string): Promise<void>;
  hideMain(): Promise<void>;
  setWidgetVisible(visible: boolean): Promise<void>;
  isWidgetVisible(): Promise<boolean>;
  quit(): Promise<void>;
  onNavigate(cb: (route: string) => void): () => void;
  onWidgetVisibility(cb: (visible: boolean) => void): () => void;
  /** フェーズ4：ツールのこのPCでの場所（2層目） */
  tools: {
    scan(): Promise<DetectedApp[]>;
    pick(kind: "app" | "file" | "folder"): Promise<DetectedApp | null>;
    getBindings(): Promise<Record<string, ToolBinding>>;
    setBinding(toolId: string, binding: ToolBinding | null): Promise<Record<string, ToolBinding>>;
  };
  /** フェーズ4：承認後の OS 自動操作 */
  env: {
    apply(req: ApplyRequest): Promise<ActionResult[]>;
    diagnose(items: { label: string; process_name?: string | null; browser?: boolean }[]): Promise<DiagnoseResult>;
    /** 今開いているウィンドウ（計画にないものを最小化する候補） */
    listWindows(): Promise<{ browser: string; windows: OpenWindow[]; error?: string }>;
    dryRunLog(): Promise<{ action: string; detail: unknown }[] | null>;
  };
}

declare global {
  interface Window {
    desktop?: DesktopBridge;
  }
}

export const desktop: DesktopBridge | undefined = typeof window !== "undefined" ? window.desktop : undefined;
export const isDesktop = !!desktop;
