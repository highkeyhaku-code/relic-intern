/**
 * localStorage 版リポジトリ（MVP）
 * フェーズ2で supabase-repository.ts を作り、lib/repository/index.ts の1行を差し替える。
 */
import { emptyEnvironment, type ChatMessage, type GeneratedStep, type Project, type ProjectWithSteps, type Step } from "@/types/domain";
import { applyOperations, validateOperations } from "@/lib/plan-ops";
import type { ProjectRepository } from "./types";

const KEY = "breakdown-engine:v1";

interface Store {
  projects: Project[];
  steps: Step[];
  messages: ChatMessage[];
}

const uid = () => (crypto?.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
const now = () => new Date().toISOString();

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Store>;
      // MVP 時点のデータ（messages なし）もそのまま読めるようにする
      return { projects: parsed.projects ?? [], steps: parsed.steps ?? [], messages: parsed.messages ?? [] };
    }
  } catch {
    /* 壊れていたら初期化 */
  }
  return { projects: [], steps: [], messages: [] };
}

function save(store: Store) {
  localStorage.setItem(KEY, JSON.stringify(store));
}

function withSteps(store: Store, project: Project): ProjectWithSteps {
  const steps = store.steps.filter((s) => s.project_id === project.id).sort((a, b) => a.order_index - b.order_index);
  return { ...project, steps: steps.map((s) => ({ ...s })) };
}

function mutate(projectId: string, fn: (store: Store, project: Project, steps: Step[]) => void): ProjectWithSteps {
  const store = load();
  const project = store.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("プロジェクトが見つかりません");
  const steps = store.steps.filter((s) => s.project_id === projectId).sort((a, b) => a.order_index - b.order_index);
  fn(store, project, steps);
  project.updated_at = now();
  save(store);
  return withSteps(store, project);
}

function toSteps(projectId: string, generated: GeneratedStep[]): Step[] {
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
    environment: emptyEnvironment(),
    resume_note: null,
    started_at: null,
    completed_at: null,
    created_at: now(),
  }));
}

