/**
 * localStorage 版リポジトリ（ログインなしで使うとき）
 * 状態の計算は state.ts に任せ、ここは読み書きだけを担当する。
 */
import type { ChatMessage, Project, ProjectWithSteps, Step, Tool } from "@/types/domain";
import { uid } from "@/lib/id";
import * as S from "./state";
import type { ProjectRepository } from "./types";

const KEY = "breakdown-engine:v1";

export interface LocalStore {
  projects: Project[];
  steps: Step[];
  messages: ChatMessage[];
  tools: Tool[];
}

export function loadLocalStore(): LocalStore {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalStore>;
      // 古いバージョン（messages なし）のデータもそのまま読めるようにする
      return { projects: parsed.projects ?? [], steps: parsed.steps ?? [], messages: parsed.messages ?? [], tools: parsed.tools ?? [] };
    }
  } catch {
    /* 壊れていたら初期化 */
  }
  return { projects: [], steps: [], messages: [], tools: [] };
}

function save(store: LocalStore) {
  localStorage.setItem(KEY, JSON.stringify(store));
}

const now = () => new Date().toISOString();

function stateOf(store: LocalStore, projectId: string): S.ProjectState {
  const project = store.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("プロジェクトが見つかりません");
  return { project, steps: store.steps.filter((s) => s.project_id === projectId).sort((a, b) => a.order_index - b.order_index) };
}

function withSteps(store: LocalStore, project: Project): ProjectWithSteps {
  const steps = store.steps.filter((s) => s.project_id === project.id).sort((a, b) => a.order_index - b.order_index);
  return { ...project, steps: steps.map((s) => ({ ...s })) };
}

function writeState(store: LocalStore, next: S.ProjectState) {
  const project = { ...next.project, updated_at: now() };
  store.projects = [...store.projects.filter((p) => p.id !== project.id), project];
  store.steps = [...store.steps.filter((s) => s.project_id !== project.id), ...next.steps];
}

/** 読み込み → 遷移 → 保存 */
function transition(projectId: string, fn: (s: S.ProjectState) => S.ProjectState): ProjectWithSteps {
  const store = loadLocalStore();
  const next = fn(stateOf(store, projectId));
  writeState(store, next);
  save(store);
  return withSteps(store, store.projects.find((p) => p.id === projectId)!);
}

const byUpdated = (a: Project, b: Project) => b.updated_at.localeCompare(a.updated_at);

export const localRepository: ProjectRepository = {
  kind: "local",

  async listProjects() {
    const store = loadLocalStore();
    return [...store.projects].sort(byUpdated).map((p) => withSteps(store, p));
  },

  async getProject(id) {
    const store = loadLocalStore();
    const p = store.projects.find((x) => x.id === id);
    return p ? withSteps(store, p) : null;
  },

  async getActiveProject() {
    const store = loadLocalStore();
    const p = store.projects.filter((x) => x.status !== "completed" && x.status !== "archived").sort(byUpdated)[0];
    return p ? withSteps(store, p) : null;
  },

  async createDraftProject(goal, title, generated) {
    const store = loadLocalStore();
    const state = S.newDraftProject(goal, title, generated, null);
    writeState(store, state);
    save(store);
    return withSteps(store, store.projects.find((p) => p.id === state.project.id)!);
  },

  replaceDraftSteps: async (id, generated) => transition(id, (s) => S.replaceDraftSteps(s, generated)),
  confirmDraft: async (id) => transition(id, S.confirmDraft),
  revertToDraft: async (id) => transition(id, S.revertToDraft),
  startNextStep: async (id) => transition(id, S.startNextStep),
  completeCurrentStep: async (id) => transition(id, S.completeCurrentStep),
  undoLastComplete: async (id) => transition(id, S.undoLastComplete),
  setArchived: async (id, archived) => transition(id, (s) => S.setArchived(s, archived)),

  async deleteProject(projectId) {
    const store = loadLocalStore();
    store.projects = store.projects.filter((p) => p.id !== projectId);
    store.steps = store.steps.filter((s) => s.project_id !== projectId);
    store.messages = store.messages.filter((m) => m.project_id !== projectId);
    save(store);
  },

  async updateStep(stepId, patch) {
    const store = loadLocalStore();
    const s = store.steps.find((x) => x.id === stepId);
    if (s) Object.assign(s, patch);
    save(store);
  },

  async listMessages(projectId) {
    return loadLocalStore()
      .messages.filter((m) => m.project_id === projectId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  },

  async addMessage(input) {
    const store = loadLocalStore();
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
    return proposalTransition(projectId, messageId, S.applyProposal);
  },

  async discardProposal(messageId) {
    const store = loadLocalStore();
    const m = store.messages.find((x) => x.id === messageId);
    if (!m) throw new Error("メッセージが見つかりません");
    if (m.proposal_status === "pending") m.proposal_status = "discarded";
    save(store);
    return { ...m };
  },

  async revertProposal(projectId, messageId) {
    return proposalTransition(projectId, messageId, S.revertProposal);
  },

  async listTools() {
    return [...loadLocalStore().tools].sort((a, b) => a.created_at.localeCompare(b.created_at));
  },

  async createTool(input) {
    const store = loadLocalStore();
    const tool: Tool = { id: uid(), user_id: null, kind: input.kind, name: input.name.trim(), url: input.url ?? null, created_at: now() };
    store.tools.push(tool);
    save(store);
    return { ...tool };
  },

  async updateTool(id, patch) {
    const store = loadLocalStore();
    const t = store.tools.find((x) => x.id === id);
    if (!t) throw new Error("ツールが見つかりません");
    Object.assign(t, patch);
    save(store);
    return { ...t };
  },

  async deleteTool(id) {
    const store = loadLocalStore();
    store.tools = store.tools.filter((t) => t.id !== id);
    save(store);
  },

  setStepEnvironments: async (projectId, envs) => transition(projectId, (s) => S.setStepEnvironments(s, envs)),
};

function proposalTransition(
  projectId: string,
  messageId: string,
  fn: (s: S.ProjectState, m: ChatMessage) => { state: S.ProjectState; message: ChatMessage }
) {
  const store = loadLocalStore();
  const message = store.messages.find((m) => m.id === messageId);
  if (!message) throw new Error("メッセージが見つかりません");
  const result = fn(stateOf(store, projectId), message);
  writeState(store, result.state);
  store.messages = store.messages.map((m) => (m.id === messageId ? result.message : m));
  save(store);
  return { project: withSteps(store, store.projects.find((p) => p.id === projectId)!), message: { ...result.message } };
}

export function clearLocalData() {
  localStorage.removeItem(KEY);
}
