/**
 * Breakdown デスクトップ版（フェーズ3）— Electron メインプロセス
 * ------------------------------------------------------------
 * - Web版と同じ画面（dist/）をそのまま表示する（企画書 4章「画面を作り直さない」）
 * - メイン画面：通常のアプリ画面
 * - ウィジェット：常に最前面・枠なし・半透明の小さな窓（/widget を表示）
 * - トレイ（タスクバー/メニューバー）から表示切り替え・終了
 * - フェーズ4（OS自動操作）はこのメインプロセスに機能を足していく
 * ------------------------------------------------------------
 */
import { app, BrowserWindow, ipcMain, Menu, nativeImage, net, protocol, screen, shell, Tray } from "electron";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { applyEnvironment, diagnose, dryRunLog, inspectEnvironment, listWindows, loadBindings, pickPath, scanInstalledApps, setBinding, shutdownOs, type ApplyRequest, type InspectRequest } from "./os";

const DEV_URL = process.env.ELECTRON_START_URL; // 開発時：Vite の URL（例 http://localhost:5173）
const SCHEME = "app";
const ORIGIN = DEV_URL ? new URL(DEV_URL).origin : `${SCHEME}://breakdown`;
const DIST = path.join(__dirname, "..", "dist");
const ICON = path.join(__dirname, "..", "build", "icon.png");

// app:// を通常の https と同じように扱う（localStorage・fetch・ルーティングが使える）
protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

/* ---------------- 設定（ウィジェットの位置・表示状態）の保存 ---------------- */

interface Settings {
  widgetBounds?: { x: number; y: number };
  widgetVisible?: boolean;
}
const settingsFile = () => path.join(app.getPath("userData"), "desktop-settings.json");
function loadSettings(): Settings {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), "utf8")) as Settings;
  } catch {
    return {};
  }
}
function saveSettings(patch: Partial<Settings>) {
  const next = { ...loadSettings(), ...patch };
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(next, null, 2));
}

/* ---------------- ウィンドウ ---------------- */

let mainWindow: BrowserWindow | null = null;
let widgetWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;

const WIDGET_SIZE = { width: 340, height: 156 };

const webPreferences: Electron.WebPreferences = {
  preload: path.join(__dirname, "preload.cjs"),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
};

/** アプリ外のURLは既定のブラウザで開き、アプリ内では遷移させない */
function guardNavigation(win: BrowserWindow) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(ORIGIN)) {
      event.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
    }
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 380,
    minHeight: 560,
    title: "Breakdown",
    icon: ICON,
    backgroundColor: "#F7F8FC",
    show: false,
    webPreferences,
  });
  guardNavigation(mainWindow);
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  // ウィジェットが出ている間は、メイン画面を閉じても常駐を続ける
  mainWindow.on("close", (e) => {
    if (!quitting && widgetWindow?.isVisible()) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
    if (!quitting && !widgetWindow?.isVisible()) app.quit();
  });
  mainWindow.loadURL(`${ORIGIN}/`);
}

function createWidgetWindow() {
  const saved = loadSettings().widgetBounds;
  const area = screen.getPrimaryDisplay().workArea;
  const pos = saved && isOnScreen(saved)
    ? saved
    : { x: area.x + area.width - WIDGET_SIZE.width - 24, y: area.y + area.height - WIDGET_SIZE.height - 24 };

  widgetWindow = new BrowserWindow({
    ...WIDGET_SIZE,
    ...pos,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    title: "Breakdown ウィジェット",
    webPreferences,
  });
  // 全画面アプリの上にも出るよう、最前面のレベルを上げる
  widgetWindow.setAlwaysOnTop(true, "floating");
  widgetWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // 画面の <title> で窓のタイトルが変わらないようにする（トレイ・タスク切り替えでの表示用）
  widgetWindow.on("page-title-updated", (e) => e.preventDefault());
  guardNavigation(widgetWindow);
  widgetWindow.on("moved", () => {
    const [x, y] = widgetWindow!.getPosition();
    saveSettings({ widgetBounds: { x, y } });
  });
  widgetWindow.on("close", (e) => {
    if (!quitting) {
      e.preventDefault();
      setWidgetVisible(false);
    }
  });
  widgetWindow.loadURL(`${ORIGIN}/widget`);
}

function isOnScreen(p: { x: number; y: number }) {
  return screen.getAllDisplays().some(({ workArea: a }) => p.x >= a.x - 40 && p.y >= a.y - 40 && p.x < a.x + a.width - 40 && p.y < a.y + a.height - 40);
}

function setWidgetVisible(visible: boolean) {
  if (!widgetWindow) createWidgetWindow();
  if (visible) widgetWindow!.showInactive();
  else widgetWindow!.hide();
  saveSettings({ widgetVisible: visible });
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send("widget:visibility", visible);
  updateTrayMenu();
}

function showMain(route?: string) {
  if (!mainWindow) createMainWindow();
  if (route) mainWindow!.webContents.send("navigate", route);
  if (mainWindow!.isMinimized()) mainWindow!.restore();
  mainWindow!.show();
  mainWindow!.focus();
}

/* ---------------- トレイ ---------------- */

