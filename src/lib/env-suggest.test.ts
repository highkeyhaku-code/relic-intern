/**
 * フェーズ4：AIの作業環境の提案を、登録済みツールと参考URLの範囲に絞るテスト
 */
import { describe, expect, it, vi } from "vitest";
import { emptyEnvironment, type ProjectWithSteps, type Step, type Tool } from "@/types/domain";

// AI の返答を差し替える（登録外のツールや、作られた URL を混ぜる）
vi.mock("@/lib/ai", () => ({
  ai: {
    suggestEnvironment: async () => ({
      environments: [
        { step_id: "s1", tool_ids: ["code", "not-registered"], urls: ["https://ref.example.com", "https://invented.example.com"], layout: "split" },
        { step_id: "s2", tool_ids: ["code"], urls: [], layout: "split" },
        { step_id: "done-step", tool_ids: ["code"], urls: [], layout: "focus" },
        { step_id: "unknown", tool_ids: ["code"], urls: [], layout: "focus" },
      ],
    }),
  },
}));

const { suggestEnvironments } = await import("./env-suggest");

const step = (id: string, status: Step["status"], urls: string[] = []): Step => ({
  id,
  project_id: "p",
  order_index: 0,
  title: id,
  description: "",
  work_type: "pc",
  reference_urls: urls.map((url) => ({ title: "参考", url })),
  estimated_minutes: 10,
  is_draft: false,
  status,
  environment: emptyEnvironment(),
  resume_note: null,
  started_at: null,
  completed_at: null,
  created_at: "",
});
const project = { id: "p", goal: "g", steps: [step("s1", "pending", ["https://ref.example.com"]), step("s2", "pending"), step("done-step", "done")] } as unknown as ProjectWithSteps;
const tools: Tool[] = [{ id: "code", user_id: null, kind: "app", name: "VS Code", url: null, created_at: "" }];

describe("suggestEnvironments", () => {
  it("登録していないツールと、参考URLにない URL は捨てる", async () => {
    const envs = await suggestEnvironments(project, tools);
    expect(envs.s1.app_ids).toEqual(["code"]);
    expect(envs.s1.open_urls).toEqual(["https://ref.example.com"]);
  });

  it("開くものが1つなら「大きく表示」に直す", async () => {
    const envs = await suggestEnvironments(project, tools);
    expect(envs.s2.window_layout).toBe("focus");
  });

  it("完了済みの工程・存在しない工程には設定しない", async () => {
    const envs = await suggestEnvironments(project, tools);
    expect(Object.keys(envs).sort()).toEqual(["s1", "s2"]);
  });
});

describe("sanitizeGeneratedSteps（最初の分解で提案された作業環境）", async () => {
  const { sanitizeGeneratedSteps } = await import("./env-suggest");
  const gen = (env: NonNullable<import("@/types/domain").GeneratedStep["environment"]>) => ({
    title: "t", description: "", work_type: "pc" as const, estimated_minutes: 10,
    reference_urls: [{ title: "参考", url: "https://ref.example.com" }],
    environment: env,
  });

  it("登録済みツール・参考URLだけ残し、新しいツールの提案は登録済みと同名を除く", () => {
    const [s] = sanitizeGeneratedSteps(
      [gen({
        tool_ids: ["code", "ghost"],
        urls: ["https://ref.example.com", "https://invented.example.com"],
        layout: "split",
        browser_mode: null,
        suggested_tools: [
          { name: "VS Code", kind: "app", url: null, reason: "登録済みと同じ" },
          { name: "Claude", kind: "site", url: "https://claude.ai", reason: "下書きをAIに" },
          { name: "怪しいサイト", kind: "site", url: "javascript:alert(1)", reason: "x" },
        ],
      })],
      tools
    );
    expect(s.environment?.tool_ids).toEqual(["code"]);
    expect(s.environment?.urls).toEqual(["https://ref.example.com"]);
    expect(s.environment?.suggested_tools.map((t) => t.name)).toEqual(["Claude"]);
  });
});
