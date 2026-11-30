import type { ChatContext, GeneratedStep, PlanOperation, ReferenceUrl, Step, SuggestedTool, ToolKind, WindowLayout, WorkType } from "@/types/domain";

export interface BreakdownRequest {
  goal: string;
  /** 作り直し時の追加要望（例：「もっと細かく」） */
  hint?: string;
  /** 何回目の生成か。作り直しで違う案を出すために使う */
  revision: number;
  /** 作り直し時：前回の工程名（同じ案を繰り返さないため） */
  previous_titles?: string[];
  /** フェーズ4：登録済みツール（名前と種類だけ）。工程ごとの作業環境も一緒に提案する */
  tools?: { id: string; name: string; kind: ToolKind; url: string | null }[];
}

export interface BreakdownResult {
  /** 目標から作った短いプロジェクト名 */
  title: string;
  steps: GeneratedStep[];
}

/**
 * AIプロバイダのインターフェース
 * - mockProvider：キーワードで動くモック（ブラウザ保存モード／Edge Function 未デプロイ時）
 * - edgeProvider：Supabase Edge Function（breakdown-ai）経由で Claude を呼ぶ（APIキーはサーバー側）
 */
export interface ChatRequest {
  goal: string;
  /** 現在の工程一覧（AIはIDを使って変更対象を指定する） */
  steps: Step[];
  current_step_id: string | null;
  context: ChatContext;
  message: string;
  /** 直近の会話（文脈の把握用） */
  history: { role: "user" | "assistant"; content: string }[];
  /** フェーズ4：登録済みツール（作業環境の変更に使う。名前と種類だけ） */
  tools?: { id: string; name: string; kind: ToolKind; url: string | null }[];
}

export interface ChatResult {
  reply: string;
  /** 計画の変更案。空なら相談への回答のみ */
  operations: PlanOperation[];
}

/** フェーズ4：工程ごとの作業環境の提案（登録済みツールと参考URLの中からだけ選ぶ） */
export interface EnvironmentRequest {
  goal: string;
  steps: { id: string; title: string; description: string; work_type: WorkType; reference_urls: ReferenceUrl[] }[];
  tools: { id: string; name: string; kind: ToolKind; url: string | null }[];
}

export interface EnvironmentResult {
  environments: { step_id: string; tool_ids: string[]; urls: string[]; layout: WindowLayout; suggested_tools?: SuggestedTool[] }[];
}

export interface AIProvider {
  generateBreakdown(req: BreakdownRequest): Promise<BreakdownResult>;
  /** フェーズ1：計画の調整・作業中の相談 */
  chat(req: ChatRequest): Promise<ChatResult>;
  /** フェーズ4：作業環境の提案 */
  suggestEnvironment(req: EnvironmentRequest): Promise<EnvironmentResult>;
}