function updateTrayMenu() {
  if (!tray) return;
  const widgetVisible = !!widgetWindow?.isVisible();
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "メイン画面を開く", click: () => showMain() },
      { label: widgetVisible ? "ウィジェットを隠す" : "ウィジェットを表示", click: () => setWidgetVisible(!widgetVisible) },
      { type: "separator" },
      { label: "Breakdown を終了", click: () => app.quit() },
    ])
  );
}

function createTray() {
  try {
    const image = nativeImage.createFromPath(ICON).resize({ width: 18, height: 18 });
    tray = new Tray(image);
    tray.setToolTip("Breakdown");
    tray.on("click", () => showMain());
    updateTrayMenu();
  } catch {
    tray = null; // トレイ非対応の環境では使わない
  }
}

/* ---------------- 画面（レンダラー）からの呼び出し ---------------- */

function registerIpc() {
  ipcMain.handle("main:show", (_e, route?: string) => showMain(typeof route === "string" ? route : undefined));
  ipcMain.handle("main:hide", () => mainWindow?.hide());
  // 作業環境を準備したら、メイン画面は最小化してウィジェットで作業する
  ipcMain.handle("main:minimize", () => {
    if (process.env.BREAKDOWN_OS_DRYRUN === "1") dryRunLog.push({ action: "main-minimize", detail: null });
    mainWindow?.minimize();
  });
  ipcMain.handle("widget:set-visible", (_e, visible: boolean) => setWidgetVisible(!!visible));
  ipcMain.handle("widget:is-visible", () => !!widgetWindow?.isVisible());
  ipcMain.handle("app:quit", () => app.quit());

  /* ---- フェーズ4：ツール（2層目＝このPCでの場所）と OS 自動操作 ---- */
  ipcMain.handle("tools:scan", () => scanInstalledApps());
  ipcMain.handle("tools:pick", (e, kind: "app" | "file" | "folder") =>
    pickPath(BrowserWindow.fromWebContents(e.sender), kind === "file" || kind === "folder" ? kind : "app")
  );
  ipcMain.handle("tools:bindings", () => loadBindings());
  ipcMain.handle("tools:set-binding", (_e, toolId: string, binding: { path: string; process_name: string | null } | null) => setBinding(String(toolId), binding));
  ipcMain.handle("env:apply", (_e, req: ApplyRequest) => applyEnvironment(sanitize(req)));
  ipcMain.handle("env:diagnose", (_e, items: Parameters<typeof diagnose>[0]) => diagnose(Array.isArray(items) ? items.slice(0, 30) : []));
  ipcMain.handle("env:list-windows", () => listWindows());
  ipcMain.handle("env:inspect", (_e, req: InspectRequest) =>
    inspectEnvironment({ apps: Array.isArray(req?.apps) ? req.apps.slice(0, 12) : [], urls: Array.isArray(req?.urls) ? req.urls.slice(0, 12) : [] })
  );
  ipcMain.handle("env:dry-run-log", () => (process.env.BREAKDOWN_OS_DRYRUN === "1" ? dryRunLog : null));
}

/**
 * 安全原則：開けるのは「このPCで登録したツールのパス」と http(s) の URL だけ。
 * 画面から別のパスが渡されても、ここで取り除く。後片付けは最小化のみ（閉じる操作は存在しない）。
 */
function sanitize(req: ApplyRequest): ApplyRequest {
  const registered = new Set(Object.values(loadBindings()).map((b) => b.path));
  const list = <T,>(v: T[] | undefined, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);
  return {
    open: list(req?.open, 12).filter((o) => typeof o?.path === "string" && registered.has(o.path) && ["app", "file", "folder"].includes(o.kind)),
    urls: list(req?.urls, 8)
      .filter((u) => typeof u?.url === "string" && /^https?:\/\//i.test(u.url))
      .map((u) => ({ label: String(u.label ?? ""), url: u.url, window_id: u.window_id ? String(u.window_id) : null })),
    browser_mode: req?.browser_mode === "tabs" ? "tabs" : "windows",
    arrange: list(req?.arrange, 12),
    layout: req?.layout === "split" || req?.layout === "focus" ? req.layout : "none",
    minimize: list(req?.minimize, 20),
    minimize_window_ids: list(req?.minimize_window_ids, 40).map(String),
  };
}

/* ---------------- 起動 ---------------- */

/** 本番：app://breakdown/... を dist/ のファイルで返す（存在しないパスは index.html＝SPA） */
function registerAppProtocol() {
  protocol.handle(SCHEME, (request) => {
    const { pathname } = new URL(request.url);
    const file = path.normalize(path.join(DIST, decodeURIComponent(pathname)));
    const inside = file.startsWith(DIST);
    const target = inside && fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(DIST, "index.html");
    return net.fetch(pathToFileURL(target).toString());
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => showMain());
  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("will-quit", () => shutdownOs());
  app.whenReady().then(() => {
    if (!DEV_URL) registerAppProtocol();
    registerIpc();
    createMainWindow();
    createWidgetWindow();
    createTray();
    if (loadSettings().widgetVisible) widgetWindow!.once("ready-to-show", () => setWidgetVisible(true));
  });
  app.on("activate", () => showMain()); // macOS：Dock アイコンのクリック
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
