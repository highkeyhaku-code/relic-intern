# 本物のAI（Claude）につなぐ手順

工程の生成とAIチャットを、Supabase の Edge Function「breakdown-ai」経由で Claude に切り替えます。
所要時間：10〜15分。**APIキーは Supabase にだけ保存し、アプリ（ブラウザ）や GitHub には置きません。**

Edge Function がデプロイされるまでは、アプリは従来の簡易AI（キーワードで動くモック）で動き続けます。

## 1. Anthropic の APIキーを作る

1. https://platform.claude.com にログイン（アカウントがなければ作成）
2. 「Settings」→「Billing」でクレジットを追加（APIは従量課金です）
3. 「Settings」→「API Keys」→「Create Key」
   - 名前：`breakdown-supabase` など
4. 表示された `sk-ant-...` をコピー（**この画面でしか表示されません**）

> APIキーはチャットや GitHub に貼らないでください。次の手順で Supabase にだけ保存します。

## 2. APIキーを Supabase の Secrets に保存する

1. Supabase ダッシュボード → 左メニュー「Edge Functions」→「Secrets」
2. 「Add new secret」
   - **Name**：`ANTHROPIC_API_KEY`
   - **Value**：手順1でコピーした `sk-ant-...`
3. 「Save」

任意の設定（入れなければ既定値）：

| Name | 既定値 | 内容 |
| --- | --- | --- |
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | 使うモデル |
| `BREAKDOWN_EFFORT` | `medium` | 工程分解の思考の深さ（`low` / `medium` / `high`） |
| `CHAT_EFFORT` | `low` | チャットの思考の深さ。上げると賢くなるが返答が遅くなる |

## 3. Edge Function をデプロイする（どちらか）

### A. ダッシュボードから（おすすめ・ツール不要）

1. 左メニュー「Edge Functions」→「Deploy a new function」→「Via Editor」
2. 関数名を **`breakdown-ai`** にする（この名前でないとアプリから呼べません）
3. エディタの中身をすべて消し、GitHub の
   `supabase/functions/breakdown-ai/index.ts` の中身を貼り付ける
   （GitHub でファイルを開き、右上の「Copy raw file」ボタンでコピーできます）
4. 「Deploy function」を押す
5. デプロイ後、関数の「Details」（または Settings）で
   **「Enforce JWT verification」（Verify JWT）をオフ** にして保存
   - ログインの確認は関数の中で行っているので、オフにしても未ログインの人は使えません
   - オンのままだと、新しい形式のキーでは 401 エラーになることがあります

### B. Supabase CLI から（PCにNode.jsがある場合）

リポジトリのフォルダで：

```bash
npx supabase login
```

```bash
npx supabase functions deploy breakdown-ai --project-ref <プロジェクトID> --no-verify-jwt
```

`<プロジェクトID>` は Project URL の `https://<ここ>.supabase.co` の部分です。

## 4. 動作確認

1. アプリでログインし、目標を入力して「工程に分解する」
2. 「簡易AIで動いています」「簡易AIで作成しました」という表示が**出なければ**、本物のAIで生成されています
3. 計画画面のチャットで、「2番目を、もう少し初心者向けに書き直して」のような自由な言い方を試す

うまくいかないとき：

| 症状 | 確認すること |
| --- | --- |
| 「簡易AIで動いています」と出る | 関数名が `breakdown-ai` か、デプロイが完了しているか |
| 「AIのAPIキーが設定されていません」 | Secrets の名前が `ANTHROPIC_API_KEY` か |
| 「AIのAPIキーが正しくありません」 | キーをコピーし直して Secrets を更新 |
| 「ログインが必要です」が出続ける | 手順3-5の「Enforce JWT verification」をオフにしたか |
| その他のエラー | Edge Functions →「breakdown-ai」→「Logs」にエラー内容が出ます |

## 費用の目安

Claude Opus 5.5 は入力 $4 / 出力 $20（100万トークンあたり）。
工程分解1回・チャット1往復はいずれも数円〜十数円程度の見込みです（思考の量で変わります）。
実際の使用量は platform.claude.com の「Usage」で確認できます。
