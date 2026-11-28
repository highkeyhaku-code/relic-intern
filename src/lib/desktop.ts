/**
 * デスクトップ版（Electron）との橋渡し
 * Web ブラウザで動いているときは desktop は undefined。
 */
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
}

declare global {
  interface Window {
    desktop?: DesktopBridge;
  }
}

export const desktop: DesktopBridge | undefined = typeof window !== "undefined" ? window.desktop : undefined;
export const isDesktop = !!desktop;
