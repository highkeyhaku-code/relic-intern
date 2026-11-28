import path from "path";
import { defineConfig } from "vitest/config";

/**
 * 単体テスト（npm test）
 * - src/**\/*.test.ts                      … アプリのロジック（作業環境の差分、AIチャットの解釈など）
 * - supabase/functions/**\/*.test.ts       … Edge Function（偽の Anthropic API・偽のログイン確認で検証）
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // Edge Function（Deno）の npm: 指定を Node のパッケージに読み替える
      "npm:@anthropic-ai/sdk@1.14.0": "@anthropic-ai/sdk",
      "npm:@supabase/supabase-js@2": "@supabase/supabase-js",
    },
  },
  test: {
    include: ["src/**/*.test.ts", "supabase/functions/**/*.test.ts"],
    environment: "node",
  },
});
