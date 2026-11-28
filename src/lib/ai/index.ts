/**
 * AIの切り替えポイント
 *   クラウドモード（Supabase 設定あり）: edgeProvider … Edge Function 経由で Claude を呼ぶ
 *   ブラウザ保存モード                 : mockProvider … キーワードで動くモック
 *   VITE_AI_PROVIDER=mock を指定すると、クラウドモードでもモックを使う（開発用）
 */
import { supabase } from "@/lib/supabase";
import { edgeProvider } from "./edge-provider";
import { mockProvider } from "./mock-provider";
import type { AIProvider } from "./types";

const forceMock = import.meta.env.VITE_AI_PROVIDER === "mock";
export const ai: AIProvider = supabase && !forceMock ? edgeProvider : mockProvider;
export { AIError } from "./edge-provider";
export type { BreakdownRequest, BreakdownResult, ChatRequest, ChatResult, EnvironmentRequest, EnvironmentResult } from "./types";