export const localRepository: ProjectRepository = {
  async listProjects() {
    return load().projects.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  },

  async getProject(id) {
    const store = load();
    const p = store.projects.find((x) => x.id === id);
    return p ? withSteps(store, p) : null;
  },

  async getActiveProject() {
    const store = load();
    const p = store.projects
      .filter((x) => x.status !== "completed" && x.status !== "archived")
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
    return p ? withSteps(store, p) : null;
  },

  async createDraftProject(goal, title, generated) {
    const store = load();
    const project: Project = {
      id: uid(),
      user_id: null,
      goal,
      title,
      status: "drafting",
      current_step_id: null,
      draft_revision: 1,
      confirmed_at: null,
      completed_at: null,
      created_at: now(),
      updated_at: now(),
    };
    store.projects.push(project);
    store.steps.push(...toSteps(project.id, generated));
    save(store);
    return withSteps(store, project);
  },

  async replaceDraftSteps(projectId, generated) {
    return mutate(projectId, (store, project) => {
      if (project.status !== "drafting") throw new Error("確定済みの計画は作り直せません");
      store.steps = store.steps.filter((s) => s.project_id !== projectId);
      store.steps.push(...toSteps(projectId, generated));
      project.draft_revision += 1;
    });
  },

  async confirmDraft(projectId) {
    return mutate(projectId, (_s, project, steps) => {
      steps.forEach((s) => (s.is_draft = false));
      project.status = "ready";
      project.confirmed_at = now();
    });
  },

  async revertToDraft(projectId) {
    return mutate(projectId, (_s, project, steps) => {
      if (project.status !== "ready") throw new Error("工程を開始した後は下書きに戻せません");
      steps.forEach((s) => (s.is_draft = true));
      project.status = "drafting";
      project.confirmed_at = null;
    });
  },

  async startNextStep(projectId) {
    return mutate(projectId, (_s, project, steps) => {
      const next = steps.find((s) => s.status === "pending");
      if (!next) return;
      next.status = "in_progress";
      next.started_at = now();
      project.current_step_id = next.id;
      project.status = "active";
    });
  },

  async completeCurrentStep(projectId) {
    return mutate(projectId, (_s, project, steps) => {
      const cur = steps.find((s) => s.id === project.current_step_id);
      if (cur) {
        cur.status = "done";
        cur.completed_at = now();
      }
      const next = steps.find((s) => s.status === "pending");
      if (next) {
        next.status = "in_progress";
        next.started_at = now();
        project.current_step_id = next.id;
      } else {
        project.current_step_id = null;
        project.status = "completed";
        project.completed_at = now();
      }
    });
  },

  async undoLastComplete(projectId) {
    return mutate(projectId, (_s, project, steps) => {
      const done = steps.filter((s) => s.status === "done");
      const last = done[done.length - 1];
      if (!last) return;
      const cur = steps.find((s) => s.id === project.current_step_id);
      if (cur) {
        cur.status = "pending";
        cur.started_at = null;
      }
      last.status = "in_progress";
      last.completed_at = null;
      project.current_step_id = last.id;
      project.status = "active";
      project.completed_at = null;
    });
  },

  async deleteProject(projectId) {
    const store = load();
    store.projects = store.projects.filter((p) => p.id !== projectId);
    store.steps = store.steps.filter((s) => s.project_id !== projectId);
    store.messages = store.messages.filter((m) => m.project_id !== projectId);
    save(store);
  },

  async updateStep(stepId, patch) {
    const store = load();
    const s = store.steps.find((x) => x.id === stepId);
    if (s) Object.assign(s, patch);
    save(store);
  },

  async listMessages(projectId) {
    return load()
      .messages.filter((m) => m.project_id === projectId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  },

  async addMessage(input) {
    const store = load();
    if (input.operations?.length) {
      store.messages.forEach((m) => {
        if (m.project_id === input.project_id && m.proposal_status === "pending") m.proposal_status = "superseded";
      });
    }
    const message: ChatMessage = { ...input, id: uid(), created_at: now() };
    store.messages.push(message);
    save(store);
    return { ...message };
  },

  async applyProposal(projectId, messageId) {
    const target = load().messages.find((m) => m.id === messageId);
    if (!target?.operations || target.proposal_status !== "pending") throw new Error("反映できる変更案がありません");
    const ops = target.operations;
    const project = mutate(projectId, (st, p, steps) => {
      const errors = validateOperations(steps, ops);
      if (errors.length) throw new Error(errors[0]);
      const idMap = new Map<string, string>();
      const applied = applyOperations(steps, ops, {
        projectId,
        isDraft: p.status === "drafting",
        idFor: (op) => {
          if (!idMap.has(op.temp_id)) idMap.set(op.temp_id, uid());
          return idMap.get(op.temp_id)!;
        },
      });
      st.steps = [...st.steps.filter((s) => s.project_id !== projectId), ...applied];
      const m = st.messages.find((x) => x.id === messageId)!;
      m.snapshot = steps.map((s) => ({ ...s }));
      m.proposal_status = "applied";
    });
    const updated = load().messages.find((m) => m.id === messageId)!;
    return { project, message: { ...updated } };
  },

  async discardProposal(messageId) {
    const store = load();
    const m = store.messages.find((x) => x.id === messageId);
    if (!m) throw new Error("メッセージが見つかりません");
    if (m.proposal_status === "pending") m.proposal_status = "discarded";
    save(store);
    return { ...m };
  },

  async revertProposal(projectId, messageId) {
    const project = mutate(projectId, (st, p, steps) => {
      const m = st.messages.find((x) => x.id === messageId);
      if (!m?.snapshot || m.proposal_status !== "applied") throw new Error("取り消せる変更がありません");
      // 反映後に作業が進んでいたら、進捗を壊さないよう取り消さない
      const progressed = steps.some((s) => {
        const before = m.snapshot!.find((b) => b.id === s.id);
        return s.status !== (before?.status ?? "pending");
      });
      if (progressed || p.status === "completed") throw new Error("反映後に作業が進んだため取り消せません");
      st.steps = [...st.steps.filter((s) => s.project_id !== projectId), ...m.snapshot.map((s) => ({ ...s, is_draft: p.status === "drafting" }))];
      m.proposal_status = "reverted";
      m.snapshot = null;
    });
    const updated = load().messages.find((m) => m.id === messageId)!;
    return { project, message: { ...updated } };
  },
};

export function clearLocalData() {
  localStorage.removeItem(KEY);
}
