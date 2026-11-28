/**
 * 画面間の同期（フェーズ3）
 * - 同じアプリの別ウィンドウ・別タブ（デスクトップのメイン画面とウィジェット、ブラウザの複数タブ）に
 *   「プロジェクトが変わった」ことを BroadcastChannel で知らせる
 * - 別の端末・ブラウザでの変更は、各画面の定期的な読み直し・画面復帰時の読み直しで拾う
 */
import { useEffect, useRef } from "react";

const CHANNEL = "breakdown-sync";
type SyncMessage = { type: "project-changed"; projectId: string | null; sender: string };
/** このウィンドウの識別子（自分が送った通知は無視する） */
const SENDER = Math.random().toString(36).slice(2);

let channel: BroadcastChannel | null = null;
const getChannel = () => (typeof BroadcastChannel === "undefined" ? null : (channel ??= new BroadcastChannel(CHANNEL)));

/** 自分以外の画面に変更を知らせる */
export function notifyProjectChanged(projectId: string | null = null) {
  getChannel()?.postMessage({ type: "project-changed", projectId, sender: SENDER } satisfies SyncMessage);
}

/** 他の画面での変更を受け取る（projectId が null なら「何か変わった」） */
export function useProjectSync(onChange: (projectId: string | null) => void) {
  const ref = useRef(onChange);
  ref.current = onChange;
  useEffect(() => {
    const ch = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
    if (!ch) return;
    ch.onmessage = (e: MessageEvent<SyncMessage>) => {
      if (e.data?.type === "project-changed" && e.data.sender !== SENDER) ref.current(e.data.projectId);
    };
    return () => ch.close();
  }, []);
}

/** 一定間隔＋画面に戻ってきたときに読み直す（別端末の変更を拾う） */
export function useRefreshOnFocus(refresh: () => void, intervalMs = 0) {
  const ref = useRef(refresh);
  ref.current = refresh;
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") ref.current();
    };
    const onFocus = () => ref.current();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    const timer = intervalMs > 0 ? window.setInterval(() => document.visibilityState === "visible" && ref.current(), intervalMs) : 0;
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
      if (timer) window.clearInterval(timer);
    };
  }, [intervalMs]);
}

/* ---------------- ウィジェットに表示するプロジェクト ---------------- */

const WIDGET_PROJECT_KEY = "breakdown-engine:widget-project";

/** 集中画面を開いたプロジェクトを、ウィジェットに表示する対象として覚える（同じアプリの全ウィンドウで共有） */
export function pinWidgetProject(projectId: string) {
  try {
    if (localStorage.getItem(WIDGET_PROJECT_KEY) !== projectId) {
      localStorage.setItem(WIDGET_PROJECT_KEY, projectId);
      notifyProjectChanged(projectId);
    }
  } catch {
    /* localStorage が使えない環境では何もしない */
  }
}

export function getPinnedWidgetProject(): string | null {
  try {
    return localStorage.getItem(WIDGET_PROJECT_KEY);
  } catch {
    return null;
  }
}
