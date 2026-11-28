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
  setWidgetVisible: (visible: boolean) => ipcRenderer.invoke("widget:set-visible", visible),
  isWidgetVisible: () => ipcRenderer.invoke("widget:is-visible") as Promise<boolean>,
  quit: () => ipcRenderer.invoke("app:quit"),
  onNavigate: (cb: (route: string) => void) => on("navigate", (route) => cb(route as string)),
  onWidgetVisibility: (cb: (visible: boolean) => void) => on("widget:visibility", (v) => cb(v as boolean)),
});
