/**
 * localStorage 版リポジトリ（MVP）
 * フェーズ2で supabase-repository.ts を作り、lib/repository/index.ts の1行を差し替える。
 */
import { emptyEnvironment, type GeneratedStep, type Project, type ProjectWithSteps, type Step } from "@/types/domain";
import type { ProjectRepository } from "./types";

const KEY = "breakdown-engine:v1";

interface Store {
  projects: Project[];
  steps: Step[];
}

const uid = () => (crypto?.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
const now = () => new Date().toISOString();

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Store;
  } catch {
    /* 壊れていたら初期化 */
  }
  return { projects: [], steps: [] };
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
    save(store);
  },

  async updateStep(stepId, patch) {
    const store = load();
    const s = store.steps.find((x) => x.id === stepId);
    if (s) Object.assign(s, patch);
    save(store);
  },
};

export function clearLocalData() {
  localStorage.removeItem(KEY);
}
