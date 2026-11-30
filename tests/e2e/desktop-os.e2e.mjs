/**
 * デスクトップ版の通しテスト（フェーズ3・4）
 * ------------------------------------------------------------
 * 実際の Electron アプリを起動し、画面を操作して確認する。
 * OS の操作（アプリ起動・ウィンドウ整列・最小化）は「ドライラン」で、実行せずに記録だけ取り、その記録を検証する。
 *   npm run test:e2e
 * 結果のスクリーンショット：test-results/desktop-os/
 * ※ Supabase の設定（.env）は使わず、ブラウザ保存＋簡易AIで動かす
 * ------------------------------------------------------------
 */
import { _electron as electron } from "playwright";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "test-results", "desktop-os");
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// 1) ブラウザ保存モードでビルド（.env の Supabase 設定を空で上書き）
console.log("ビルド中…");
const env = { ...process.env, VITE_SUPABASE_URL: "", VITE_SUPABASE_ANON_KEY: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" };
for (const [cmd, args] of [["npx", ["vite", "build", "--logLevel", "error"]], ["node", ["scripts/build-electron.mjs"]]]) {
  const r = spawnSync(cmd, args, { cwd: ROOT, env, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

// 2) テスト用の「アプリ」（中身は空のファイル。ドライランなので起動はしない）
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "breakdown-e2e-"));
const fakeApp = path.join(tmp, "fake-code.exe");
fs.writeFileSync(fakeApp, "");
const FAKE_APPS = [
  { name: "Visual Studio Code", path: fakeApp, process_name: "fakecode" },
  { name: "Notes", path: path.join(tmp, "notes.exe"), process_name: "notes" },
];

let passed = 0;
let failed = 0;
const ok = (cond, label) => {
  console.log(`${cond ? "✓" : "✗"} ${label}`);
  cond ? passed++ : failed++;
};

const args = [ROOT, `--user-data-dir=${path.join(tmp, "userdata")}`];
if (process.platform === "linux" && process.getuid?.() === 0) args.push("--no-sandbox");
const app = await electron.launch({
  executablePath: createRequire(import.meta.url)("electron"),
  args,
  cwd: ROOT,
  env: {
    ...process.env,
    BREAKDOWN_OS_DRYRUN: "1",
    BREAKDOWN_FAKE_APPS: JSON.stringify(FAKE_APPS),
    // 計画にないウィンドウ（最小化の候補）として、仮想の画面に最初から開いておくもの
    BREAKDOWN_FAKE_WINDOWS: JSON.stringify([
      { process: "Slack", title: "Slack - 一般" },
      { process: "explorer", title: "ダウンロード" },
      { process: "chrome", title: "YouTube - Google Chrome" },
      { process: "chrome", title: "Figma – 無題のファイル - Google Chrome" },
    ]),
  },
});

try {
  await app.firstWindow();
  let main;
  for (let i = 0; i < 50 && !main; i++) {
    main = app.windows().find((w) => w.url().startsWith("app://") && !w.url().endsWith("/widget"));
    if (!main) await new Promise((r) => setTimeout(r, 200));
  }
  const errors = [];
  main.on("pageerror", (e) => errors.push(e.message));
  const dryRun = () => main.evaluate(() => window.desktop.env.dryRunLog());
  const shot = (name) => main.screenshot({ path: path.join(OUT, `${name}.png`) });
  const dialogText = () => main.getByRole("dialog").innerText();
  const area = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
  const inside = (r) => r.x >= area.x && r.y >= area.y && r.x + r.width <= area.x + area.width && r.y + r.height <= area.y + area.height;
  const overlap = (p, q) => p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
  const since = (log, from, action) => log.slice(from).filter((x) => x.action === action).map((x) => x.detail);
  const windowState = () =>
    app.evaluate(({ BrowserWindow }) => {
      const all = BrowserWindow.getAllWindows();
      const widget = all.find((w) => w.getTitle().includes("ウィジェット"));
      const mainWin = all.find((w) => w !== widget);
      return { mainMinimized: mainWin?.isMinimized(), widgetVisible: widget?.isVisible() };
    });
  const restoreMain = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => !w.getTitle().includes("ウィジェット"))?.restore());
  /** 次の工程へ進み、事前確認を承認する（承認後はメイン画面が最小化されるので戻す） */
  const approve = async () => {
    await main.getByRole("button", { name: "承認して準備する" }).click();
    await main.getByRole("dialog").waitFor({ state: "detached", timeout: 15000 });
    await restoreMain();
    await main.waitForTimeout(400);
  };
  const next = async () => {
    await main.getByRole("button", { name: /完了して次へ/ }).click();
    await main.getByText("作業環境を準備しますか？").waitFor({ timeout: 10000 });
  };
  await main.waitForTimeout(1200);

  // --- フェーズ4：初回セットアップでツールを登録 ---
  await main.getByRole("link", { name: "登録する" }).click();
  await main.getByRole("dialog").getByText("Visual Studio Code").click();
  await shot("01-初回セットアップ");
  await main.getByRole("button", { name: /1個を登録/ }).click();
  await main.waitForSelector("text=1個のアプリを登録しました");
  await main.getByRole("button", { name: "サイトを追加" }).click();
  await main.getByLabel("URL").fill("https://www.figma.com");
  await main.getByLabel(/名前/).fill("Figma");
  await main.getByRole("dialog").getByRole("button", { name: "登録" }).click();
  await main.waitForSelector("text=サイトを登録しました");
  const toolsText = await main.locator("main").innerText();
  ok(toolsText.includes("Visual Studio Code") && toolsText.includes("fake-code.exe") && toolsText.includes("figma.com"), "ツール登録：アプリ（このPCの場所つき）とサイトを登録できる");
  await shot("02-ツール画面");

  // --- 最初の計画の時点で、登録済みツールを使った作業環境と新しいツールの提案が付く ---
  await main.goto("app://breakdown/");
  await main.getByRole("textbox", { name: "目標" }).fill("ポートフォリオサイトを作って公開したい");
  await main.getByRole("button", { name: /工程に分解する/ }).click();
  await main.waitForURL(/\/plan$/, { timeout: 20000 });
  const chips = () => main.locator("ol > li").evaluateAll((lis) => lis.map((li) => [...li.querySelectorAll("span.rounded-md.bg-secondary")].map((s) => s.textContent).join("+")));
  let c = await chips();
  console.log("   最初の計画の作業環境:", JSON.stringify(c));
  ok(c[0] === "" && c[2].includes("Figma") && c[4].includes("Visual Studio Code"), "最初の計画：「AIで提案」を押さなくても、登録済みツールを使った作業環境が付いている");
  const steps = await main.locator("ol > li h3").allInnerTexts();
  ok(steps.some((t) => /AI/.test(t)), `最初の計画：汎用AIを使う工程が入っている（「${steps.find((t) => /AI/.test(t))}」）`);
  const aiStep = main.locator("ol > li").nth(1);
  ok((await aiStep.innerText()).includes("新しいツールの提案：Claude"), "未登録の便利なツール（Claude）を、理由つきで「新しいツールの提案」として表示");
  await shot("03-最初の計画と新しいツールの提案");
  await aiStep.locator("div").filter({ hasText: /^新しいツールの提案：Claude/ }).getByRole("button", { name: "登録して使う" }).click();
  await main.waitForSelector("text=を登録し");
  c = await chips();
  ok(c[1].split("+").includes("Claude") && !(await main.locator("ol > li").nth(1).innerText()).includes("新しいツールの提案：Claude"), "「登録して使う」で Claude をツールに登録し、その工程の作業環境に追加（提案は消える）");

  // 2番目（似たサービスを調べる）：計画にないウィンドウを最小化をオン
  await main.locator("ol > li").nth(2).getByRole("button", { name: /作業環境を編集/ }).click();
  const editText = await dialogText();
  ok(editText.includes("Visual Studio Code") && editText.includes("Figma") && editText.includes("Claude") && !editText.includes("Notes"), "編集画面：登録したツールだけが選べる");
  await main.getByRole("dialog").getByText("計画にないウィンドウを最小化する").click();
  await shot("04-作業環境の編集");
  await main.getByRole("dialog").getByRole("button", { name: "保存" }).click();
  await main.waitForTimeout(500);

  // --- チャットで作業環境を変更（下書き → 反映） ---
  const chat = main.locator("aside");
  await chat.getByRole("textbox", { name: "AIへのメッセージ" }).fill("6番目のページはタブでまとめて");
  await chat.getByRole("button", { name: "送信" }).click();
  await chat.getByText("変更案（下書き）").waitFor({ timeout: 10000 });
  const proposal = await chat.locator("li").filter({ hasText: /の作業環境：/ }).last().innerText();
  ok(/作業環境：.*ページはタブでまとめる/.test(proposal), "チャット：「6番目のページはタブでまとめて」→ 作業環境の変更案（下書き）");
  await main.getByRole("button", { name: "変更を反映する" }).click();
  await main.waitForSelector("text=変更を反映しました");
  await main.getByRole("button", { name: "この計画で確定" }).click();

  // --- 開始：1番目はオフライン → 事前確認なし ---
  await main.getByRole("button", { name: "最初の工程を始める" }).click();
  await main.waitForURL(/\/focus/);
  await main.waitForTimeout(1200);
  ok((await main.getByRole("dialog").count()) === 0, "開くものがない工程（オフライン）では事前確認を出さない");

  // --- 2番目（AIに相談）：承認後はウィジェットを出し、メイン画面を最小化 ---
  await next();
  ok((await dryRun()).length === 0, "承認するまでは何も実行しない");
  await main.getByRole("button", { name: "承認して準備する" }).click();
  await main.getByRole("dialog").waitFor({ state: "detached", timeout: 15000 });
  const st = await windowState();
  ok(st.widgetVisible === true && (await dryRun()).some((x) => x.action === "main-minimize"), "承認後：ウィジェットを表示し、メイン画面は最小化して作業に入る");
  await restoreMain();
  await main.waitForTimeout(400);

  // --- 3番目（似たサービス）：すでに開いている Figma は開き直さない・前から開いていたウィンドウも最小化 ---
  await next();
  await main.getByText("Slack - 一般").waitFor({ timeout: 8000 });
  let d = await dialogText();
  ok(/すでに開いているもの[^]*Figma/.test(d) && /開くもの[^]*google\.com/.test(d), "事前確認：前から開いていた Figma のタブは「すでに開いているもの」（開き直さない）");
  ok(d.includes("YouTube") && d.includes("Slack") && d.includes("explorer"), "事前確認：前から開いていたウィンドウ（YouTube・Slack・エクスプローラー）も最小化の候補に出す");
  await main.getByRole("dialog").getByText("explorer").click(); // エクスプローラーは残す
  await shot("05-事前確認（開いているものを使う）");
  let from = (await dryRun()).length;
  await approve();
  let log = await dryRun();
  const opens3 = since(log, from, "open-urls");
  ok(opens3.length === 1 && opens3[0].urls.length === 1 && opens3[0].urls[0].includes("google.com"), "承認後：開いていないページ（google）だけを開き、Figma は開き直さない");
  const moves3 = since(log, from, "move");
  ok(moves3.length === 2 && moves3.every((m) => inside(m.rect)) && !overlap(moves3[0].rect, moves3[1].rect), "承認後：Figma と新しいウィンドウを左右に並べ、はみ出さない");
  const mins3 = since(log, from, "minimize").map((m) => m.process + ":" + m.id);
  const minimizedTitles = await main.evaluate(() => null);
  void minimizedTitles;
  ok(mins3.some((m) => m.startsWith("Slack")) && !mins3.some((m) => m.startsWith("explorer")) && mins3.filter((m) => m.startsWith("chrome")).length >= 1, "承認後：前から開いていた計画外のウィンドウ（Slack・YouTube など）を最小化、外したエクスプローラーはそのまま");

  // --- 4番目（オフライン）：使わなくなったブラウザを最小化（閉じない） ---
  await next();
  d = await dialogText();
  ok(d.includes("最小化するもの（閉じません）") && d.includes("ブラウザ"), "事前確認：使わなくなったブラウザを「最小化するもの」として表示");
  from = (await dryRun()).length;
  await approve();
  log = await dryRun();
  ok(since(log, from, "minimize").filter((m) => m.process === "chrome").length >= 2, "承認後：開いていたブラウザのウィンドウを最小化");
  ok(!/close|kill|quit|terminate/i.test(JSON.stringify(log)), "閉じる・終了する操作は一度も実行していない");

  // --- 5番目（開発環境）：アプリを登録した場所で開いて並べる ---
  await next();
  from = (await dryRun()).length;
  await approve();
  log = await dryRun();
  ok(log.slice(from).some((x) => x.action === "open-path" && x.detail === fakeApp) && since(log, from, "move").some((m) => m.process === "fakecode"), "アプリを登録した場所で開き、プロセス名で並べる");

  // --- 6番目はウィジェットで完了：開いている VS Code・Figma（最小化中）は開き直さず、元に戻して使う ---
  await main.getByRole("button", { name: "ウィジェットで続ける" }).click();
  await main.waitForTimeout(1500);
  const widget = app.windows().find((w) => w.url().endsWith("/widget"));
  from = (await dryRun()).length;
  await widget.getByRole("button", { name: /完了/ }).click();
  await main.getByText("作業環境を準備しますか？").waitFor({ timeout: 15000 });
  await main.getByText("すでに開いているもの").waitFor({ timeout: 8000 });
  d = await dialogText();
  ok(/すでに開いているもの[^]*Visual Studio Code/.test(d) && /すでに開いているもの[^]*Figma/.test(d), "ウィジェットで完了 → メイン画面に事前確認（開いている VS Code・Figma は開き直さない）");
  await shot("06-ウィジェットから事前確認");
  await approve();
  log = await dryRun();
  const opens6 = since(log, from, "open-urls");
  ok(since(log, from, "restore").length >= 1 && log.slice(from).every((x) => x.action !== "open-path") && opens6.every((o) => !o.urls.some((u) => u.includes("figma"))), "最小化していた Figma のウィンドウを元に戻して使い、アプリ・Figma を開き直さない");
  ok(opens6.length === 1 && opens6[0].mode === "tabs", "タブ設定の工程：新しいページは1つのウィンドウにまとめて開く");

  // --- 安全：登録していないパス・http(s) 以外の URL は実行しない ---
  const before = (await dryRun()).length;
  const res = await main.evaluate(() =>
    window.desktop.env.apply({ open: [{ kind: "app", label: "x", path: "/usr/bin/evil" }], urls: [{ label: "y", url: "file:///etc/passwd" }], browser_mode: "windows", arrange: [], layout: "none", minimize: [], minimize_window_ids: [] })
  );
  ok(res.length === 0 && (await dryRun()).length === before, "安全：登録していないパス・http(s) 以外の URL は、頼まれても実行しない");

  ok(errors.length === 0, `画面のエラーなし${errors.length ? `（${errors.join(" / ")}）` : ""}`);
  fs.writeFileSync(path.join(OUT, "dry-run-log.json"), JSON.stringify(await dryRun(), null, 2));
} catch (e) {
  failed++;
  console.error("✗ テストが途中で止まりました:", e.message.split("\n")[0]);
} finally {
  await app.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failed} failed`);
console.log(`スクリーンショットと実行記録: ${path.relative(ROOT, OUT)}`);
process.exit(failed ? 1 : 0);
