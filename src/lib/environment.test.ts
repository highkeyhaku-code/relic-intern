/**
 * フェーズ4：作業環境の差分（事前確認の一覧）のテスト
 * 前の工程 → 次の工程で「開く／そのまま使う／最小化する」を正しく決められるか
 */
import { describe, expect, it } from "vitest";
import { applyInspection, browserModeOf, buildPreflight, inspectRequest, isPreflightEmpty, otherWindows, resolveItems, toApplyRequest } from "./environment";
import { emptyEnvironment, type StepEnvironment, type Tool, type WindowLayout } from "@/types/domain";

const tool = (id: string, kind: Tool["kind"], name: string, url: string | null = null): Tool => ({ id, user_id: null, kind, name, url, created_at: "" });
const tools = [
  tool("code", "app", "VS Code"),
  tool("figma", "site", "Figma", "https://www.figma.com"),
  tool("notes", "app", "Notes"),
  tool("doc", "file", "企画書.docx"),
  tool("unbound", "app", "未設定アプリ"),
];
// 2層目（このPCでの場所）。unbound は未設定
const bindings = {
  code: { path: "/apps/code", process_name: "Code" },
  notes: { path: "/apps/notes", process_name: "Notes" },
  doc: { path: "/docs/a.docx", process_name: null },
};
const env = (ids: string[], urls: string[] = [], layout: WindowLayout | null = "split", extra: Partial<StepEnvironment> = {}): StepEnvironment => ({
  ...emptyEnvironment(),
  app_ids: ids,
  open_urls: urls,
  window_layout: layout,
  ...extra,
});
const labels = (items: { label: string }[]) => items.map((i) => i.label).sort();

describe("resolveItems：工程の環境 → 開くものの一覧", () => {
  it("サイトと同じ URL は1つにまとめる", () => {
    const items = resolveItems(env(["code", "figma"], ["https://www.figma.com", "https://mdn.dev"]), tools, bindings);
    expect(items).toHaveLength(3);
    expect(items.filter((i) => i.browser)).toHaveLength(2);
  });

  it("このPCで場所が未設定のツールは開けないものとして扱う", () => {
    const items = resolveItems(env(["unbound"]), tools, bindings);
    expect(items[0].available).toBe(false);
  });
});

describe("buildPreflight：前の工程 → 次の工程の差分", () => {
  it("最初の工程：全部開く・最小化しない", () => {
    const p = buildPreflight(null, env(["code", "figma"], ["https://mdn.dev"]), tools, bindings);
    expect(p.open).toHaveLength(3);
    expect(p.keep).toHaveLength(0);
    expect(p.minimize).toHaveLength(0);
  });

  it("整列の順番はアプリ → ブラウザ（ブラウザは1つにまとめる）", () => {
    const p = buildPreflight(null, env(["code", "figma"], ["https://mdn.dev"]), tools, bindings);
    expect(p.arrange.map((a) => a.label)).toEqual(["VS Code", "ブラウザ"]);
  });

  it("前の工程でも使っていたものは開き直さない（そのまま使う）", () => {
    const p = buildPreflight(env(["code", "figma"]), env(["code", "notes"]), tools, bindings);
    expect(labels(p.keep)).toEqual(["VS Code"]);
    expect(labels(p.open)).toEqual(["Notes"]);
  });

  it("次で使わないブラウザだけ最小化し、続けて使うアプリは最小化しない", () => {
    const p = buildPreflight(env(["code", "figma"]), env(["code", "notes"]), tools, bindings);
    expect(labels(p.minimize)).toEqual(["ブラウザ"]);
  });

  it("オフライン工程へ進むと、前の工程のアプリを最小化する（閉じない）", () => {
    const p = buildPreflight(env(["code", "notes"]), env([], [], null), tools, bindings);
    expect(labels(p.minimize)).toEqual(["Notes", "VS Code"]);
    expect(p.open).toHaveLength(0);
    expect(isPreflightEmpty(p)).toBe(false);
  });

  it("ファイル（どのアプリで開いたか分からない）は最小化の対象にしない", () => {
    const p = buildPreflight(env(["doc"]), env([], [], null), tools, bindings);
    expect(p.minimize).toHaveLength(0);
  });

  it("場所が未設定のツールは開かず、一覧で知らせる", () => {
    const p = buildPreflight(null, env(["unbound"]), tools, bindings);
    expect(p.missing).toHaveLength(1);
    expect(p.open).toHaveLength(0);
  });

  it("何も開かない工程では事前確認を出さない", () => {
    expect(isPreflightEmpty(buildPreflight(null, env([], [], null), tools, bindings))).toBe(true);
  });
});

describe("ブラウザのページの開き方（別ウィンドウ／タブ）", () => {
  it("未設定なら、左右に並べるときは別ウィンドウ・それ以外はタブ", () => {
    expect(browserModeOf(env(["code"], [], "split"))).toBe("windows");
    expect(browserModeOf(env(["code"], [], "focus"))).toBe("tabs");
  });

  it("別ウィンドウなら、ページの数だけウィンドウを並べる（VS Code＋ページ2つ＝3つ）", () => {
    const p = buildPreflight(null, env(["code", "figma"], ["https://mdn.dev"], "split", { browser_mode: "windows" }), tools, bindings);
    expect(p.windowCount).toBe(3);
  });

  it("タブでまとめるなら、ブラウザは1ウィンドウ（VS Code＋ブラウザ＝2つ）", () => {
    const p = buildPreflight(null, env(["code", "figma"], ["https://mdn.dev"], "split", { browser_mode: "tabs" }), tools, bindings);
    expect(p.windowCount).toBe(2);
    expect(p.browserMode).toBe("tabs");
  });
});

