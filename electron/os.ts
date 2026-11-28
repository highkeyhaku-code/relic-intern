/**
 * OS 自動操作（フェーズ4）— メインプロセス側
 * ------------------------------------------------------------
 * 安全原則（企画書 6.2）
 *  - 実行するのは、画面で一覧を見せて承認を得たものだけ（このモジュールは承認後に呼ばれる）
 *  - 後片付けは「最小化」だけ。アプリの終了・ウィンドウを閉じる操作は実装しない
 *  - 開けるのはユーザーが登録したツール（パス）と http(s) の URL だけ
 *
 * ウィンドウ操作の方法
 *  - Windows：PowerShell から user32.dll（標準搭載）を呼ぶ。追加インストール不要
 *  - macOS  ：AppleScript（System Events）。初回は「アクセシビリティ」の許可が必要
 *  - Linux  ：wmctrl（入っていなければ整列・最小化はスキップ）
 *
 * BREAKDOWN_OS_DRYRUN=1 のときは何も実行せず、実行予定だけを記録する（テスト用）
 * ------------------------------------------------------------
 */
import { app, dialog, screen, shell, type BrowserWindow } from "electron";
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/* ============================== 型 ============================== */

export interface ToolBinding {
  path: string;
  process_name: string | null;
}

export interface OpenItem {
  /** app / file / folder：登録ツール（パス） / url：ブラウザで開く */
  kind: "app" | "file" | "folder" | "url";
  label: string;
  path?: string;
  url?: string;
  process_name?: string | null;
}

export interface MinimizeItem {
  label: string;
  process_name?: string | null;
  /** 既定のブラウザ（URL・サイトを開いていたもの） */
  browser?: boolean;
}

export interface ApplyRequest {
  open: OpenItem[];
  /** 整列の対象（開いたもの＋すでに開いていて引き続き使うもの）。並べる順番 */
  arrange: { label: string; process_name?: string | null; browser?: boolean }[];
  layout: "none" | "split" | "focus";
  minimize: MinimizeItem[];
}

export interface ActionResult {
  action: "open" | "arrange" | "minimize";
  label: string;
  ok: boolean;
  message?: string;
}

export interface DetectedApp {
  name: string;
  path: string;
  process_name: string | null;
}

const DRY_RUN = process.env.BREAKDOWN_OS_DRYRUN === "1";
export const dryRunLog: { action: string; detail: unknown }[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ============================== 2層目：このPCでの実行設定 ============================== */

const bindingsFile = () => path.join(app.getPath("userData"), "tool-bindings.json");

export function loadBindings(): Record<string, ToolBinding> {
  try {
    return JSON.parse(fs.readFileSync(bindingsFile(), "utf8")) as Record<string, ToolBinding>;
  } catch {
    return {};
  }
}

export function setBinding(toolId: string, binding: ToolBinding | null) {
  const all = loadBindings();
  if (binding) all[toolId] = { path: String(binding.path), process_name: binding.process_name ? String(binding.process_name) : null };
  else delete all[toolId];
  fs.mkdirSync(path.dirname(bindingsFile()), { recursive: true });
  fs.writeFileSync(bindingsFile(), JSON.stringify(all, null, 2));
  return all;
}

/* ============================== インストール済みアプリの検出（初回セットアップ用） ============================== */

const SKIP = /uninstall|アンインストール|readme|help|ヘルプ|website|license|ライセンス|documentation|release notes|修復|repair/i;

function walk(dir: string, depth: number, out: string[], match: (f: string) => boolean) {
  if (depth < 0) return;
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (match(e.name)) out.push(full);
    else if (e.isDirectory()) walk(full, depth - 1, out, match);
  }
}

