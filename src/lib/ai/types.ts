import type { ChatContext, GeneratedStep, PlanOperation, Step } from "@/types/domain";

export interface BreakdownRequest {
  goal: string;
  /** 作り直し時の追加要望（例：「もっと細かく」） */
  hint?: string;
  /** 何回目の生成か。作り直しで違う案を出すために使う */
  revision: number;
}

export interface BreakdownResult {
  /** 目標から作った短いプロジェクト名 */
  title: string;
  steps: GeneratedStep[];
}

/**
 * AIプロバイダのインターフェース
 * MVP（UIのみ）ではモック。本番では Supabase Edge Function 経由で LLM を呼び出す
 * （APIキーをブラウザに置かないため）。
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
}

export interface ChatResult {
  reply: string;
  /** 計画の変更案。空なら相談への回答のみ */
  operations: PlanOperation[];
}

export interface AIProvider {
  generateBreakdown(req: BreakdownRequest): Promise<BreakdownResult>;
  /** フェーズ1：計画の調整・作業中の相談 */
  chat(req: ChatRequest): Promise<ChatResult>;
}
