import type { GeneratedStep } from "@/types/domain";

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
export interface AIProvider {
  generateBreakdown(req: BreakdownRequest): Promise<BreakdownResult>;
}
