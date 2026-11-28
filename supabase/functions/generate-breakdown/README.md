# generate-breakdown（Edge Function・繋ぎ込み時に実装）

ブラウザに LLM の APIキーを置かないため、工程生成は Supabase Edge Function 経由で行う。

- 入力: `{ goal: string, hint?: string, revision: number }`（`src/lib/ai/types.ts` の `BreakdownRequest`）
- 出力: `{ title: string, steps: GeneratedStep[] }`（`BreakdownResult`）
- 制約: 工程は3〜8個、各工程に `title / description / work_type("pc"|"offline") / reference_urls / estimated_minutes`
- 送信するのは目標テキストのみ（企画書 6.1）

フロント側は `src/lib/ai/index.ts` の `ai` を次のような provider に差し替えるだけ:

```ts
export const ai: AIProvider = {
  async generateBreakdown(req) {
    const { data, error } = await supabase!.functions.invoke("generate-breakdown", { body: req });
    if (error) throw error;
    return data as BreakdownResult;
  },
};
```
