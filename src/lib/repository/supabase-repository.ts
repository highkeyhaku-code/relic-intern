/**
 * Supabase 版リポジトリ（フェーズ2：クラウド保存）
 * - 読み込みは select、書き込みは「state.ts で次の状態を計算 → RPC save_project_state で一括保存」
 * - 本人以外のデータは RLS で読めない・書けない（supabase/schema.sql）
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatMessage, Project, ProjectWithSteps, Step, Tool } from "@/types/domain";
import * as S from "./state";
import type { ProjectRepository } from "./types";
import type { LocalStore } from "./local-repository";

type Row = Project & { steps: Step[] };

/**
 * projects と steps の間には外部キーが2本ある（steps.project_id と projects.current_step_id）ため、
 * 埋め込み時はどちらの関係かを明示する（しないと PGRST201 で読み込めない）
 */
const WITH_STEPS = "*, steps!steps_project_id_fkey(*)";

function fail(error: { message: string } | null, fallback: string): never {
  throw new Error(error?.message ? `${fallback}（${error.message}）` : fallback);
}

const toProject = (row: Row): ProjectWithSteps => ({ ...row, steps: [...(row.steps ?? [])].sort((a, b) => a.order_index - b.order_index) });
const toState = (p: ProjectWithSteps): S.ProjectState => {
  const { steps, ...project } = p;
  return { project, steps };
};
const fromState = (s: S.ProjectState): ProjectWithSteps => ({ ...s.project, updated_at: new Date().toISOString(), steps: [...s.steps].sort((a, b) => a.order_index - b.order_index) });

