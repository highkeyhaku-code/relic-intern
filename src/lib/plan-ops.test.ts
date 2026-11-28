/** フェーズ1・4：変更案（追加・修正・削除・移動・作業環境）の適用と検証 */
import { describe, expect, it } from "vitest";
import { applyOperations, describeOperations, previewOperations, validateOperations } from "./plan-ops";
import { emptyEnvironment, type Step } from "@/types/domain";

const mk = (i: number, status: Step["status"] = "pending"): Step => ({
  id: `s${i}`, project_id: "p", order_index: i, title: `工程${i + 1}`, description: "", work_type: "pc", reference_urls: [], estimated_minutes: 30,
  is_draft: false, status, environment: emptyEnvironment(), resume_note: null, started_at: null, completed_at: null, created_at: "",
});
const steps = [mk(0, "done"), mk(1, "in_progress"), mk(2), mk(3)];
const newEnv = { ...emptyEnvironment(), app_ids: ["code"], open_urls: ["https://a.dev"], window_layout: "split" as const, browser_mode: "tabs" as const, hide_others: true };

describe("作業環境の変更（チャットからの変更案）", () => {
  it("反映すると、その工程の作業環境だけが変わる", () => {
    const out = applyOperations(steps, [{ type: "environment", step_id: "s2", environment: newEnv }], { projectId: "p", isDraft: false });
    expect(out[2].environment).toMatchObject({ app_ids: ["code"], browser_mode: "tabs", hide_others: true });
    expect(out[3].environment.app_ids).toEqual([]);
  });

  it("下書き表示では「修正」の印が付く", () => {
    const preview = previewOperations(steps, [{ type: "environment", step_id: "s2", environment: newEnv }], "p");
    expect(preview[2].change).toBe("modified");
  });

  it("完了済みの工程の作業環境は変えられない", () => {
    expect(validateOperations(steps, [{ type: "environment", step_id: "s0", environment: newEnv }])).toHaveLength(1);
    expect(validateOperations(steps, [{ type: "environment", step_id: "s1", environment: newEnv }])).toHaveLength(0);
  });

  it("変更内容を日本語で説明する", () => {
    const [d] = describeOperations(steps, [{ type: "environment", step_id: "s2", environment: newEnv }], (id) => (id === "code" ? "VS Code" : "?"));
    expect(d.text).toBe("「工程3」の作業環境：VS Code・a.devを開いて左右に並べる・ページはタブでまとめる・他のウィンドウは最小化");
  });
});