describe("計画にないウィンドウの最小化", () => {
  const list = {
    browser: "chrome",
    windows: [
      { id: "1", process: "Code", title: "main.ts - VS Code" },
      { id: "2", process: "chrome", title: "YouTube" },
      { id: "3", process: "Slack", title: "Slack" },
      { id: "4", process: "explorer", title: "ダウンロード" },
    ],
  };

  it("計画のアプリは候補から外し、前から開いていた関係ないブラウザのウィンドウ（YouTube）は候補にする", () => {
    const p = buildPreflight(null, env(["code"], ["https://mdn.dev"], "split", { hide_others: true }), tools, bindings);
    expect(otherWindows(p, list).map((w) => w.process)).toEqual(["chrome", "Slack", "explorer"]);
  });

  it("開き直さずに使うブラウザのウィンドウは候補から外す", () => {
    const base = buildPreflight(null, env(["figma"], [], "focus", { hide_others: true }), tools, bindings);
    const p = applyInspection(base, { browser: "chrome", apps: [], urls: [{ key: "url:https://www.figma.com", window_id: "2", reason: "title" }], windows: list.windows });
    expect(otherWindows(p, list).map((w) => w.id)).toEqual(["1", "3", "4"]);
  });

  it("ページを開かない工程なら、ブラウザも候補になる", () => {
    const p = buildPreflight(null, env(["code"], [], "focus", { hide_others: true }), tools, bindings);
    expect(otherWindows(p, list).map((w) => w.process)).toEqual(["chrome", "Slack", "explorer"]);
  });

  it("「計画にないウィンドウを最小化」だけでも事前確認を出す", () => {
    expect(isPreflightEmpty(buildPreflight(null, env([], [], null, { hide_others: true }), tools, bindings))).toBe(false);
  });
});

describe("toApplyRequest：デスクトップ版への実行依頼", () => {
  it("アプリは登録パス、ページは URL、承認したウィンドウだけ最小化", () => {
    const p = buildPreflight(null, env(["code", "figma"], ["https://mdn.dev"], "split", { browser_mode: "windows", hide_others: true }), tools, bindings);
    const req = toApplyRequest(p, ["slack-window"]);
    expect(req.open).toEqual([{ kind: "app", label: "VS Code", path: "/apps/code", process_name: "Code" }]);
    expect(req.urls.map((u) => u.url)).toEqual(["https://www.figma.com", "https://mdn.dev"]);
    expect(req.browser_mode).toBe("windows");
    expect(req.layout).toBe("split");
    expect(req.minimize_window_ids).toEqual(["slack-window"]);
  });
});

describe("すでに開いているウィンドウ・タブ（開き直さない）", () => {
  const inspect = (apps: Record<string, string | null>, urls: Record<string, string | null>) => ({
    browser: "chrome",
    apps: Object.entries(apps).map(([key, window_id]) => ({ key, window_id })),
    urls: Object.entries(urls).map(([key, window_id]) => ({ key, window_id, reason: window_id ? ("opened-by-breakdown" as const) : null })),
    windows: [],
  });

  it("開いているアプリ・ページは「すでに開いているもの」に移し、ウィンドウを指定して使う", () => {
    const base = buildPreflight(null, env(["code", "figma"], ["https://mdn.dev"]), tools, bindings);
    const p = applyInspection(base, inspect({ "tool:code": "w-code" }, { "url:https://www.figma.com": "w-figma", "url:https://mdn.dev": null }));
    expect(p.keep.map((i) => [i.label, i.window_id])).toEqual([
      ["VS Code", "w-code"],
      ["Figma", "w-figma"],
    ]);
    expect(p.open.map((i) => i.label)).toEqual(["mdn.dev"]);
    const req = toApplyRequest(p);
    expect(req.open).toEqual([]); // VS Code は起動し直さない
    expect(req.urls).toEqual([
      { label: "Figma", url: "https://www.figma.com", window_id: "w-figma" },
      { label: "mdn.dev", url: "https://mdn.dev", window_id: null },
    ]);
    expect(req.arrange.find((a) => a.label === "VS Code")?.window_id).toBe("w-code");
  });

  it("前の工程にあったが閉じられたものは「開く」に戻す", () => {
    const base = buildPreflight(env(["code"]), env(["code"]), tools, bindings);
    expect(base.keep.map((i) => i.label)).toEqual(["VS Code"]);
    const p = applyInspection(base, inspect({ "tool:code": null }, {}));
    expect(p.open.map((i) => i.label)).toEqual(["VS Code"]);
  });

  it("調べる対象：アプリはプロセス名、ページは URL（登録サイトは名前でも照合）", () => {
    const req = inspectRequest(buildPreflight(null, env(["code", "figma"], ["https://mdn.dev"]), tools, bindings));
    expect(req.apps).toEqual([{ key: "tool:code", process_name: "Code" }]);
    expect(req.urls.map((u) => [u.label, u.site])).toEqual([
      ["Figma", true],
      ["mdn.dev", false],
    ]);
  });
});
