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
  /** 開く登録済みツール（Tool.id。アプリ・サイト・ファイル・フォルダ / フェーズ4） */
  app_ids: string[];
  /** 自動で開くURL（参考URLなど、ツール登録していないページ / フェーズ4） */
  open_urls: string[];
  /** 予約（ファイルは登録済みツールとして app_ids で扱う） */
  file_paths: string[];
  /** ウィンドウ整列のレイアウト（split：左右に並べる / focus：1つを大きく / none：開くだけ） */
  window_layout: "none" | "split" | "focus" | null;
  /** ブラウザのページの開き方（windows：別ウィンドウで並べる / tabs：1つのウィンドウにタブでまとめる） */
  browser_mode: "windows" | "tabs" | null;
  /** 計画にないウィンドウも最小化する（閉じない） */
  hide_others: boolean;
  /** AI が提案する、まだ登録していないツール（登録するまでは開かない） */
  suggested_tools?: SuggestedTool[];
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

/** まだ登録していないツールの提案（新しく使い始めると効率が上がるもの） */
export interface SuggestedTool {
  name: string;
  kind: "app" | "site";
  /** サイトの URL（アプリは null） */
  url: string | null;
  /** なぜ使うと良いか */
  reason: string;
}

/** AIが返す工程案（DB保存前の形） */
export interface GeneratedStep {
  title: string;
  description: string;
  work_type: WorkType;
  reference_urls: ReferenceUrl[];
  estimated_minutes: number | null;
  /** フェーズ4：最初の分解と同時に提案する作業環境（登録済みツール・参考URL・新しいツールの提案） */
  environment?: {
    tool_ids: string[];
    urls: string[];
    layout: "none" | "split" | "focus";
    browser_mode: "windows" | "tabs" | null;
    suggested_tools: SuggestedTool[];
  };
}

export const emptyEnvironment = (): StepEnvironment => ({
  app_ids: [],
  open_urls: [],
  file_paths: [],
  window_layout: null,
  browser_mode: null,
  hide_others: false,
  suggested_tools: [],
  allowed_app_ids: [],
});

/* ============================== フェーズ1：AIとの対話 ============================== */

/**
 * 計画への変更操作。AIはこの形で「変更案（下書き）」を返し、
 * ユーザーが反映するまで工程データは変わらない。
 */
export type PlanOperation =
  | { type: "add"; temp_id: string; /** null = 先頭に追加 */ after_step_id: string | null; step: GeneratedStep }
  | { type: "update"; step_id: string; patch: Partial<GeneratedStep> }
  | { type: "remove"; step_id: string }
  | { type: "move"; step_id: string; after_step_id: string | null }
  /** フェーズ4：工程の作業環境（開くツール・ページ・並べ方）を変更 */
  | { type: "environment"; step_id: string; environment: StepEnvironment };

/** pending: 下書き表示中 / applied: 反映済み / discarded: 破棄 / superseded: 新しい案に置き換え / reverted: 反映を取り消し */
export type ProposalStatus = "pending" | "applied" | "discarded" | "superseded" | "reverted";

/** どの画面からの相談か */
export type ChatContext = "plan" | "focus";

/** chat_messages テーブル */
export interface ChatMessage {
  id: string;
  project_id: string;
  role: "user" | "assistant";
  content: string;
  context: ChatContext;
  /** 相談時に進行中だった工程 */
  step_id: string | null;
  /** AIの変更案（assistant のみ） */
  operations: PlanOperation[] | null;
  proposal_status: ProposalStatus | null;
  /** 反映直前の工程（「元に戻す」用） */
  snapshot: Step[] | null;
  created_at: string;
}

/* ============================== フェーズ4：OS自動操作 ============================== */

/**
 * ツール管理の2層構造
 *  - 1層目（Tool）：ツールの名前と種類。クラウドに保存し、AIはこの一覧の中からだけ提案できる
 *  - 2層目（ToolBinding）：そのツールがこのPCのどこにあるか。端末ごとに違うのでデスクトップ版の中だけに保存
 * サイト（site）は URL だけで開けるので 2層目は不要。
 */
export type ToolKind = "app" | "site" | "file" | "folder";

/** tools テーブル */
export interface Tool {
  id: string;
  user_id: string | null;
  kind: ToolKind;
  name: string;
  /** site のときの URL */
  url: string | null;
  created_at: string;
}

/** このPCでの実行設定（デスクトップ版のローカルにだけ保存） */
export interface ToolBinding {
  /** 実行ファイル・ショートカット・ファイル・フォルダのパス */
  path: string;
  /** ウィンドウを探すためのプロセス名（例：Code、chrome、Figma） */
  process_name: string | null;
}

export type WindowLayout = "none" | "split" | "focus";
export type BrowserMode = "windows" | "tabs";
