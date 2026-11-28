import type { ChatMessage, GeneratedStep, Project, ProjectWithSteps, Step, StepEnvironment, Tool, ToolKind } from "@/types/domain";

/**
 * 保存処理のインターフェース（企画書 4章「保存処理を1か所にまとめる」）
 * 画面はこのインターフェースだけを使い、保存先（localStorage / Supabase）を直接扱わない。
 */
export interface ProjectRepository {
  /** "local"：ブラウザ保存 / "cloud"：Supabase */
  readonly kind: "local" | "cloud";

  listProjects(): Promise<ProjectWithSteps[]>;
  getProject(id: string): Promise<ProjectWithSteps | null>;
  /** 進行中（未完了・未アーカイブ）の最新プロジェクト。「続きから再開」に使う */
  getActiveProject(): Promise<ProjectWithSteps | null>;
  /** AIの生成結果を下書きとして新規保存 */
  createDraftProject(goal: string, title: string, steps: GeneratedStep[]): Promise<ProjectWithSteps>;
  /** 下書きを丸ごと差し替え（作り直し） */
  replaceDraftSteps(projectId: string, steps: GeneratedStep[]): Promise<ProjectWithSteps>;
  /** 下書き → 確定 */
  confirmDraft(projectId: string): Promise<ProjectWithSteps>;
  /** 確定 → 下書きに戻す（確定直後のみ） */
  revertToDraft(projectId: string): Promise<ProjectWithSteps>;
  /** 最初の未完了工程を開始 */
  startNextStep(projectId: string): Promise<ProjectWithSteps>;
  /** 現在の工程を完了し、次の工程を開始 */
  completeCurrentStep(projectId: string): Promise<ProjectWithSteps>;
  /** 現在の工程をひとつ前に戻す（誤操作対策） */
  undoLastComplete(projectId: string): Promise<ProjectWithSteps>;
  /** フェーズ2：アーカイブ／アーカイブ解除 */
  setArchived(projectId: string, archived: boolean): Promise<ProjectWithSteps>;
  deleteProject(projectId: string): Promise<void>;
  updateStep(stepId: string, patch: Partial<Pick<Step, "resume_note">>): Promise<void>;

  /* ---------- フェーズ1：AIとの対話 ---------- */
  listMessages(projectId: string): Promise<ChatMessage[]>;
  /** メッセージを追加。変更案付きなら、それまでの未反映の案は superseded にする */
  addMessage(message: Omit<ChatMessage, "id" | "created_at">): Promise<ChatMessage>;
  /** 変更案を工程に反映（反映前の工程を snapshot に保存） */
  applyProposal(projectId: string, messageId: string): Promise<{ project: ProjectWithSteps; message: ChatMessage }>;
  discardProposal(messageId: string): Promise<ChatMessage>;
  /** 反映を取り消す（その後に工程が進んでいない場合のみ） */
  revertProposal(projectId: string, messageId: string): Promise<{ project: ProjectWithSteps; message: ChatMessage }>;

  /* ---------- フェーズ4：ツール管理（1層目）と工程ごとの作業環境 ---------- */
  listTools(): Promise<Tool[]>;
  createTool(input: { kind: ToolKind; name: string; url?: string | null }): Promise<Tool>;
  updateTool(id: string, patch: { name?: string; url?: string | null }): Promise<Tool>;
  deleteTool(id: string): Promise<void>;
  /** 工程ごとの作業環境をまとめて設定（stepId → 環境） */
  setStepEnvironments(projectId: string, envs: Record<string, StepEnvironment>): Promise<ProjectWithSteps>;
}

export type { Project };
