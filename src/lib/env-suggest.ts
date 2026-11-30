import { ai } from "@/lib/ai";
import { normalizeEnv } from "@/lib/environment";
import type { GeneratedStep, ProjectWithSteps, StepEnvironment, SuggestedTool, Tool } from "@/types/domain";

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
  const registered = new Set(tools.map((t) => t.name.trim().toLowerCase()));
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
      suggested_tools: cleanSuggestions(e.suggested_tools ?? [], registered),
    });
  }
  return envs;
}

/**
 * 最初の分解（工程の生成）と同時に AI が提案した作業環境を整える
 * - 登録済みツール・その工程の参考URL だけを残す
 * - 新しいツールの提案は、登録済みと同じ名前を除き、サイトは https の URL だけ、1工程2件まで
 */
export function sanitizeGeneratedSteps(steps: GeneratedStep[], tools: Tool[]): GeneratedStep[] {
  const toolIds = new Set(tools.map((t) => t.id));
  const registered = new Set(tools.map((t) => t.name.trim().toLowerCase()));
  return steps.map((s) => {
    const e = s.environment;
    if (!e) return s;
    const refs = new Set(s.reference_urls.map((r) => r.url));
    return {
      ...s,
      environment: {
        tool_ids: [...new Set(e.tool_ids.filter((id) => toolIds.has(id)))].slice(0, 4),
        urls: [...new Set(e.urls.filter((u) => refs.has(u)))].slice(0, 3),
        layout: e.layout,
        browser_mode: e.browser_mode,
        suggested_tools: cleanSuggestions(e.suggested_tools ?? [], registered),
      },
    };
  });
}

export function cleanSuggestions(list: SuggestedTool[], registered: Set<string>): SuggestedTool[] {
  const seen = new Set<string>();
  return list
    .filter((t) => {
      const key = t.name.trim().toLowerCase();
      if (!key || registered.has(key) || seen.has(key)) return false;
      seen.add(key);
      return t.kind === "app" ? true : typeof t.url === "string" && /^https:\/\/\S+\.\S+/.test(t.url);
    })
    .slice(0, 2)
    .map((t) => ({ name: t.name.slice(0, 40), kind: t.kind === "site" ? "site" : "app", url: t.kind === "site" ? t.url : null, reason: t.reason.slice(0, 120) }));
}
