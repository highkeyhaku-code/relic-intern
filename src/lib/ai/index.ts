/**
 * AIの切り替えポイント
 *   MVP(UIのみ): mockProvider
 *   繋ぎ込み後 : supabase.functions.invoke("generate-breakdown", { body: req }) を呼ぶ provider に差し替え
 *               （supabase/functions/generate-breakdown/README.md 参照）
 */
import { mockProvider } from "./mock-provider";
import type { AIProvider } from "./types";

export const ai: AIProvider = mockProvider;
export type { BreakdownRequest, BreakdownResult, ChatRequest, ChatResult } from "./types";
