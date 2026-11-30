/**
 * プリロード：画面側に公開する最小限の API（window.desktop）
 * Node.js や Electron の機能を画面に直接は渡さない（contextIsolation）
 */
import { contextBridge, ipcRenderer } from "electron";

const on = (channel: string, cb: (...args: unknown[]) => void) => {
  const listener = (_e: unknown, ...args: unknown[]) => cb(...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld("desktop", {
  isDesktop: true,
  platform: process.platform,
  showMain: (route?: string) => ipcRenderer.invoke("main:show", route),
  hideMain: () => ipcRenderer.invoke("main:hide"),
  minimizeMain: () => ipcRenderer.invoke("main:minimize"),
  setWidgetVisible: (visible: boolean) => ipcRenderer.invoke("widget:set-visible", visible),
  isWidgetVisible: () => ipcRenderer.invoke("widget:is-visible") as Promise<boolean>,
  quit: () => ipcRenderer.invoke("app:quit"),
  onNavigate: (cb: (route: string) => void) => on("navigate", (route) => cb(route as string)),
  onWidgetVisibility: (cb: (visible: boolean) => void) => on("widget:visibility", (v) => cb(v as boolean)),
  // フェーズ4：ツールの場所（このPC）と OS 自動操作
  tools: {
    scan: () => ipcRenderer.invoke("tools:scan"),
    pick: (kind: "app" | "file" | "folder") => ipcRenderer.invoke("tools:pick", kind),
    getBindings: () => ipcRenderer.invoke("tools:bindings"),
    setBinding: (toolId: string, binding: { path: string; process_name: string | null } | null) => ipcRenderer.invoke("tools:set-binding", toolId, binding),
  },
  env: {
    apply: (req: unknown) => ipcRenderer.invoke("env:apply", req),
    diagnose: (items: unknown) => ipcRenderer.invoke("env:diagnose", items),
    listWindows: () => ipcRenderer.invoke("env:list-windows"),
    inspect: (req: unknown) => ipcRenderer.invoke("env:inspect", req),
    dryRunLog: () => ipcRenderer.invoke("env:dry-run-log"),
  },
});
