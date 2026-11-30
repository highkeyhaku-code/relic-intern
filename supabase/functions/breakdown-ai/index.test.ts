/**
 * Edge Function（breakdown-ai）のテスト
 * 本物の Anthropic API・Supabase は使わず、手元に立てた「偽の API」と「偽のログイン確認」で動かす。
 * 確認すること：ログイン必須、AI に送る内容、AI の出力の変換、守れない変更・登録外ツール・作られた URL の除外、エラー
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

type Seen = { headers: http.IncomingHttpHeaders; body: Record<string, any> };
const seen: Seen[] = [];
let mode: "ok" | "refusal" | "500" = "ok";
let handler: (req: Request) => Promise<Response>;
const envs: Record<string, string> = {};
let server: http.Server;

/** 偽の Claude の返答（システムプロンプトでどの機能か判断） */
function fakeOutput(system: string) {
  if (system.includes("作業環境の設計担当"))
    return {
      environments: [
        { step: "S1", tools: ["T1", "T9"], urls: ["https://developer.mozilla.org/ja/", "https://invented.example.com"], layout: "split" },
        { step: "S2", tools: [], urls: [], layout: "none" },
        { step: "S7", tools: ["T2"], urls: [], layout: "focus" },
      ],
    };
  if (system.includes("会話で調整"))
    return {
      reply: "2番目を分けます。よければ『反映する』を押してください。",
      operations: [
        { type: "update", target: "S2", patch: { title: "調べる：準備", description: null, work_type: null, estimated_minutes: 10 } },
        { type: "add", temp_id: "N1", after: "S2", step: { title: "調べる：15分", description: "やる", work_type: "pc", estimated_minutes: 15, reference_urls: [] } },
        { type: "add", temp_id: "N2", after: "N1", step: { title: "調べる：まとめ", description: "まとめる", work_type: "offline", estimated_minutes: 10, reference_urls: [] } },
        { type: "remove", target: "S1" }, // 完了済み → 除外
        { type: "remove", target: "S2" }, // 進行中 → 除外
        { type: "move", target: "S4", after: null }, // 開始済みより前 → 除外
        { type: "move", target: "S4", after: "S2" }, // OK
        { type: "remove", target: "S9" }, // 存在しない → 除外
        // 作業環境：登録外ツール（T9）・参考URLにない URL は除外
        { type: "environment", target: "S3", tools: ["T1", "T9"], urls: ["https://ref.dev/", "https://invented.example.com"], layout: "split", browser_mode: "tabs", hide_others: true },
        { type: "environment", target: "S1", tools: ["T1"], urls: [], layout: "focus", browser_mode: "tabs", hide_others: false }, // 完了済み → 除外
      ],
    };
  return {
    title: "ポートフォリオを公開",
    steps: [
      { title: "作りたいものを3行で書く", description: "紙に書く", work_type: "offline", estimated_minutes: 10, reference_urls: [] },
      {
        title: "似たサイトを調べる",
        description: "3つ見る",
        work_type: "pc",
        estimated_minutes: 30,
        reference_urls: [
          { title: "検索", url: "https://www.google.com/search?q=portfolio" },
          { title: "危険なURL", url: "javascript:alert(1)" },
          { title: "http", url: "http://x.com" },
        ],
        environment: {
          tools: ["T1", "T9"],
          urls: ["https://www.google.com/search?q=portfolio", "https://invented.example.com"],
          layout: "split",
          browser_mode: "windows",
          suggested_tools: [
            { name: "Claude", kind: "site", url: "https://claude.ai", reason: "下調べの要約を AI に任せると速い" },
            { name: "VS Code", kind: "app", url: null, reason: "登録済みと同じなので除外される" },
            { name: "怪しい", kind: "site", url: "javascript:alert(1)", reason: "除外される" },
          ],
        },
      },
      { title: "公開する", description: "デプロイ", work_type: "pc", estimated_minutes: 30.4, reference_urls: [] },
    ],
  };
}

