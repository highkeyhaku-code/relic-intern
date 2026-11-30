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
import { layoutRects } from "./layout";
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/* ============================== 型 ============================== */

export interface ToolBinding {
  path: string;
  process_name: string | null;
}

export interface OpenItem {
  /** 登録ツール（パス）。URL は urls で渡す */
  kind: "app" | "file" | "folder";
  label: string;
  path: string;
  process_name?: string | null;
}

export interface ApplyRequest {
  /** 開く登録ツール */
  open: OpenItem[];
  /** ブラウザで開くページ。window_id があれば開き直さず、そのウィンドウを使う */
  urls: { label: string; url: string; window_id?: string | null }[];
  /** windows：1ページ＝1ウィンドウで並べる / tabs：1つのウィンドウにタブでまとめる */
  browser_mode: "windows" | "tabs";
  /** 並べる対象（この順に配置）。browser はブラウザのウィンドウ（今開いたもの、なければ既存の最前面） */
  arrange: { label: string; process_name?: string | null; browser?: boolean; window_id?: string | null }[];
  layout: "none" | "split" | "focus";
  /** 前の工程だけで使ったもの（プロセス単位で最小化） */
  minimize: { label: string; process_name?: string | null; browser?: boolean }[];
  /** 計画にないウィンドウのうち、事前確認で承認されたもの（ウィンドウ単位で最小化） */
  minimize_window_ids: string[];
}

export interface ActionResult {
  action: "open" | "arrange" | "minimize";
  label: string;
  ok: boolean;
  message?: string;
}