export function scanInstalledApps(): DetectedApp[] {
  // テスト用：ドライラン中に限り、決まったアプリ一覧を返す（OSに関係なく同じテストを動かすため）
  if (DRY_RUN && process.env.BREAKDOWN_FAKE_APPS) {
    try {
      return JSON.parse(process.env.BREAKDOWN_FAKE_APPS) as DetectedApp[];
    } catch {
      return [];
    }
  }
  const found: DetectedApp[] = [];
  if (process.platform === "win32") {
    const dirs = [
      path.join(process.env.ProgramData ?? "C:\\ProgramData", "Microsoft", "Windows", "Start Menu", "Programs"),
      path.join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs"),
    ];
    const links: string[] = [];
    for (const d of dirs) walk(d, 3, links, (f) => f.toLowerCase().endsWith(".lnk"));
    for (const lnk of links) {
      const name = path.basename(lnk, ".lnk");
      if (SKIP.test(name)) continue;
      try {
        const target = shell.readShortcutLink(lnk).target;
        if (!target.toLowerCase().endsWith(".exe")) continue;
        found.push({ name, path: lnk, process_name: path.basename(target, path.extname(target)) });
      } catch {
        /* 読めないショートカットは飛ばす */
      }
    }
  } else if (process.platform === "darwin") {
    const apps: string[] = [];
    for (const d of ["/Applications", "/Applications/Utilities", "/System/Applications", path.join(app.getPath("home"), "Applications")]) {
      walk(d, 0, apps, (f) => f.endsWith(".app"));
    }
    for (const a of apps) found.push({ name: path.basename(a, ".app"), path: a, process_name: path.basename(a, ".app") });
  } else {
    const files: string[] = [];
    for (const d of ["/usr/share/applications", path.join(app.getPath("home"), ".local/share/applications"), "/var/lib/snapd/desktop/applications"]) {
      walk(d, 0, files, (f) => f.endsWith(".desktop"));
    }
    for (const f of files) {
      try {
        const text = fs.readFileSync(f, "utf8");
        if (/^NoDisplay=true/m.test(text) || !/^Type=Application/m.test(text)) continue;
        const name = text.match(/^Name\[ja\]=(.+)$/m)?.[1] ?? text.match(/^Name=(.+)$/m)?.[1];
        const exec = text.match(/^Exec=(.+)$/m)?.[1];
        if (!name || !exec || SKIP.test(name)) continue;
        const bin = exec.replace(/^env\s+\S+=\S+\s+/, "").split(/\s+/)[0];
        found.push({ name, path: f, process_name: path.basename(bin) });
      } catch {
        /* 読めないファイルは飛ばす */
      }
    }
  }
  // 同じ名前は1つに、名前順
  const unique = new Map<string, DetectedApp>();
  for (const a of found) if (!unique.has(a.name)) unique.set(a.name, a);
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name, "ja"));
}

/** ファイル選択ダイアログでツールの場所を選ぶ */
export async function pickPath(win: BrowserWindow | null, kind: "app" | "file" | "folder"): Promise<DetectedApp | null> {
  const options: Electron.OpenDialogOptions =
    kind === "folder"
      ? { title: "フォルダを選択", properties: ["openDirectory"] }
      : kind === "file"
        ? { title: "ファイルを選択", properties: ["openFile"] }
        : {
            title: "アプリを選択",
            properties: ["openFile"],
            filters: process.platform === "win32" ? [{ name: "アプリ・ショートカット", extensions: ["exe", "lnk"] }] : process.platform === "darwin" ? [{ name: "アプリ", extensions: ["app"] }] : [],
          };
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  const p = result.filePaths[0];
  if (result.canceled || !p) return null;
  const ext = path.extname(p);
  let processName: string | null = null;
  if (kind === "app") {
    if (process.platform === "win32" && ext.toLowerCase() === ".lnk") {
      try {
        const target = shell.readShortcutLink(p).target;
        processName = path.basename(target, path.extname(target));
      } catch {
        processName = null;
      }
    } else {
      processName = path.basename(p, ext);
    }
  }
  return { name: path.basename(p, ext), path: p, process_name: processName };
}

/* ============================== 開く ============================== */