beforeAll(async () => {
  server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    if (req.url?.startsWith("/auth/v1/user")) {
      const okUser = req.headers.authorization === "Bearer good-token";
      res.writeHead(okUser ? 200 : 401, { "content-type": "application/json" });
      return res.end(JSON.stringify(okUser ? { id: "u1", aud: "authenticated" } : { msg: "invalid" }));
    }
    if (req.url?.startsWith("/v1/messages")) {
      const body = JSON.parse(raw);
      seen.push({ headers: req.headers, body });
      if (mode === "500") {
        res.writeHead(500, { "content-type": "application/json" });
        return res.end(JSON.stringify({ type: "error", error: { type: "api_error", message: "x" } }));
      }
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(
        JSON.stringify({
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: body.model,
          content: [{ type: "text", text: JSON.stringify(fakeOutput(body.system)) }],
          stop_reason: mode === "refusal" ? "refusal" : "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        })
      );
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  Object.assign(envs, { SUPABASE_URL: base, SUPABASE_ANON_KEY: "anon", ANTHROPIC_API_KEY: " test-key\n", ANTHROPIC_WORKSPACE_ID: "wrkspc_test" });
  process.env.ANTHROPIC_BASE_URL = base;
  (globalThis as any).Deno = { env: { get: (k: string) => envs[k] }, serve: (h: typeof handler) => (handler = h) };
  await import("./index");
});

afterAll(() => server.close());

async function call(body: unknown, token = "good-token") {
  const r = await handler(new Request("http://x/", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: r.status, body: (await r.json()) as any, cors: r.headers.get("access-control-allow-origin") };
}

describe("共通", () => {
  it("CORS のプリフライトに応答する", async () => {
    const r = await handler(new Request("http://x/", { method: "OPTIONS" }));
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-headers")).toContain("authorization");
  });

  it("未ログインは 401", async () => {
    expect((await call({ action: "breakdown", goal: "x" }, "bad")).status).toBe(401);
  });

  it("不明な action・長すぎる目標は 400", async () => {
    expect((await call({ action: "nope" })).status).toBe(400);
    expect((await call({ action: "breakdown", goal: "あ".repeat(201) })).status).toBe(400);
  });
});

describe("action: breakdown（工程分解）", () => {
  it("Claude Opus 5.5・JSONスキーマ固定・フォールバック有効で呼ぶ", async () => {
    const r = await call({ action: "breakdown", goal: "ポートフォリオを作りたい", revision: 2, hint: "もっと細かく", previous_titles: ["A", "B"] });
    const req = seen.at(-1)!;
    expect(r.status).toBe(200);
    expect(req.body.model).toBe("claude-opus-5-5");
    expect(req.body.output_config.format.type).toBe("json_schema");
    expect(req.body.fallbacks).toBe("default");
    expect(String(req.headers["anthropic-beta"])).toContain("server-side-fallback-2026-07-01");
    expect(req.headers["anthropic-workspace-id"]).toBe("wrkspc_test");
    expect(req.body.messages[0].content).toContain("2案目");
    expect(req.body.messages[0].content).toContain("1. A");
  });

  it("登録済みツールを渡し、工程ごとの作業環境と新しいツールの提案を返す（登録外・作られたURL・登録済みと同名の提案は除外）", async () => {
    const r = await call({ action: "breakdown", goal: "g", tools: [{ id: "tool-code", name: "VS Code", kind: "app", url: null }] });
    const content = seen.at(-1)!.body.messages[0].content as string;
    expect(content).toContain("T1 [app] VS Code");
    expect(content).not.toContain("tool-code");
    expect(seen.at(-1)!.body.system).toContain("汎用AI");
    expect(r.body.steps[1].environment).toEqual({
      tool_ids: ["tool-code"],
      urls: ["https://www.google.com/search?q=portfolio"],
      layout: "split",
      browser_mode: "windows",
      suggested_tools: [{ name: "Claude", kind: "site", url: "https://claude.ai", reason: "下調べの要約を AI に任せると速い" }],
    });
  });

  it("https 以外の参考URLを除外し、分数を整数にする", async () => {
    const r = await call({ action: "breakdown", goal: "g" });
    expect(r.body.steps[1].reference_urls.map((u: any) => u.url)).toEqual(["https://www.google.com/search?q=portfolio"]);
    expect(r.body.steps[2].estimated_minutes).toBe(30);
  });
});

describe("action: chat（計画の調整）", () => {
  const steps = [
    { id: "id-1", title: "書く", description: "", work_type: "offline", estimated_minutes: 10, status: "done" },
    { id: "id-2", title: "調べる", description: "", work_type: "pc", estimated_minutes: 30, status: "in_progress" },
    { id: "id-3", title: "作る", description: "", work_type: "pc", estimated_minutes: 60, status: "pending", reference_urls: [{ title: "参考", url: "https://ref.dev/" }], environment: { app_ids: [], open_urls: [], window_layout: null } },
    { id: "id-4", title: "公開する", description: "", work_type: "pc", estimated_minutes: 30, status: "pending" },
  ];

  const tools = [{ id: "tool-code", name: "VS Code", kind: "app", url: null }];

  it("工程は S1…、ツールは T1… の参照IDで渡し、実IDは AI に送らない", async () => {
    await call({ action: "chat", goal: "g", message: "2番目を細かく", context: "focus", steps, current_step_id: "id-2", history: [], tools });
    const content = seen.at(-1)!.body.messages[0].content as string;
    expect(content).toContain("S2 [in_progress] 調べる");
    expect(content).toContain("T1 [app] VS Code");
    expect(content).toContain("参考URL: https://ref.dev/");
    expect(content).not.toContain("id-2");
    expect(content).not.toContain("tool-code");
  });

  it("作業環境の変更：登録外ツール・参考URLにない URL・完了済みの工程を除外する", async () => {
    const r = await call({ action: "chat", goal: "g", message: "3番目は VS Code とタブで", context: "plan", steps, current_step_id: "id-2", history: [], tools });
    const envOps = r.body.operations.filter((o: any) => o.type === "environment");
    expect(envOps).toHaveLength(1);
    expect(envOps[0].step_id).toBe("id-3");
    expect(envOps[0].environment).toMatchObject({ app_ids: ["tool-code"], open_urls: ["https://ref.dev/"], window_layout: "split", browser_mode: "tabs", hide_others: true });
  });

  it("完了済みの変更・進行中の削除・開始済みより前・存在しない工程を除外する", async () => {
    const r = await call({ action: "chat", goal: "g", message: "2番目を細かく", context: "plan", steps, current_step_id: "id-2", history: [], tools });
    const ops = r.body.operations;
    expect(ops.map((o: any) => o.type)).toEqual(["update", "add", "add", "move", "environment"]);
    expect(ops[0]).toMatchObject({ step_id: "id-2", patch: { title: "調べる：準備", estimated_minutes: 10 } });
    expect(ops[2].after_step_id).toBe(ops[1].temp_id); // 同じ返答の新規工程の後ろに続けられる
    expect(r.body.reply).toContain("一部を除外");
  });
});

describe("action: environment（作業環境の提案・フェーズ4）", () => {
  const body = {
    action: "environment",
    goal: "g",
    steps: [
      { id: "id-1", title: "1画面を作る", description: "", work_type: "pc", reference_urls: [{ title: "MDN", url: "https://developer.mozilla.org/ja/" }] },
      { id: "id-2", title: "ラフを描く", description: "", work_type: "offline", reference_urls: [] },
    ],
    tools: [
      { id: "tool-code", name: "VS Code", kind: "app", url: null },
      { id: "tool-figma", name: "Figma", kind: "site", url: "https://www.figma.com" },
    ],
  };

  it("ツールは T1… の参照IDで渡し、実ID（とPC内のパス）は送らない", async () => {
    await call(body);
    const content = seen.at(-1)!.body.messages[0].content as string;
    expect(content).toContain("T1 [app] VS Code");
    expect(content).not.toContain("tool-code");
  });

  it("登録外のツール（T9）・AIが作ったURL・存在しない工程（S7）を除外する", async () => {
    const r = await call(body);
    expect(r.body.environments).toHaveLength(2);
    expect(r.body.environments[0]).toMatchObject({ step_id: "id-1", tool_ids: ["tool-code"], urls: ["https://developer.mozilla.org/ja/"], layout: "split" });
  });

  it("ツールが1つも登録されていなければ 400", async () => {
    expect((await call({ ...body, tools: [] })).status).toBe(400);
  });
});

describe("エラー", () => {
  it("安全上の理由で断られたら 422（日本語メッセージ）", async () => {
    mode = "refusal";
    const r = await call({ action: "breakdown", goal: "x" });
    mode = "ok";
    expect(r.status).toBe(422);
  });

  it("Anthropic 側の 500 は 502（日本語メッセージ）", async () => {
    mode = "500";
    const r = await call({ action: "breakdown", goal: "x" });
    mode = "ok";
    expect(r.status).toBe(502);
    expect(r.body.error).toContain("AIサービス");
  });

  it("APIキー未設定を案内する", async () => {
    envs.ANTHROPIC_API_KEY = "";
    const r = await call({ action: "breakdown", goal: "x" });
    expect(r.body.error).toContain("APIキー");
  });
});
