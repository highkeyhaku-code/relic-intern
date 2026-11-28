import type { GeneratedStep, Project, ProjectWithSteps, Step } from "@/types/domain";

/**
 * 保存処理のインターフェース（企画書 4章「保存処理を1か所にまとめる」）
 * 画面はこのインターフェースだけを使い、保存先（localStorage / Supabase）を直接扱わない。
 */
export interface ProjectRepository {
  listProjects(): Promise<Project[]>;
  getProject(id: string): Promise<ProjectWithSteps | null>;
  /** 進行中（未完了）の最新プロジェクト。「続きから再開」に使う */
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
  deleteProject(projectId: string): Promise<void>;
  updateStep(stepId: string, patch: Partial<Pick<Step, "resume_note">>): Promise<void>;
}