async function openItem(item: OpenItem): Promise<ActionResult> {
  const base = { action: "open" as const, label: item.label };
  if (item.kind === "url") {
    if (!item.url || !/^https?:\/\//i.test(item.url)) return { ...base, ok: false, message: "http(s) の URL だけ開けます" };
    if (DRY_RUN) return log("open-url", item.url, base);
    await shell.openExternal(item.url);
    return { ...base, ok: true };
  }
  if (!item.path) return { ...base, ok: false, message: "このPCでの場所が設定されていません" };
  if (!fs.existsSync(item.path)) return { ...base, ok: false, message: "ファイルが見つかりません（移動・削除された可能性があります）" };
  if (DRY_RUN) return log("open-path", item.path, base);
  // Linux の .desktop は gtk-launch で起動（なければ既定の方法）
  if (process.platform === "linux" && item.path.endsWith(".desktop")) {
    const ok = await new Promise<boolean>((resolve) => {
      const child = spawn("gtk-launch", [path.basename(item.path!, ".desktop")], { detached: true, stdio: "ignore" });
      child.on("error", () => resolve(false));
      child.on("spawn", () => {
        child.unref();
        resolve(true);
      });
    });
    if (ok) return { ...base, ok: true };
  }
  const error = await shell.openPath(item.path);
  return error ? { ...base, ok: false, message: error } : { ...base, ok: true };
}

function log(action: string, detail: unknown, base: { action: ActionResult["action"]; label: string }): ActionResult {
  dryRunLog.push({ action, detail });
  return { ...base, ok: true, message: "（ドライラン：実行していません）" };
}

/* ============================== 既定のブラウザ ============================== */

const run = (cmd: string, args: string[], input?: string) =>
  new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    const child = execFile(cmd, args, { windowsHide: true, timeout: 30000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) =>
      resolve({ code: !err ? 0 : typeof (err as { code?: unknown }).code === "number" ? ((err as { code: number }).code || 1) : 1, stdout: String(stdout ?? ""), stderr: String(stderr ?? "") })
    );
    if (input) child.stdin?.end(input);
  });

let browserCache: string | null = null;
async function defaultBrowserProcess(): Promise<string> {
  if (browserCache) return browserCache;
  if (process.platform === "win32") {
    const r = await run("reg", ["query", "HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice", "/v", "ProgId"]);
    const progId = r.stdout.match(/ProgId\s+REG_SZ\s+(\S+)/)?.[1] ?? "";
    const map: [RegExp, string][] = [
      [/^ChromeHTML/i, "chrome"],
      [/^MSEdgeHTM/i, "msedge"],
      [/^FirefoxURL/i, "firefox"],
      [/^BraveHTML/i, "brave"],
      [/^Opera/i, "opera"],
      [/^VivaldiHTM/i, "vivaldi"],
    ];
    browserCache = map.find(([re]) => re.test(progId))?.[1] ?? "msedge";
  } else if (process.platform === "darwin") {
    const candidates = ["Google Chrome", "Safari", "Microsoft Edge", "Firefox", "Arc", "Brave Browser"];
    for (const c of candidates) {
      if ((await run("pgrep", ["-x", c])).code === 0) return (browserCache = c);
    }
    browserCache = "Safari";
  } else {
    const r = await run("xdg-settings", ["get", "default-web-browser"]);
    const desktop = r.stdout.trim().replace(/\.desktop$/, "");
    browserCache = /chrom/i.test(desktop) ? "chrome" : /firefox/i.test(desktop) ? "firefox" : desktop || "firefox";
  }
  return browserCache;
}

/* ============================== ウィンドウ操作（OSごと） ============================== */

interface WindowOp {
  action: "move" | "minimize" | "list";
  process: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}
interface WindowOpResult {
  process: string;
  action: string;
  ok: boolean;
  message?: string;
  titles?: string[];
}

