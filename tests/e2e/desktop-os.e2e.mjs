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
  /** 直近の承認で並べたウィンドウ（rect） */
  const movesSince = (log, from) => log.slice(from).filter((x) => x.action === "move").map((x) => x.detail);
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

  // --- 計画を作り、作業環境を AI（簡易AI）で提案 ---
  await main.goto("app://breakdown/");
  await main.getByRole("textbox", { name: "目標" }).fill("ポートフォリオサイトを作って公開したい");
  await main.getByRole("button", { name: /工程に分解する/ }).click();
  await main.waitForURL(/\/plan$/, { timeout: 20000 });
  await main.getByRole("button", { name: "この計画で確定" }).click();
  await main.getByRole("button", { name: "作業環境をAIで提案" }).click();
  await main.waitForSelector("text=個の工程に作業環境を設定しました");
  const chips = await main.locator("ol > li").evaluateAll((lis) => lis.map((li) => [...li.querySelectorAll("span.rounded-md.bg-secondary")].map((s) => s.textContent).join("+")));
  ok(chips[0] === "" && chips[2] === "" && chips[1].includes("Figma") && chips[3].includes("Visual Studio Code"), "AI提案：PC作業の工程だけに、登録済みツール・参考URLを設定（オフライン工程は空）");
  await main.locator("ol > li").nth(1).getByRole("button", { name: /作業環境を編集/ }).click();
  const editText = await dialogText();
  ok(editText.includes("Visual Studio Code") && editText.includes("Figma") && !editText.includes("Notes"), "編集画面：登録したツールだけが選べる");
  await main.getByRole("dialog").getByText("計画にないウィンドウを最小化する").click();
  await shot("03-作業環境の編集");
  await main.getByRole("dialog").getByRole("button", { name: "保存" }).click();
  await main.waitForTimeout(500);

  // --- チャットで作業環境を変更（下書き → 反映） ---
  const chat = main.locator("aside");
  await chat.getByRole("textbox", { name: "AIへのメッセージ" }).fill("4番目のページはタブでまとめて");
  await chat.getByRole("button", { name: "送信" }).click();
  await chat.getByText("変更案（下書き）").waitFor({ timeout: 10000 });
  const proposal = await chat.locator("li").filter({ hasText: /の作業環境：/ }).last().innerText();
  if (!/ページはタブでまとめる/.test(proposal)) console.log("   proposal:", proposal);
  ok(/作業環境：.*ページはタブでまとめる/.test(proposal), "チャット：「4番目のページはタブでまとめて」→ 作業環境の変更案（下書き）");
  await shot("03b-チャットで作業環境を変更");
  await main.getByRole("button", { name: "変更を反映する" }).click();
  await main.waitForSelector("text=変更を反映しました");
  const chip4 = await main.locator("ol > li").nth(3).innerText();
  ok(chip4.includes("ページはタブ") || !chip4.includes("別ウィンドウ"), "反映後：4番目の作業環境がタブに変わる");

  // --- 工程の開始・完了ごとの事前確認 ---
  await main.getByRole("button", { name: "最初の工程を始める" }).click();
  await main.waitForURL(/\/focus/);
  await main.waitForTimeout(1200);
  ok((await main.getByRole("dialog").count()) === 0, "開くものがない工程（オフライン）では事前確認を出さない");

  await main.getByRole("button", { name: /完了して次へ/ }).click();
  await main.getByText("作業環境を準備しますか？").waitFor({ timeout: 10000 });
  let d = await dialogText();
  ok(d.includes("開くもの") && d.includes("Figma") && d.includes("左右に並べる") && d.includes("ページごとに別ウィンドウで並べる"), "事前確認①：開くもの・並べ方・ページの開き方を、実行する前に一覧表示");
  await main.getByText("Slack - 一般").waitFor({ timeout: 8000 });
  d = await dialogText();
  ok(d.includes("計画にないウィンドウを最小化") && d.includes("Slack") && d.includes("explorer"), "事前確認①：計画にないウィンドウ（Slack・エクスプローラー）を一覧表示");
  await main.getByRole("dialog").getByText("explorer").click(); // エクスプローラーは最小化しない
  ok((await dryRun()).length === 0, "承認するまでは何も実行しない");
  await shot("04-事前確認");
  await main.getByRole("button", { name: "承認して準備する" }).click();
  await main.getByText("作業環境を準備しました").waitFor();
  let log = await dryRun();
  const opens = log.filter((x) => x.action === "open-urls");
  ok(opens.length === 2 && opens.every((o) => o.detail.mode === "windows" && o.detail.urls.length === 1) && opens.some((o) => o.detail.urls[0] === "https://www.figma.com"), "承認後：ページを1つずつ別ウィンドウで開く（タブにまとめない）");
  const rects1 = movesSince(log, 0).map((m) => m.rect);
  ok(rects1.length === 2 && rects1.every(inside) && !overlap(rects1[0], rects1[1]), "承認後：2つのウィンドウを左右に並べ、画面（作業領域）からはみ出さない");
  const mins1 = log.filter((x) => x.action === "minimize").map((x) => x.detail.process);
  ok(mins1.includes("Slack") && !mins1.includes("explorer"), "承認後：チェックした計画外のウィンドウ（Slack）だけを最小化（外したエクスプローラーはそのまま）");
  await shot("05-実行結果");
  await main.getByRole("button", { name: "作業を始める" }).click();

  await main.getByRole("button", { name: /完了して次へ/ }).click();
  await main.getByText("作業環境を準備しますか？").waitFor({ timeout: 10000 });
  d = await dialogText();
  ok(d.includes("最小化するもの（閉じません）") && d.includes("ブラウザ"), "事前確認②：使わなくなったブラウザを「最小化するもの」として表示");
  await shot("06-最小化の事前確認");
  await main.getByRole("button", { name: "承認して準備する" }).click();
  await main.getByText("作業環境を準備しました").waitFor();
  const before2 = log.length;
  log = await dryRun();
  ok(log.slice(before2).filter((x) => x.action === "minimize" && x.detail.process === "chrome").length === 2, "承認後：開いていた2つのブラウザのウィンドウを最小化");
  ok(!/close|kill|quit|terminate/i.test(JSON.stringify(log)), "閉じる・終了する操作は一度も実行していない");
  await main.getByRole("button", { name: "作業を始める" }).click();

  await main.getByRole("button", { name: /完了して次へ/ }).click();
  await main.getByText("作業環境を準備しますか？").waitFor({ timeout: 10000 });
  const before3 = (await dryRun()).length;
  await main.getByRole("button", { name: "承認して準備する" }).click();
  await main.getByText("作業環境を準備しました").waitFor();
  log = await dryRun();
  const step4 = log.slice(before3);
  const moves4 = movesSince(log, before3);
  ok(step4.some((x) => x.action === "open-path" && x.detail === fakeApp) && moves4.some((m) => m.process === "fakecode"), "アプリを登録した場所で開き、プロセス名で並べる");
  ok(step4.filter((x) => x.action === "open-urls").length === 1 && step4.find((x) => x.action === "open-urls").detail.mode === "tabs", "タブ設定の工程：ブラウザは1つのウィンドウにまとめて開く");
  ok(moves4.length === 2 && moves4.every((m) => inside(m.rect)) && !overlap(moves4[0].rect, moves4[1].rect), "アプリとブラウザを左右に並べ、はみ出さない");
  await shot("08-アプリとブラウザ");
  await main.getByRole("button", { name: "作業を始める" }).click();

  // --- フェーズ3：ウィジェットで完了 → メイン画面で事前確認（差分） ---
  await main.getByRole("button", { name: "ウィジェットで続ける" }).click();
  await main.waitForTimeout(1500);
  const widget = app.windows().find((w) => w.url().endsWith("/widget"));
  await widget.getByRole("button", { name: /完了/ }).click();
  await main.getByText("作業環境を準備しますか？").waitFor({ timeout: 15000 });
  d = await dialogText();
  ok(/そのまま使うもの[^]*Visual Studio Code/.test(d) && /開くもの[^]*Figma/.test(d) && !d.includes("最小化するもの"), "ウィジェットで完了 → メイン画面に事前確認（続けて使う VS Code は開き直さず、最小化もしない）");
  await shot("07-ウィジェットから事前確認");
  await main.getByRole("button", { name: "開かずに進む" }).click();

  // --- 安全：登録していないパス・http(s) 以外の URL は実行しない ---
  const before = (await dryRun()).length;
  const res = await main.evaluate(() =>
    window.desktop.env.apply({ open: [{ kind: "app", label: "x", path: "/usr/bin/evil" }, { kind: "url", label: "y", url: "file:///etc/passwd" }], arrange: [], layout: "none", minimize: [] })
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
