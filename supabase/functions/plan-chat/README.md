# plan-chat（Edge Function・繋ぎ込み時に実装）

フェーズ1の「AIとの対話」用。計画の調整・作業中の相談に答え、必要なら変更案を返す。

- 入力: `ChatRequest`（`src/lib/ai/types.ts`）
  - `goal` / `steps`（ID付きの工程一覧）/ `current_step_id` / `context`（`plan` | `focus`）/ `message` / `history`
- 出力: `ChatResult`
  - `reply`: ユーザーへの返答テキスト
  - `operations`: `PlanOperation[]`（変更なしなら空配列）
    - `{ type: "add", temp_id, after_step_id, step }`
    - `{ type: "update", step_id, patch }`
    - `{ type: "remove", step_id }`
    - `{ type: "move", step_id, after_step_id }`
- LLM には JSON スキーマ（tool use / structured output）で `operations` を返させる
- 制約（サーバー側でも `validateOperations` 相当を検証）
  - 完了済み（done）の工程は変更しない
  - 進行中（in_progress）の工程は削除しない
- 送信するのは目標・メッセージ・工程の内容のみ（企画書 6.1）

フロント側は `src/lib/ai/index.ts` の provider に `chat` を追加するだけ:

```ts
async chat(req) {
  const { data, error } = await supabase!.functions.invoke("plan-chat", { body: req });
  if (error) throw error;
  return data as ChatResult;
}
```