/** Windows：user32.dll を PowerShell から呼ぶ（-EncodedCommand で日本語も安全に渡す） */
const WIN_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$req = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('__REQ__')) | ConvertFrom-Json
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class BdWin {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  public static List<IntPtr> Find(uint[] pids) {
    var set = new HashSet<uint>(pids);
    var list = new List<IntPtr>();
    EnumWindows((h, l) => {
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      if (set.Contains(pid) && IsWindowVisible(h) && GetWindowTextLength(h) > 0 && GetWindow(h, 4) == IntPtr.Zero) list.Add(h);
      return true;
    }, IntPtr.Zero);
    return list;
  }
  public static string Title(IntPtr h) { var sb = new StringBuilder(512); GetWindowText(h, sb, 512); return sb.ToString(); }
}
"@
function Find-Windows([string]$name) {
  $procs = @(Get-Process -Name $name -ErrorAction SilentlyContinue)
  if ($procs.Count -eq 0) { return ,@() }
  $pids = [uint32[]]@($procs | ForEach-Object { [uint32]$_.Id })
  return ,@([BdWin]::Find($pids))
}
$results = New-Object System.Collections.ArrayList
foreach ($op in $req.ops) {
  $wins = Find-Windows $op.process
  # 起動直後はウィンドウがまだないので、整列は少し待つ
  if ($op.action -eq 'move') {
    $deadline = (Get-Date).AddMilliseconds([int]$req.wait_ms)
    while ($wins.Count -eq 0 -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 400; $wins = Find-Windows $op.process }
  }
  if ($wins.Count -eq 0) { [void]$results.Add(@{ process = $op.process; action = $op.action; ok = $false; message = 'window-not-found' }); continue }
  if ($op.action -eq 'minimize') {
    foreach ($w in $wins) { [void][BdWin]::ShowWindow($w, 7) }   # SW_SHOWMINNOACTIVE（閉じない・最小化だけ）
    [void]$results.Add(@{ process = $op.process; action = 'minimize'; ok = $true })
  } elseif ($op.action -eq 'move') {
    $w = $wins[0]
    [void][BdWin]::ShowWindow($w, 9)                               # SW_RESTORE（最大化を解除）
    [void][BdWin]::SetWindowPos($w, [IntPtr]::Zero, [int]$op.x, [int]$op.y, [int]$op.w, [int]$op.h, 0x0044)
    [void]$results.Add(@{ process = $op.process; action = 'move'; ok = $true })
  } else {
    $titles = @($wins | ForEach-Object { [BdWin]::Title($_) })
    [void]$results.Add(@{ process = $op.process; action = 'list'; ok = $true; titles = $titles })
  }
}
ConvertTo-Json -InputObject @($results) -Compress -Depth 5
`;

async function windowOpsWin32(ops: WindowOp[], waitMs: number): Promise<WindowOpResult[]> {
  const req = Buffer.from(JSON.stringify({ ops, wait_ms: waitMs }), "utf8").toString("base64");
  const script = WIN_SCRIPT.replace("__REQ__", req);
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  const r = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded]);
  try {
    const parsed = JSON.parse(r.stdout.trim() || "[]");
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return ops.map((o) => ({ process: o.process, action: o.action, ok: false, message: (r.stderr || r.stdout || "PowerShell の実行に失敗しました").slice(0, 200) }));
  }
}

/** macOS：System Events（アクセシビリティの許可が必要） */
async function windowOpsDarwin(ops: WindowOp[], waitMs: number): Promise<WindowOpResult[]> {
  const results: WindowOpResult[] = [];
  const q = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  for (const op of ops) {
    const proc = q(op.process);
    let script = "";
    if (op.action === "move") {
      script = `tell application "System Events"
  set t to (current date) + ${Math.ceil(waitMs / 1000)}
  repeat until (exists process ${proc}) and ((count of windows of process ${proc}) > 0)
    if (current date) > t then return "window-not-found"
    delay 0.4
  end repeat
  tell process ${proc}
    set value of attribute "AXMinimized" of window 1 to false
    set position of window 1 to {${op.x}, ${op.y}}
    set size of window 1 to {${op.w}, ${op.h}}
  end tell
end tell
return "ok"`;
    } else if (op.action === "minimize") {
      script = `tell application "System Events"
  if not (exists process ${proc}) then return "window-not-found"
  tell process ${proc} to set value of attribute "AXMinimized" of every window to true
end tell
return "ok"`;
    } else {
      script = `tell application "System Events"
  if not (exists process ${proc}) then return ""
  return name of every window of process ${proc}
