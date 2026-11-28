import { ai } from "@/lib/ai";
import { normalizeEnv } from "@/lib/environment";
import type { ProjectWithSteps, StepEnvironment, Tool } from "@/types/domain";

/**
 * AI に作業環境を提案してもらい、工程ごとの環境に変換する
 * 安全原則：登録済みツールと、その工程の参考URLの範囲だけを受け付ける（それ以外は捨てる）
 */
export async function suggestEnvironments(project: ProjectWithSteps, tools: Tool[]): Promise<Record<string, StepEnvironment>> {
  const targets = project.steps.filter((s) => s.status !== "done");
  const result = await ai.suggestEnvironment({
    goal: project.goal,
    steps: targets.map(({ id, title, description, work_type, reference_urls }) => ({ id, title, description, work_type, reference_urls })),
    tools: tools.map(({ id, name, kind, url }) => ({ id, name, kind, url })),
  });
  const toolIds = new Set(tools.map((t) => t.id));
  const envs: Record<string, StepEnvironment> = {};
  for (const e of result.environments) {
    const step = targets.find((s) => s.id === e.step_id);
    if (!step) continue;
    const refs = new Set(step.reference_urls.map((r) => r.url));
    const app_ids = [...new Set(e.tool_ids.filter((id) => toolIds.has(id)))].slice(0, 4);
    const open_urls = [...new Set(e.urls.filter((u) => refs.has(u)))].slice(0, 3);
    const count = app_ids.length + open_urls.length;
    envs[step.id] = normalizeEnv({
      ...step.environment,
      app_ids,
      open_urls,
      window_layout: count === 0 ? null : e.layout === "none" ? "none" : count === 1 ? "focus" : e.layout,
    });
  }
  return envs;
}
