/**
 * ドメイン型
 * 確定版の項目名に合わせ、MVPで使わない項目も「入れ物」として定義しています。
 * Supabase のテーブル（supabase/schema.sql）と 1:1 で対応します（snake_case）。
 */

/** 作業種別：PC作業 / オフライン作業（確定版 機能⑥） */
export type WorkType = "pc" | "offline";

export type StepStatus = "pending" | "in_progress" | "done" | "skipped";

/** drafting: AI下書き中 / ready: 確定済み・未着手 / active: 進行中 / completed: 全工程完了 / archived */
export type ProjectStatus = "drafting" | "ready" | "active" | "completed" | "archived";

export interface ReferenceUrl {
  title: string;
  url: string;
}

/**
 * 工程ごとの環境設定（確定版 機能②③⑤ / フェーズ4・6で使用）
 * MVPでは空のまま保存する。
 */
export interface StepEnvironment {
  /** 起動するアプリ（ユーザー登録済みツールのIDを参照 / フェーズ4） */
  app_ids: string[];
  /** 自動で開くURL（フェーズ4） */
  open_urls: string[];
  /** 準備するファイル（フェーズ4） */
  file_paths: string[];
  /** ウィンドウ整列のレイアウト（フェーズ4） */
  window_layout: "none" | "split" | "focus" | null;
  /** 作業を許可するアプリ（画面切り替え検知 / フェーズ5） */
  allowed_app_ids: string[];
}

export interface Step {
  id: string;
  project_id: string;
  order_index: number;
  title: string;
  description: string;
  work_type: WorkType;
  reference_urls: ReferenceUrl[];
  /** 目安時間（分） */
  estimated_minutes: number | null;
  /** Ghost UI：true の間はAIの提案（下書き）で、ユーザー未確定 */
  is_draft: boolean;
  status: StepStatus;
  environment: StepEnvironment;
  /** 中断時の一言メモ（フェーズ6） */
  resume_note: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface Project {
  id: string;
  /** フェーズ2（クラウド化）で auth.users.id を入れる。MVPでは null */
  user_id: string | null;
  goal: string;
  title: string;
  status: ProjectStatus;
  current_step_id: string | null;
  /** 何回目のAI生成か（作り直しの回数） */
  draft_revision: number;
  confirmed_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectWithSteps extends Project {
  steps: Step[];
}

/** AIが返す工程案（DB保存前の形） */
export interface GeneratedStep {
  title: string;
  description: string;
  work_type: WorkType;
  reference_urls: ReferenceUrl[];
  estimated_minutes: number | null;
}

export const emptyEnvironment = (): StepEnvironment => ({
  app_ids: [],
  open_urls: [],
  file_paths: [],
  window_layout: null,
  allowed_app_ids: [],
});
