// 開発用：Vite の開発サーバーを起動し、その URL を Electron で開く（画面の変更は即反映）
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "vite";

await import("./build-electron.mjs");
const server = await createServer({ server: { port: 5173, strictPort: false } });
await server.listen();
const url = server.resolvedUrls?.local?.[0] ?? "http://localhost:5173/";
console.log(`\nVite: ${url}\nElectron を起動します…\n`);

const electron = createRequire(import.meta.url)("electron");
const args = ["."];
if (process.platform === "linux" && process.getuid?.() === 0) args.push("--no-sandbox");
const child = spawn(electron, args, { stdio: "inherit", env: { ...process.env, ELECTRON_START_URL: url.replace(/\/$/, "") } });
child.on("exit", async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
