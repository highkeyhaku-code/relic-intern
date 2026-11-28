/**
 * フェーズ1：簡易AI（モック）が日本語の指示を変更案にできるかのテスト
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { mockChat } from "./mock-chat";
import { applyOperations, validateOperations } from "@/lib/plan-ops";
import { emptyEnvironment, type Step } from "@/types/domain";

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});

const mk = (i: number, title: string, status: Step["status"] = "pending"): Step => ({
  id: `s${i}`, project_id: "p", order_index: i, title, description: "", work_type: "pc", reference_urls: [], estimated_minutes: 30,
  is_draft: false, status, environment: emptyEnvironment(), resume_note: null, started_at: null, completed_at: null, created_at: "",
});
const steps = [mk(0, "作りたいものを3行で書き出す", "done"), mk(1, "似たサービスを3つ調べる", "in_progress"), mk(2, "画面のラフを手書きする"), mk(3, "開発環境をセットアップする"), mk(4, "公開して誰か1人に見せる")];

async function say(message: string) {
  const p = mockChat({ goal: "g", steps, current_step_id: "s1", context: "plan", message, history: [] });
  await vi.runAllTimersAsync();
  const r = await p;
  return { ...r, titles: applyOperations(steps, r.operations, { projectId: "p", isDraft: false }).map((s) => s.title), errors: validateOperations(steps, r.operations) };
}

describe("mockChat", () => {
  it("「3番目を削除して」→ 3番目を削除する案", async () => {
    const r = await say("3番目を削除して");
    expect(r.titles).not.toContain("画面のラフを手書きする");
    expect(r.errors).toEqual([]);
  });

  it("「散歩を3番目の後に入れて」→ 3番目の後に追加", async () => {
    const r = await say("散歩を3番目の後に入れて");
    expect(r.titles[3]).toBe("散歩");
  });

  it("完了済みの工程は変更しない", async () => {
    const r = await say("1番目を削除");
    expect(r.operations).toEqual([]);
    expect(r.reply).toContain("完了");
  });

  it("進行中の工程は削除しない", async () => {
    const r = await say("2番目を削除して");
    expect(r.operations).toEqual([]);
  });

  it("「4番目を細かく分けて」→ 3つに分割", async () => {
    const r = await say("４番目をもっと細かく分けて");
    expect(r.titles.filter((t) => t.startsWith("開発環境をセットアップする："))).toHaveLength(3);
  });
});
