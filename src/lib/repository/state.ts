/**
 * プロジェクトの状態遷移（純粋関数）
 * 保存先（localStorage / Supabase）に関係なく、ここで「次の状態」を計算する。
 * 各リポジトリは「読み込み → ここで計算 → まとめて保存」するだけ。
 */
import { emptyEnvironment, type ChatMessage, type GeneratedStep, type Project, type ProjectStatus, type Step, type StepEnvironment } from "@/types/domain";
import { applyOperations, validateOperations } from "@/lib/plan-ops";
import { uid } from "@/lib/id";

export interface ProjectState {
  project: Project;
  steps: Step[];
}

const now = () => new Date().toISOString();
const clone = (s: ProjectState): ProjectState => ({ project: { ...s.project }, steps: s.steps.map((x) => ({ ...x })) });
const sorted = (steps: Step[]) => [...steps].sort((a, b) => a.order_index - b.order_index);

/** AI が最初の分解と同時に提案した作業環境 → 工程の環境 */
function envFromGenerated(g: GeneratedStep) {
  const e = g.environment;
  if (!e) return emptyEnvironment();
  const count = e.tool_ids.length + e.urls.length;
  return {
    ...emptyEnvironment(),
    app_ids: e.tool_ids,
    open_urls: e.urls,
    window_layout: count === 0 ? null : e.layout === "split" && count === 1 ? ("focus" as const) : e.layout,
    browser_mode: e.browser_mode,
    suggested_tools: e.suggested_tools,
  };
}

export function toSteps(projectId: string, generated: GeneratedStep[]): Step[] {
  return generated.map((g, i) => ({
    id: uid(),
    project_id: projectId,
    order_index: i,
    title: g.title,
    description: g.description,
    work_type: g.work_type,
    reference_urls: g.reference_urls,
    estimated_minutes: g.estimated_minutes,
    is_draft: true,
    status: "pending",
    environment: envFromGenerated(g),
    resume_note: null,
    started_at: null,
    completed_at: null,
    created_at: now(),
  }));
}

export function newDraftProject(goal: string, title: string, generated: GeneratedStep[], userId: string | null): ProjectState {
  const id = uid();
  return {
    project: {
      id,
      user_id: userId,
      goal,
      title,
      status: "drafting",
      current_step_id: null,
      draft_revision: 1,
      confirmed_at: null,
      completed_at: null,
      created_at: now(),
      updated_at: now(),
    },
    steps: toSteps(id, generated),
  };
}

export function replaceDraftSteps(state: ProjectState, generated: GeneratedStep[]): ProjectState {
  if (state.project.status !== "drafting") throw new Error("確定済みの計画は作り直せません");
  return { project: { ...state.project, draft_revision: state.project.draft_revision + 1 }, steps: toSteps(state.project.id, generated) };
}

export function confirmDraft(state: ProjectState): ProjectState {
  const s = clone(state);
  s.steps.forEach((x) => (x.is_draft = false));
  s.project.status = "ready";
  s.project.confirmed_at = now();
  return s;
}

export function revertToDraft(state: ProjectState): ProjectState {
  if (state.project.status !== "ready") throw new Error("工程を開始した後は下書きに戻せません");
  const s = clone(state);
  s.steps.forEach((x) => (x.is_draft = true));
  s.project.status = "drafting";
  s.project.confirmed_at = null;
  return s;
}

export function startNextStep(state: ProjectState): ProjectState {
  const s = clone(state);
  const next = sorted(s.steps).find((x) => x.status === "pending");
  if (!next) return s;
  next.status = "in_progress";
  next.started_at = now();
  s.project.current_step_id = next.id;
  s.project.status = "active";
  return s;
}

export function completeCurrentStep(state: ProjectState): ProjectState {
  const s = clone(state);
  const steps = sorted(s.steps);
  const cur = steps.find((x) => x.id === s.project.current_step_id);
  if (cur) {
    cur.status = "done";
    cur.completed_at = now();
  }
  const next = steps.find((x) => x.status === "pending");
  if (next) {
    next.status = "in_progress";
    next.started_at = now();
    s.project.current_step_id = next.id;
  } else {
    s.project.current_step_id = null;
    s.project.status = "completed";
    s.project.completed_at = now();
  }
  return s;
}

export function undoLastComplete(state: ProjectState): ProjectState {
  const s = clone(state);
  const done = sorted(s.steps).filter((x) => x.status === "done");
  const last = done[done.length - 1];
  if (!last) return s;
  const cur = s.steps.find((x) => x.id === s.project.current_step_id);
  if (cur) {
    cur.status = "pending";
    cur.started_at = null;
  }
  last.status = "in_progress";
  last.completed_at = null;
  s.project.current_step_id = last.id;
  s.project.status = "active";
  s.project.completed_at = null;
  return s;
}

/** アーカイブを戻すときの状態（進み具合から復元） */
function statusFromProgress(p: Project): ProjectStatus {
  if (p.completed_at) return "completed";
  if (p.current_step_id) return "active";
  if (p.confirmed_at) return "ready";
  return "drafting";
}

export function setArchived(state: ProjectState, archived: boolean): ProjectState {
  const s = clone(state);
  s.project.status = archived ? "archived" : statusFromProgress(s.project);
  return s;
}

/** フェーズ4：工程ごとの作業環境（開くツール・URL・整列）を設定。完了済みの工程は変えない */
export function setStepEnvironments(state: ProjectState, envs: Record<string, StepEnvironment>): ProjectState {
  const s = clone(state);
  for (const step of s.steps) {
    const env = envs[step.id];
    if (env && step.status !== "done") step.environment = { ...emptyEnvironment(), ...env };
  }
  return s;
}

export function applyProposal(state: ProjectState, message: ChatMessage): { state: ProjectState; message: ChatMessage } {
  if (!message.operations || message.proposal_status !== "pending") throw new Error("反映できる変更案がありません");
  const steps = sorted(state.steps);
  const errors = validateOperations(steps, message.operations);
  if (errors.length) throw new Error(errors[0]);
  const idMap = new Map<string, string>();
  const applied = applyOperations(steps, message.operations, {
    projectId: state.project.id,
    isDraft: state.project.status === "drafting",
    idFor: (op) => {
      if (!idMap.has(op.temp_id)) idMap.set(op.temp_id, uid());
      return idMap.get(op.temp_id)!;
    },
  });
  return {
    state: { project: { ...state.project }, steps: applied },
    message: { ...message, proposal_status: "applied", snapshot: steps.map((x) => ({ ...x })) },
  };
}

export function revertProposal(state: ProjectState, message: ChatMessage): { state: ProjectState; message: ChatMessage } {
  if (!message.snapshot || message.proposal_status !== "applied") throw new Error("取り消せる変更がありません");
  // 反映後に作業が進んでいたら、進捗を壊さないよう取り消さない
  const progressed = state.steps.some((x) => {
    const before = message.snapshot!.find((b) => b.id === x.id);
    return x.status !== (before?.status ?? "pending");
  });
  if (progressed || state.project.status === "completed") throw new Error("反映後に作業が進んだため取り消せません");
  return {
    state: { project: { ...state.project }, steps: message.snapshot.map((x) => ({ ...x, is_draft: state.project.status === "drafting" })) },
    message: { ...message, proposal_status: "reverted", snapshot: null },
  };
}