end tell`;
    }
    const r = await run("osascript", ["-e", script]);
    const out = r.stdout.trim();
    if (r.code !== 0) {
      const denied = /-1719|-25211|not allowed assistive|補助アクセス/i.test(r.stderr);
      results.push({ process: op.process, action: op.action, ok: false, message: denied ? "accessibility-denied" : r.stderr.trim().slice(0, 200) });
    } else if (out === "window-not-found") {
      results.push({ process: op.process, action: op.action, ok: false, message: "window-not-found" });
    } else {
      results.push({ process: op.process, action: op.action, ok: true, titles: op.action === "list" ? out.split(", ").filter(Boolean) : undefined });
    }
  }
  return results;
}

/** Linux：wmctrl（WM_CLASS またはプロセス名で照合） */
async function windowOpsLinux(ops: WindowOp[], waitMs: number): Promise<WindowOpResult[]> {
  const list = async () => {
    const r = await run("wmctrl", ["-lpx"]);
    if (r.code !== 0) return null;
    return r.stdout
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [id, , pid, wmClass, , ...title] = line.split(/\s+/);
        let comm = "";
        try {
          comm = fs.readFileSync(`/proc/${pid}/comm`, "utf8").trim();
        } catch {
          /* 別ユーザーのプロセスなど */
        }
        return { id, wmClass: wmClass.toLowerCase(), comm: comm.toLowerCase(), title: title.join(" ") };
      });
  };
  const match = (w: { wmClass: string; comm: string }, p: string) => {
    const k = p.toLowerCase();
    return w.comm === k || w.wmClass.split(".").includes(k);
  };
  let windows = await list();
  if (!windows) return ops.map((o) => ({ process: o.process, action: o.action, ok: false, message: "wmctrl-not-installed" }));
  const results: WindowOpResult[] = [];
  for (const op of ops) {
    let found = windows.filter((w) => match(w, op.process));
    if (op.action === "move") {
      const deadline = Date.now() + waitMs;
      while (found.length === 0 && Date.now() < deadline) {
        await sleep(400);
        windows = (await list()) ?? [];
        found = windows.filter((w) => match(w, op.process));
      }
    }
    if (found.length === 0) {
      results.push({ process: op.process, action: op.action, ok: false, message: "window-not-found" });
      continue;
    }
    if (op.action === "move") {
      await run("wmctrl", ["-i", "-r", found[0].id, "-b", "remove,maximized_vert,maximized_horz"]);
      await run("wmctrl", ["-i", "-r", found[0].id, "-e", `0,${op.x},${op.y},${op.w},${op.h}`]);
    } else if (op.action === "minimize") {
      for (const w of found) {
        const r = await run("xdotool", ["windowminimize", w.id]);
        if (r.code !== 0) await run("wmctrl", ["-i", "-r", w.id, "-b", "add,hidden"]);
      }
    }
    results.push({ process: op.process, action: op.action, ok: true, titles: op.action === "list" ? found.map((w) => w.title) : undefined });
  }
  return results;
}

async function windowOps(ops: WindowOp[], waitMs = 0): Promise<WindowOpResult[]> {
  if (ops.length === 0) return [];
  if (DRY_RUN) {
    dryRunLog.push({ action: "window-ops", detail: ops });
    return ops.map((o) => ({ process: o.process, action: o.action, ok: true, message: "（ドライラン：実行していません）" }));
  }
  if (process.platform === "win32") return windowOpsWin32(ops, waitMs);
  if (process.platform === "darwin") return windowOpsDarwin(ops, waitMs);
  return windowOpsLinux(ops, waitMs);
}

const MESSAGES: Record<string, string> = {
  "window-not-found": "ウィンドウが見つかりませんでした（起動に時間がかかっているか、プロセス名が違う可能性があります）",
  "accessibility-denied": "macOS の「システム設定 → プライバシーとセキュリティ → アクセシビリティ」で Breakdown を許可してください",
  "wmctrl-not-installed": "ウィンドウの整列には wmctrl が必要です（sudo apt install wmctrl）",
};
const explain = (m?: string) => (m ? (MESSAGES[m] ?? m) : undefined);

/* ============================== レイアウト計算 ============================== */

type Rect = { x: number; y: number; width: number; height: number };

/** 画面（作業領域）をレイアウトに合わせて分割 */
export function layoutRects(area: Rect, layout: ApplyRequest["layout"], count: number): Rect[] {
  if (layout === "none" || count === 0) return [];
  if (layout === "focus" || count === 1) return [area];
  const half = Math.floor(area.width / 2);
  const rects: Rect[] = [{ x: area.x, y: area.y, width: half, height: area.height }];
  const rest = Math.min(count - 1, 3); // 右側は最大3つまで縦に分割
  const h = Math.floor(area.height / rest);
  for (let i = 0; i < rest; i++) rects.push({ x: area.x + half, y: area.y + i * h, width: area.width - half, height: i === rest - 1 ? area.height - h * i : h });
  return rects;
}

/** Windows はウィンドウ座標が物理ピクセルなので、拡大率を反映する */
function toNative(r: Rect): Rect {
  return process.platform === "win32" ? screen.dipToScreenRect(null, r) : r;
}

/* ============================== 承認後の実行 ============================== */

export async function applyEnvironment(req: ApplyRequest): Promise<ActionResult[]> {
  const results: ActionResult[] = [];
  const browser = await defaultBrowserProcess();
  const own = path.basename(process.execPath, path.extname(process.execPath)).toLowerCase();
  const procOf = (x: { process_name?: string | null; browser?: boolean }) => (x.browser ? browser : x.process_name ?? null);

  // 1) 不要になったウィンドウを最小化（閉じない）。Breakdown 自身と、これから使うものは除外
  const keep = new Set(req.arrange.map(procOf).filter(Boolean).map((p) => p!.toLowerCase()));
  const minimizeTargets = req.minimize
    .map((m) => ({ label: m.label, process: procOf(m) }))
    .filter((m): m is { label: string; process: string } => !!m.process && !keep.has(m.process.toLowerCase()) && m.process.toLowerCase() !== own);
  const minResults = await windowOps(minimizeTargets.map((m) => ({ action: "minimize", process: m.process })));
  minimizeTargets.forEach((m, i) =>
    results.push({ action: "minimize", label: m.label, ok: minResults[i]?.ok ?? false, message: explain(minResults[i]?.message) })
  );

  // 2) 開く（ツールはパス、URL は既定のブラウザ）
  for (const item of req.open) results.push(await openItem(item));

  // 3) 整列（起動を待ちながら）
  if (req.layout !== "none") {
    const seen = new Set<string>();
    const targets = req.arrange
      .map((a) => ({ label: a.browser ? "ブラウザ" : a.label, process: procOf(a) }))
      .filter((t): t is { label: string; process: string } => {
        if (!t.process || seen.has(t.process.toLowerCase())) return false;
        seen.add(t.process.toLowerCase());
        return true;
      });
    const area = screen.getPrimaryDisplay().workArea;
    const rects = layoutRects(area, req.layout, targets.length);
    const ops: WindowOp[] = targets.slice(0, rects.length).map((t, i) => {
      const r = toNative(rects[i]);
      return { action: "move", process: t.process, x: r.x, y: r.y, w: r.width, h: r.height };
    });
    const moveResults = await windowOps(ops, req.open.length ? 10000 : 1500);
    ops.forEach((_, i) => results.push({ action: "arrange", label: targets[i].label, ok: moveResults[i]?.ok ?? false, message: explain(moveResults[i]?.message) }));
  }
  return results;
}

/** 診断：登録ツールのウィンドウが見つかるか（ツール画面の「テスト」） */
export async function diagnose(items: { label: string; process_name?: string | null; browser?: boolean }[]) {
  const browser = await defaultBrowserProcess();
  const targets = items.map((i) => ({ label: i.label, process: i.browser ? browser : i.process_name ?? "" })).filter((t) => t.process);
  const res = await windowOps(targets.map((t) => ({ action: "list", process: t.process })));
  return {
    platform: process.platform,
    browser,
    items: targets.map((t, i) => ({ label: t.label, process: t.process, ok: res[i]?.ok ?? false, titles: res[i]?.titles ?? [], message: explain(res[i]?.message) })),
  };
}