export interface WinInfo {
  id: string;
  pid: number;
  process: string;
  title: string;
  minimized?: boolean;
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

/* ============================== ウィンドウ操作（OSごとのアダプター） ============================== */

type Rect = { x: number; y: number; width: number; height: number };

interface WindowAdapter {
  /** 画面に出ているウィンドウ（前面から順。自分自身＝Breakdown は除く） */
  list(): Promise<WinInfo[]>;
  /** 見た目の位置・大きさを rect に合わせる（rect は DIP。物理ピクセルへの変換はアダプター側） */
  move(win: WinInfo, rect: Rect): Promise<boolean>;
  /** 最小化（閉じない） */
  minimize(win: WinInfo): Promise<boolean>;
  /** 最小化を元に戻して表示する */
  restore(win: WinInfo): Promise<boolean>;
}

const sameProc = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/* ---------- Windows：常駐させた PowerShell から user32.dll を呼ぶ ---------- */

const WIN_HELPER = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class BdWin {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int idx);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr ctx);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);
  [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] static extern int DwmGetCloaked(IntPtr h, int attr, out int v, int size);
  // 拡大率（125% など）を考慮して物理ピクセルで扱う
  static void Aware() { try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { } }
  public static List<IntPtr> List() {
    Aware();
    var list = new List<IntPtr>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h) || GetWindowTextLength(h) == 0 || GetWindow(h, 4) != IntPtr.Zero) return true;
      if ((GetWindowLong(h, -20) & 0x80) != 0) return true;
      int cloaked;
      if (DwmGetCloaked(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      var cls = new StringBuilder(256);
      GetClassName(h, cls, 256);
      var c = cls.ToString();
      if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd") return true;
      list.Add(h);
      return true;
    }, IntPtr.Zero);
    return list;
  }
  public static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
  public static string Title(IntPtr h) { var sb = new StringBuilder(512); GetWindowText(h, sb, 512); return sb.ToString(); }
  public static bool Minimized(IntPtr h) { return IsIconic(h); }
  public static bool Move(IntPtr h, int x, int y, int w, int ht) {
    Aware();
    ShowWindow(h, 9);
    if (!SetWindowPos(h, IntPtr.Zero, x, y, w, ht, 0x0004 | 0x0040)) return false;
    // Windows 10/11 の見えない縁の分を補正して、見た目を rect にぴったり合わせる
    RECT wr, fr;
    if (GetWindowRect(h, out wr) && DwmGetWindowAttribute(h, 9, out fr, Marshal.SizeOf(typeof(RECT))) == 0) {
      int l = fr.Left - wr.Left, t = fr.Top - wr.Top, r = wr.Right - fr.Right, b = wr.Bottom - fr.Bottom;
      if (l != 0 || t != 0 || r != 0 || b != 0) SetWindowPos(h, IntPtr.Zero, x - l, y - t, w + l + r, ht + t + b, 0x0004 | 0x0040);
    }
    return true;
  }
  public static bool Minimize(IntPtr h) { return ShowWindow(h, 7); }
  public static bool Restore(IntPtr h) { return ShowWindow(h, 9); }
}
"@
function Send($obj) { [Console]::Out.WriteLine((ConvertTo-Json -InputObject $obj -Compress -Depth 6)); [Console]::Out.Flush() }
Send @{ ready = $true }
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $req = $null
  try {
    $req = $line | ConvertFrom-Json
    if ($req.op -eq 'list') {
      $names = @{}
      foreach ($p in Get-Process) { $names[[uint32]$p.Id] = $p.ProcessName }
      $wins = New-Object System.Collections.ArrayList
      foreach ($h in [BdWin]::List()) {
        $wp = [BdWin]::Pid($h)
        [void]$wins.Add(@{ id = [string]$h.ToInt64(); pid = [int]$wp; process = [string]$names[$wp]; title = [BdWin]::Title($h); minimized = [BdWin]::Minimized($h) })
      }
      Send @{ rid = $req.rid; ok = $true; windows = @($wins) }
    } elseif ($req.op -eq 'move') {
      $ok = [BdWin]::Move([IntPtr][long]$req.id, [int]$req.x, [int]$req.y, [int]$req.w, [int]$req.h)
      Send @{ rid = $req.rid; ok = $ok }
    } elseif ($req.op -eq 'minimize') {
      [void][BdWin]::Minimize([IntPtr][long]$req.id)
      Send @{ rid = $req.rid; ok = $true }
    } elseif ($req.op -eq 'restore') {
      [void][BdWin]::Restore([IntPtr][long]$req.id)
      Send @{ rid = $req.rid; ok = $true }
    } else {
      Send @{ rid = $req.rid; ok = $false; error = 'unknown-op' }
    }
  } catch {
    Send @{ rid = $(if ($req) { $req.rid } else { $null }); ok = $false; error = $_.Exception.Message }
  }
}
`;

class WinHelper {
  private proc: ReturnType<typeof spawn> | null = null;
  private buf = "";
  private rid = 0;
  private pending = new Map<number, (v: Record<string, unknown>) => void>();
  private ready: Promise<void> | null = null;

  private start() {
    const encoded = Buffer.from(WIN_HELPER, "utf16le").toString("base64");
    const proc = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded], { windowsHide: true });
    this.proc = proc;
    this.ready = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("ウィンドウ操作の準備に時間がかかりすぎました")), 20000);
      proc.stdout!.on("data", (chunk: Buffer) => {
        this.buf += chunk.toString("utf8");
        let i: number;
        while ((i = this.buf.indexOf("\n")) >= 0) {
          const line = this.buf.slice(0, i).trim();
          this.buf = this.buf.slice(i + 1);
          if (!line) continue;
          try {
            const msg = JSON.parse(line) as Record<string, unknown>;
            if (msg.ready) {
              clearTimeout(timer);
              resolve();
            } else if (typeof msg.rid === "number") {
              this.pending.get(msg.rid)?.(msg);
              this.pending.delete(msg.rid);
            }
          } catch {
            /* PowerShell の警告などは無視 */
          }
        }
      });
      proc.on("exit", () => {
        clearTimeout(timer);
        reject(new Error("PowerShell が終了しました"));
        for (const r of this.pending.values()) r({ ok: false, error: "helper-exited" });
        this.pending.clear();
        this.proc = null;
        this.ready = null;
      });
      proc.on("error", (e) => {
        clearTimeout(timer);
        reject(e);
      });
    });
  }

  async call(op: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    if (!this.proc) this.start();
    await this.ready;
    const rid = ++this.rid;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(rid);
        resolve({ ok: false, error: "timeout" });
      }, 15000);
      this.pending.set(rid, (v) => {
        clearTimeout(timer);
        resolve(v);
      });
      this.proc!.stdin!.write(JSON.stringify({ rid, op, ...args }) + "\n");
    });
  }

  stop() {
    this.proc?.stdin?.end();
    this.proc?.kill();
    this.proc = null;
  }
}

const winHelper = new WinHelper();

const windowsAdapter: WindowAdapter = {
  async list() {
    const r = await winHelper.call("list");
    const wins = (r.windows as WinInfo[] | undefined) ?? [];
    return wins.filter((w) => w.pid !== process.pid);
  },
  async move(win, rect) {
    const p = screen.dipToScreenRect(null, rect); // 拡大率を反映した物理ピクセル
    return !!(await winHelper.call("move", { id: win.id, x: p.x, y: p.y, w: p.width, h: p.height })).ok;
  },
  async minimize(win) {
    return !!(await winHelper.call("minimize", { id: win.id })).ok;
  },
  async restore(win) {
    return !!(await winHelper.call("restore", { id: win.id })).ok;
  },
};

/* ---------- macOS：System Events（アクセシビリティの許可が必要） ---------- */

const q = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const macAdapter: WindowAdapter = {
  async list() {
    const own = app.getName();
    const script = `set out to ""