export function createSupabaseRepository(supabase: SupabaseClient): ProjectRepository & { importLocal(store: LocalStore): Promise<number> } {
  async function getProject(id: string): Promise<ProjectWithSteps | null> {
    const { data, error } = await supabase.from("projects").select(WITH_STEPS).eq("id", id).maybeSingle();
    if (error) fail(error, "プロジェクトの読み込みに失敗しました");
    return data ? toProject(data as Row) : null;
  }

  async function save(state: S.ProjectState, message?: ChatMessage) {
    const { error } = await supabase.rpc("save_project_state", {
      p_project: state.project,
      p_steps: state.steps,
      p_message: message ? { id: message.id, proposal_status: message.proposal_status, snapshot: message.snapshot } : null,
    });
    if (error) fail(error, "保存に失敗しました");
  }

  async function transition(id: string, fn: (s: S.ProjectState) => S.ProjectState) {
    const current = await getProject(id);
    if (!current) throw new Error("プロジェクトが見つかりません");
    const next = fn(toState(current));
    await save(next);
    return fromState(next);
  }

  async function getMessage(id: string): Promise<ChatMessage> {
    const { data, error } = await supabase.from("chat_messages").select("*").eq("id", id).single();
    if (error) fail(error, "メッセージの読み込みに失敗しました");
    return data as ChatMessage;
  }

  async function proposalTransition(projectId: string, messageId: string, fn: typeof S.applyProposal) {
    const [current, message] = await Promise.all([getProject(projectId), getMessage(messageId)]);
    if (!current) throw new Error("プロジェクトが見つかりません");
    const result = fn(toState(current), message);
    await save(result.state, result.message);
    return { project: fromState(result.state), message: result.message };
  }

  return {
    kind: "cloud",

    async listProjects() {
      const { data, error } = await supabase.from("projects").select(WITH_STEPS).order("updated_at", { ascending: false });
      if (error) fail(error, "プロジェクト一覧の読み込みに失敗しました");
      return (data as Row[]).map(toProject);
    },

    getProject,

    async getActiveProject() {
      const { data, error } = await supabase
        .from("projects")
        .select(WITH_STEPS)
        .not("status", "in", "(completed,archived)")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) fail(error, "プロジェクトの読み込みに失敗しました");
      return data ? toProject(data as Row) : null;
    },

    async createDraftProject(goal, title, generated) {
      const { data } = await supabase.auth.getUser();
      const state = S.newDraftProject(goal, title, generated, data.user?.id ?? null);
      await save(state);
      return fromState(state);
    },

    replaceDraftSteps: (id, generated) => transition(id, (s) => S.replaceDraftSteps(s, generated)),
    confirmDraft: (id) => transition(id, S.confirmDraft),
    revertToDraft: (id) => transition(id, S.revertToDraft),
    startNextStep: (id) => transition(id, S.startNextStep),
    completeCurrentStep: (id) => transition(id, S.completeCurrentStep),
    undoLastComplete: (id) => transition(id, S.undoLastComplete),
    setArchived: (id, archived) => transition(id, (s) => S.setArchived(s, archived)),

    async deleteProject(id) {
      const { error } = await supabase.from("projects").delete().eq("id", id);
      if (error) fail(error, "削除に失敗しました");
    },

    async updateStep(stepId, patch) {
      const { error } = await supabase.from("steps").update(patch).eq("id", stepId);
      if (error) fail(error, "保存に失敗しました");
    },

    async listMessages(projectId) {
      const { data, error } = await supabase.from("chat_messages").select("*").eq("project_id", projectId).order("created_at");
      if (error) fail(error, "会話の読み込みに失敗しました");
      return data as ChatMessage[];
    },

    async addMessage(input) {
      if (input.operations?.length) {
        const { error } = await supabase
          .from("chat_messages")
          .update({ proposal_status: "superseded" })
          .eq("project_id", input.project_id)
          .eq("proposal_status", "pending");
        if (error) fail(error, "会話の保存に失敗しました");
      }
      const { data, error } = await supabase.from("chat_messages").insert(input).select().single();
      if (error) fail(error, "会話の保存に失敗しました");
      return data as ChatMessage;
    },

    applyProposal: (projectId, messageId) => proposalTransition(projectId, messageId, S.applyProposal),
    revertProposal: (projectId, messageId) => proposalTransition(projectId, messageId, S.revertProposal),

    async discardProposal(messageId) {
      const { data, error } = await supabase
        .from("chat_messages")
        .update({ proposal_status: "discarded" })
        .eq("id", messageId)
        .eq("proposal_status", "pending")
        .select()
        .maybeSingle();
      if (error) fail(error, "破棄に失敗しました");
      return (data as ChatMessage) ?? getMessage(messageId);
    },

    async listTools() {
      const { data, error } = await supabase.from("tools").select("*").order("created_at");
      if (error) fail(error, "ツールの読み込みに失敗しました");
      return data as Tool[];
    },

    async createTool(input) {
      const { data, error } = await supabase
        .from("tools")
        .insert({ kind: input.kind, name: input.name.trim(), url: input.url ?? null })
        .select()
        .single();
      if (error) fail(error, "ツールの保存に失敗しました");
      return data as Tool;
    },

    async updateTool(id, patch) {
      const { data, error } = await supabase.from("tools").update(patch).eq("id", id).select().single();
      if (error) fail(error, "ツールの保存に失敗しました");
      return data as Tool;
    },

    async deleteTool(id) {
      const { error } = await supabase.from("tools").delete().eq("id", id);
      if (error) fail(error, "ツールの削除に失敗しました");
    },

    setStepEnvironments: (id, envs) => transition(id, (s) => S.setStepEnvironments(s, envs)),

    /** ブラウザに保存されていた計画をアカウントに取り込む（ID はそのまま引き継ぐ） */
    async importLocal(store) {
      let count = 0;
      for (const project of store.projects) {
        const steps = store.steps.filter((s) => s.project_id === project.id);
        await save({ project, steps });
        const messages = store.messages.filter((m) => m.project_id === project.id);
        if (messages.length) {
          const { error } = await supabase.from("chat_messages").upsert(messages);
          if (error) fail(error, "会話の取り込みに失敗しました");
        }
        count++;
      }
      // 登録済みツールも引き継ぐ（同じ名前のものは重複させない）
      if (store.tools?.length) {
        const existing = new Set(((await supabase.from("tools").select("name")).data ?? []).map((t: { name: string }) => t.name));
        const rows = store.tools.filter((t) => !existing.has(t.name)).map(({ id, kind, name, url, created_at }) => ({ id, kind, name, url, created_at }));
        if (rows.length) {
          const { error } = await supabase.from("tools").upsert(rows);
          if (error) fail(error, "ツールの取り込みに失敗しました");
        }
      }
      return count;
    },
  };
}
