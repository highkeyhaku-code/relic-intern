/**
 * 本物のAI（Claude）を Supabase Edge Function「breakdown-ai」経由で呼ぶ provider
 * - APIキーはサーバー（Supabase Secrets）にだけあり、ブラウザには出ない
 * - 送るのは目標・メッセージ・工程の内容だけ（企画書 6.1）
 * - Edge Function が未デプロイ・接続できない場合は、モックAIで動かし続ける（トーストで案内）
 */
import { FunctionsHttpError } from "@supabase/supabase-js";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { mockProvider } from "./mock-provider";
import type { AIProvider, BreakdownResult, ChatResult, EnvironmentResult } from "./types";

const FUNCTION_NAME = "breakdown-ai";
let notDeployed = false;

/** ユーザーに見せてよいエラー（Edge Function が返した日本語メッセージ） */
export class AIError extends Error {}

async function invoke<T>(body: Record<string, unknown>): Promise<T | null> {
  if (notDeployed || !supabase) return null;
  const { data, error } = await supabase.functions.invoke(FUNCTION_NAME, { body });
  if (!error) return data as T;
  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response;
    if (res.status === 404) {
      notDeployed = true;
      toast("AI（Edge Function）が未設定のため、簡易AIで動いています", { id: "ai-fallback", description: "docs/ai-setup.md の手順で本物のAIに切り替えられます" });
      return null;
    }
    const payload = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new AIError(payload?.error ?? `AIの呼び出しに失敗しました（${res.status}）`);
  }
  // 接続できない（未デプロイの関数は CORS エラーになるため、ここに来る）→ 今回は簡易AIで続行
  toast("AIに接続できなかったため、簡易AIで作成しました", {
    id: "ai-fallback",
    description: "Edge Function（breakdown-ai）のデプロイと通信環境を確認してください",
  });
  return null;
}

export const edgeProvider: AIProvider = {
  async generateBreakdown(req) {
    return (await invoke<BreakdownResult>({ action: "breakdown", ...req })) ?? mockProvider.generateBreakdown(req);
  },
  async chat(req) {
    // 工程はAIに必要な項目だけ送る
    const steps = req.steps.map(({ id, title, description, work_type, estimated_minutes, status, reference_urls, environment }) => ({
      id, title, description, work_type, estimated_minutes, status, reference_urls, environment,
    }));
    return (await invoke<ChatResult>({ action: "chat", ...req, steps })) ?? mockProvider.chat(req);
  },
  async suggestEnvironment(req) {
    // 送るのはツールの名前と種類（このPCでのパスは送らない）
    try {
      return (await invoke<EnvironmentResult>({ action: "environment", ...req })) ?? mockProvider.suggestEnvironment(req);
    } catch (e) {
      // Edge Function がフェーズ4より前の版だと「action」を知らないと返る → 簡易AIで続行
      if (e instanceof AIError && /action/.test(e.message)) {
        toast("AI（Edge Function）が古い版のため、簡易AIで提案しました", {
          id: "ai-env-fallback",
          description: "docs/os-automation.md の手順で Edge Function を更新すると、本物のAIで提案します",
        });
        return mockProvider.suggestEnvironment(req);
      }
      throw e;
    }
  },
};