tell application "System Events"
  repeat with p in (every process whose visible is true and background only is false)
    set pn to name of p
    set i to 0
    repeat with w in (windows of p)
      set i to i + 1
      set out to out & pn & tab & i & tab & (name of w as text) & linefeed
    end repeat
  end repeat
end tell
return out`;
    const r = await run("osascript", ["-e", script]);
    if (r.code !== 0) throw new Error(/-1719|-25211|assistive/i.test(r.stderr) ? "accessibility-denied" : r.stderr.trim());
    return r.stdout
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [proc, idx, ...title] = line.split("\t");
        return { id: `${proc}\t${idx}`, pid: 0, process: proc, title: title.join("\t") };
      })
      .filter((w) => w.process !== own && w.process !== "Electron");
  },
  async move(win, rect) {
    const [proc, idx] = win.id.split("\t");
    const r = await run("osascript", [
      "-e",
      `tell application "System Events" to tell process ${q(proc)}
  set value of attribute "AXMinimized" of window ${idx} to false
  set position of window ${idx} to {${Math.round(rect.x)}, ${Math.round(rect.y)}}
  set size of window ${idx} to {${Math.round(rect.width)}, ${Math.round(rect.height)}}
end tell`,
    ]);
    return r.code === 0;
  },
  async minimize(win) {
    const [proc, idx] = win.id.split("\t");
    const r = await run("osascript", ["-e", `tell application "System Events" to tell process ${q(proc)} to set value of attribute "AXMinimized" of window ${idx} to true`]);
    return r.code === 0;
  },
  async restore(win) {
    const [proc, idx] = win.id.split("\t");
    const r = await run("osascript", ["-e", `tell application "System Events" to tell process ${q(proc)} to set value of attribute "AXMinimized" of window ${idx} to false`]);
    return r.code === 0;
  },
};

/* ---------- Linux：wmctrl ---------- */

const linuxAdapter: WindowAdapter = {
  async list() {
    const r = await run("wmctrl", ["-lpx"]);
    if (r.code !== 0) throw new Error("wmctrl-not-installed");
    return r.stdout
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [id, , pid, wmClass, , ...title] = line.split(/\s+/);
        let proc = (wmClass ?? "").split(".")[0];
        try {
          proc = fs.readFileSync(`/proc/${pid}/comm`, "utf8").trim() || proc;
        } catch {
          /* 別ユーザーのプロセスなど */
        }
        return { id, pid: Number(pid), process: proc, title: title.join(" ") };
      })
      .filter((w) => w.pid !== process.pid);
  },
  async move(win, rect) {
    await run("wmctrl", ["-i", "-r", win.id, "-b", "remove,maximized_vert,maximized_horz"]);
    const r = await run("wmctrl", ["-i", "-r", win.id, "-e", `0,${Math.round(rect.x)},${Math.round(rect.y)},${Math.round(rect.width)},${Math.round(rect.height)}`]);
    return r.code === 0;
  },
  async minimize(win) {
    const r = await run("xdotool", ["windowminimize", win.id]);
    if (r.code === 0) return true;
    return (await run("wmctrl", ["-i", "-r", win.id, "-b", "add,hidden"])).code === 0;
  },
  async restore(win) {
    return (await run("wmctrl", ["-i", "-a", win.id])).code === 0;
  },
};

/* ---------- ドライラン：OS を触らず、仮想のウィンドウで動きを記録（テスト用） ---------- */

class FakeWindowManager implements WindowAdapter {
  windows: WinInfo[] = [];
  private seq = 0;
  constructor() {
    try {
      const preset = JSON.parse(process.env.BREAKDOWN_FAKE_WINDOWS ?? "[]") as { process: string; title: string }[];
      for (const w of preset) this.add(w.process, w.title);
    } catch {
      /* なし */
    }
  }
  add(processName: string, title: string) {
    const win = { id: `fake-${++this.seq}`, pid: 10000 + this.seq, process: processName, title, minimized: false };
    this.windows.unshift(win); // 開いたものが最前面
    return win;
  }
  async list() {
    return this.windows.map((w) => ({ ...w }));
  }
  async move(win: WinInfo, rect: Rect) {
    dryRunLog.push({ action: "move", detail: { id: win.id, process: win.process, rect } });
    return true;
  }
  async minimize(win: WinInfo) {
    dryRunLog.push({ action: "minimize", detail: { id: win.id, process: win.process } });
    const w = this.windows.find((x) => x.id === win.id);
    if (w) w.minimized = true;
    return true;
  }
  async restore(win: WinInfo) {
    dryRunLog.push({ action: "restore", detail: { id: win.id, process: win.process } });
    const w = this.windows.find((x) => x.id === win.id);
    if (w) w.minimized = false;
    return true;
  }
}
let fakeWM: FakeWindowManager | null = null;

function adapter(): WindowAdapter {
  if (DRY_RUN) return (fakeWM ??= new FakeWindowManager());
  if (process.platform === "win32") return windowsAdapter;
  if (process.platform === "darwin") return macAdapter;
  return linuxAdapter;
}

export function shutdownOs() {
  winHelper.stop();
}

/* ============================== 開く ============================== */

async function openItem(item: OpenItem): Promise<ActionResult> {
  const base = { action: "open" as const, label: item.label };
  if (!item.path) return { ...base, ok: false, message: "このPCでの場所が設定されていません" };
  if (!fs.existsSync(item.path)) return { ...base, ok: false, message: "ファイルが見つかりません（移動・削除された可能性があります）" };
  if (DRY_RUN) {
    dryRunLog.push({ action: "open-path", detail: item.path });
    if (item.kind === "app") fakeWM!.add(item.process_name ?? path.basename(item.path, path.extname(item.path)), item.label);
    return { ...base, ok: true, message: "（ドライラン：実行していません）" };
  }
  // Linux の .desktop は gtk-launch で起動（なければ既定の方法）
  if (process.platform === "linux" && item.path.endsWith(".desktop")) {
    const ok = await new Promise<boolean>((resolve) => {
      const child = spawn("gtk-launch", [path.basename(item.path, ".desktop")], { detached: true, stdio: "ignore" });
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

/* ============================== 既定のブラウザ ============================== */

const run = (cmd: string, args: string[]) =>
  new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    execFile(cmd, args, { windowsHide: true, timeout: 30000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) =>
      resolve({
        code: !err ? 0 : typeof (err as { code?: unknown }).code === "number" ? (err as { code: number }).code || 1 : 1,
        stdout: String(stdout ?? ""),
        stderr: String(stderr ?? ""),
      })
    );
  });

interface BrowserInfo {
  /** ウィンドウを見分けるためのプロセス名 */
  process: string;
  /** 新しいウィンドウで開くための起動方法（分からなければ null → 既定の方法で開く） */
  exe: string | null;
  /** macOS のアプリ名 */
  macApp?: string;
  kind: "chromium" | "firefox" | "safari";
}

let browserCache: BrowserInfo | null = null;
async function defaultBrowser(): Promise<BrowserInfo> {
  if (browserCache) return browserCache;
  if (DRY_RUN) return (browserCache = { process: "chrome", exe: "chrome", kind: "chromium" });
  if (process.platform === "win32") {
    const r = await run("reg", ["query", "HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice", "/v", "ProgId"]);
    const progId = r.stdout.match(/ProgId\s+REG_SZ\s+(\S+)/)?.[1] ?? "MSEdgeHTM";
    const cmd = await run("reg", ["query", `HKCR\\${progId}\\shell\\open\\command`, "/ve"]);
    const exe = cmd.stdout.match(/"([^"]+\.exe)"/i)?.[1] ?? cmd.stdout.match(/REG_SZ\s+(\S+\.exe)/i)?.[1] ?? null;
    const proc = exe ? path.basename(exe, path.extname(exe)) : /chrome/i.test(progId) ? "chrome" : /firefox/i.test(progId) ? "firefox" : "msedge";
    browserCache = { process: proc, exe: exe && fs.existsSync(exe) ? exe : null, kind: /firefox/i.test(proc) ? "firefox" : "chromium" };
  } else if (process.platform === "darwin") {
    const candidates: [string, BrowserInfo["kind"]][] = [
      ["Google Chrome", "chromium"],
      ["Microsoft Edge", "chromium"],
      ["Brave Browser", "chromium"],
      ["Arc", "chromium"],
      ["Firefox", "firefox"],
    ];
    const found = candidates.find(([name]) => fs.existsSync(`/Applications/${name}.app`));
    browserCache = found ? { process: found[0], exe: "open", macApp: found[0], kind: found[1] } : { process: "Safari", exe: null, macApp: "Safari", kind: "safari" };
  } else {
    const r = await run("xdg-settings", ["get", "default-web-browser"]);
    const desktop = r.stdout.trim();
    let bin: string | null = null;
    for (const dir of ["/usr/share/applications", path.join(app.getPath("home"), ".local/share/applications")]) {
      try {
        const text = fs.readFileSync(path.join(dir, desktop), "utf8");
        bin = text.match(/^Exec=(\S+)/m)?.[1] ?? null;
        if (bin) break;
      } catch {
        /* 次の場所へ */
      }
    }
    const proc = bin ? path.basename(bin) : "firefox";
    browserCache = { process: proc, exe: bin, kind: /firefox/i.test(proc) ? "firefox" : "chromium" };
  }
  return browserCache;
}

/** ページを開く。windows：1ページ＝新しいウィンドウ / tabs：新しいウィンドウ1つにタブでまとめる。開いたウィンドウを返す */
async function openUrls(urls: string[], mode: "windows" | "tabs", browser: BrowserInfo, wm: WindowAdapter): Promise<WinInfo[]> {
  const safe = urls.filter((u) => /^https?:\/\//i.test(u));
  if (safe.length === 0) return [];
  const groups = mode === "tabs" ? [safe] : safe.map((u) => [u]);
  const opened: WinInfo[] = [];
  for (const group of groups) {
    const before = new Set((await wm.list()).filter((w) => sameProc(w.process, browser.process)).map((w) => w.id));
    if (DRY_RUN) {
      dryRunLog.push({ action: "open-urls", detail: { mode, urls: group } });
      opened.push(fakeWM!.add(browser.process, group[0]));
      continue;
    }
    await launchBrowser(group, browser);
    // 新しく出てきたブラウザのウィンドウを待つ
    const deadline = Date.now() + 8000;
    let found: WinInfo | undefined;
    while (!found && Date.now() < deadline) {
      await sleep(400);
      found = (await wm.list()).find((w) => sameProc(w.process, browser.process) && !before.has(w.id) && !opened.some((o) => o.id === w.id));
    }
    if (found) opened.push(found);
  }
  return opened;
}

async function launchBrowser(urls: string[], browser: BrowserInfo) {
  const flag = browser.kind === "firefox" ? "-new-window" : "--new-window";
  if (process.platform === "darwin") {
    if (browser.kind === "safari") {
      const [first, ...rest] = urls;
      const tabs = rest.map((u) => `tell window 1 to set current tab to (make new tab with properties {URL:${q(u)}})`).join("\n");
      await run("osascript", ["-e", `tell application "Safari"\nactivate\nmake new document with properties {URL:${q(first)}}\n${tabs}\nend tell`]);
    } else {
      await run("open", ["-na", browser.macApp!, "--args", flag, ...urls]);
    }
    return;
  }
  if (browser.exe) {
    const child = spawn(browser.exe, [flag, ...urls], { detached: true, stdio: "ignore", windowsHide: false });
    child.on("error", () => urls.forEach((u) => shell.openExternal(u)));
    child.unref();
    return;
  }
  for (const u of urls) await shell.openExternal(u);
}

const MESSAGES: Record<string, string> = {
  "window-not-found": "ウィンドウが見つかりませんでした（起動に時間がかかっているか、登録したアプリと実際のプロセス名が違う可能性があります）",
  "accessibility-denied": "macOS の「システム設定 → プライバシーとセキュリティ → アクセシビリティ」で Breakdown（開発中はターミナル）を許可してください",
  "wmctrl-not-installed": "ウィンドウの整列には wmctrl が必要です（sudo apt install wmctrl）",
};
const explain = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e ?? "");
  return MESSAGES[m] ?? m;
};

/**
 * 指定プロセスのウィンドウを探す
 * justOpened：今開いたアプリなら、新しく出てくるウィンドウを待つ（出てこなければ既存のウィンドウ）
 */
async function waitWindow(wm: WindowAdapter, processName: string, before: Set<string>, used: Set<string>, justOpened: boolean) {
  const deadline = Date.now() + (justOpened ? 10000 : 1200);
  for (;;) {
    const wins = (await wm.list()).filter((w) => sameProc(w.process, processName) && !used.has(w.id));
    const fresh = wins.find((w) => !before.has(w.id));
    if (fresh) return fresh;
    if (!justOpened && wins[0]) return wins[0];
    if (Date.now() > deadline) return wins[0];
    await sleep(400);
  }
}

/* ============================== ウィンドウの状態（開き直さないために） ============================== */

/** Breakdown が開いたページ → そのウィンドウ（同じページを開き直さないため。アプリを終了するまで覚えておく） */
const openedByUs = new Map<string, string>();

export interface InspectRequest {
  apps: { key: string; process_name: string | null }[];
  /** site：登録サイト（名前でウィンドウのタイトルと照合できる） */
  urls: { key: string; url: string; label: string; site: boolean }[];
}

export interface InspectResult {
  browser: string;
  /** すでに開いているウィンドウ（あれば開き直さずに使う） */
  apps: { key: string; window_id: string | null }[];
  urls: { key: string; window_id: string | null; reason: "opened-by-breakdown" | "title" | null }[];
  /** 今画面に出ているウィンドウ（計画にないものを最小化する候補） */
  windows: WinInfo[];
  error?: string;
}

/** 事前確認の前に、今の状態を調べる（何も動かさない） */
export async function inspectEnvironment(req: InspectRequest): Promise<InspectResult> {
  const browser = (await defaultBrowser()).process;
  let wins: WinInfo[] = [];
  try {
    wins = await adapter().list();
  } catch (e) {
    return { browser, apps: req.apps.map((a) => ({ key: a.key, window_id: null })), urls: req.urls.map((u) => ({ key: u.key, window_id: null, reason: null })), windows: [], error: explain(e) };
  }
  const byId = new Map(wins.map((w) => [w.id, w]));
  const browserWins = wins.filter((w) => sameProc(w.process, browser));
  return {
    browser,
    apps: req.apps.map((a) => ({ key: a.key, window_id: wins.find((w) => sameProc(w.process, a.process_name))?.id ?? null })),
    urls: req.urls.map((u) => {
      const ours = openedByUs.get(u.url);
      if (ours && byId.has(ours)) return { key: u.key, window_id: ours, reason: "opened-by-breakdown" as const };
      // 登録サイトは名前がウィンドウのタイトル（表示中のタブ）に含まれていれば、開いているとみなす
      const name = u.label.trim().toLowerCase();
      const hit = u.site && name.length >= 3 ? browserWins.find((w) => w.title.toLowerCase().includes(name)) : undefined;
      return { key: u.key, window_id: hit?.id ?? null, reason: hit ? ("title" as const) : null };
    }),
    windows: wins.filter((w) => !w.minimized).slice(0, 40),
  };
}

/* ============================== 承認後の実行 ============================== */

export async function applyEnvironment(req: ApplyRequest): Promise<ActionResult[]> {
  const results: ActionResult[] = [];
  const wm = adapter();
  let before: WinInfo[];
  try {
    before = await wm.list();
  } catch (e) {
    return [{ action: "arrange", label: "ウィンドウ操作", ok: false, message: explain(e) }];
  }
  const browser = await defaultBrowser();
  const byId = new Map(before.map((w) => [w.id, w]));
  // これから使うウィンドウ：開き直さずに使うもの（window_id 指定）と、計画のアプリ（ブラウザ以外）のウィンドウ
  const reuseIds = new Set([...req.urls, ...req.arrange].map((x) => x.window_id).filter((id): id is string => !!id && byId.has(id)));
  const planApps = req.arrange.filter((a) => !a.browser && a.process_name).map((a) => a.process_name!);
  const isProtected = (w: WinInfo) => reuseIds.has(w.id) || planApps.some((p) => sameProc(p, w.process));

  // 1) 最小化（閉じない）：前の工程だけで使ったもの＋承認された計画外のウィンドウ。これから使うものは除く
  for (const m of req.minimize) {
    const proc = m.browser ? browser.process : m.process_name;
    if (!proc) continue;
    const wins = before.filter((w) => sameProc(w.process, proc) && !w.minimized && !isProtected(w));
    let ok = true;
    for (const w of wins) ok = (await wm.minimize(w)) && ok;
    if (wins.length) results.push({ action: "minimize", label: m.browser ? "ブラウザ" : m.label, ok });
  }
  const approved = new Set(req.minimize_window_ids);
  for (const w of before.filter((x) => approved.has(x.id) && !x.minimized && !isProtected(x))) {
    results.push({ action: "minimize", label: `${w.process}：${w.title}`.slice(0, 60), ok: await wm.minimize(w) });
  }

  // 2) 登録ツールを開く。同じアプリのウィンドウがすでにあれば起動し直さない
  for (const item of req.open) {
    const existing = item.kind === "app" ? before.find((w) => sameProc(w.process, item.process_name)) : undefined;
    if (existing) {
      if (existing.minimized) await wm.restore(existing);
      results.push({ action: "open", label: item.label, ok: true, message: "すでに開いているウィンドウを使います" });
      continue;
    }
    results.push(await openItem(item));
  }

  // 3) ページ：開いているものはそのウィンドウを使い、それ以外だけ新しく開く
  const browserWins: WinInfo[] = [];
  for (const u of req.urls) {
    const w = u.window_id ? byId.get(u.window_id) : undefined;
    if (!w) continue;
    if (w.minimized) await wm.restore(w);
    if (!browserWins.some((b) => b.id === w.id)) browserWins.push(w);
  }
  const toOpen = req.urls.filter((u) => !u.window_id || !byId.has(u.window_id));
  if (req.urls.length > toOpen.length) results.push({ action: "open", label: `ブラウザ（開いているページ ${req.urls.length - toOpen.length}つ）`, ok: true, message: "開き直さずに使います" });
  if (toOpen.length) {
    const opened = await openUrls(toOpen.map((u) => u.url), req.browser_mode, browser, wm);
    // 開いたウィンドウを覚えておく（次に同じページが必要になったとき開き直さない）
    if (req.browser_mode === "tabs") opened[0] && toOpen.forEach((u) => openedByUs.set(u.url, opened[0].id));
    else opened.forEach((w, i) => toOpen[i] && openedByUs.set(toOpen[i].url, w.id));
    browserWins.push(...opened);
    const label = req.browser_mode === "tabs" ? `ブラウザ（タブ${toOpen.length}つ）` : `ブラウザ（${toOpen.length}ウィンドウ）`;
    results.push({ action: "open", label, ok: true, message: opened.length === 0 ? "新しいウィンドウを確認できませんでした（既存のウィンドウにタブとして開いた可能性があります）" : undefined });
  }

  // 4) 並べる：アプリ（順番どおり）→ ブラウザのウィンドウ
  const beforeIds = new Set(before.map((w) => w.id));
  if (req.layout !== "none") {
    const used = new Set<string>();
    const targets: { label: string; win: WinInfo | undefined }[] = [];
    for (const a of req.arrange) {
      if (a.browser) {
        if (browserWins.length) browserWins.forEach((w, i) => targets.push({ label: browserWins.length > 1 ? `ブラウザ ${i + 1}` : "ブラウザ", win: w }));
        else targets.push({ label: "ブラウザ", win: await waitWindow(wm, browser.process, beforeIds, used, false) });
        browserWins.forEach((w) => used.add(w.id));
        continue;
      }
      if (!a.process_name) continue;
      const given = a.window_id ? byId.get(a.window_id) : undefined;
      const justOpened = !given && req.open.some((o) => sameProc(o.process_name, a.process_name)) && !before.some((w) => sameProc(w.process, a.process_name));
      const win = given ?? (await waitWindow(wm, a.process_name, beforeIds, used, justOpened));
      if (win) used.add(win.id);
      targets.push({ label: a.label, win });
    }
    const rects = layoutRects(screen.getPrimaryDisplay().workArea, req.layout, targets.length);
    for (let i = 0; i < rects.length; i++) {
      const t = targets[i];
      if (!t.win) {
        results.push({ action: "arrange", label: t.label, ok: false, message: MESSAGES["window-not-found"] });
        continue;
      }
      results.push({ action: "arrange", label: t.label, ok: await wm.move(t.win, rects[i]) });
    }
  } else {
    // 並べない場合も、使うウィンドウが最小化されていれば元に戻す
    for (const a of req.arrange) {
      const w = a.window_id ? byId.get(a.window_id) : undefined;
      if (w?.minimized) await wm.restore(w);
    }
  }
  return results;
}

/** 計画にないウィンドウの候補（事前確認で一覧表示し、承認されたものだけ最小化する） */
export async function listWindows(): Promise<{ browser: string; windows: WinInfo[]; error?: string }> {
  const browser = (await defaultBrowser()).process;
  try {
    const wins = (await adapter().list()).filter((w) => !w.minimized);
    return { browser, windows: wins.slice(0, 40) };
  } catch (e) {
    return { browser, windows: [], error: explain(e) };
  }
}

/** 診断：登録ツールのウィンドウが見つかるか（ツール画面の「テスト」） */
export async function diagnose(items: { label: string; process_name?: string | null; browser?: boolean }[]) {
  const browser = (await defaultBrowser()).process;
  let wins: WinInfo[] = [];
  let error: string | undefined;
  try {
    wins = await adapter().list();
  } catch (e) {
    error = explain(e);
  }
  return {
    platform: process.platform,
    browser,
    items: items.map((i) => {
      const proc = i.browser ? browser : i.process_name ?? "";
      const found = wins.filter((w) => sameProc(w.process, proc));
      return { label: i.label, process: proc, ok: found.length > 0, titles: found.map((w) => w.title), message: error ?? (found.length ? undefined : "起動していません（または名前が違います）") };
    }),
  };
}
