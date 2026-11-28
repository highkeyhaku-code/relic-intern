# Supabase セットアップ手順（フェーズ2）

所要時間：10〜15分。すべて Supabase のダッシュボードで行います。

## 1. プロジェクトを作成する

1. https://supabase.com/dashboard にログインし、「New project」
2. 入力内容
   - **Name**：`relic-intern`（任意）
   - **Database Password**：「Generate a password」で生成し、パスワード管理ツールに保存（アプリでは使いません）
   - **Region**：`Northeast Asia (Tokyo)`
3. 「Create new project」→ 1〜2分待つ

## 2. テーブルを作る

1. 左メニュー「SQL Editor」→「New query」
2. リポジトリの `supabase/schema.sql` を**全文**貼り付けて「Run」
3. 「Success. No rows returned」と出ればOK
4. 左メニュー「Table Editor」に `projects` / `steps` / `chat_messages` の3つがあることを確認

> `schema.sql` は作り直し形式です。データが入った後に再実行すると**全データが消えます**。

## 3. ログイン（メール＋パスワード）を設定する

左メニュー「Authentication」で設定します。

1. **Sign In / Providers → Email**：有効（初期状態で有効）
   - 開発中は **「Confirm email」をオフ** にすると、登録後すぐログインできて楽です
     （公開前にオンへ戻すのがおすすめ）
2. **URL Configuration**
   - **Site URL**：`http://localhost:5173`
   - **Redirect URLs** に追加：
     - `http://localhost:5173/**`
     - bolt や本番で使う URL（例：`https://xxxx.bolt.new/**`、`https://your-app.netlify.app/**`）

## 4. 接続情報をアプリに設定する

1. 左メニュー「Project Settings」→「API」（または「Data API」/「API Keys」）
2. 次の2つをコピー
   - **Project URL**（`https://xxxxxxxx.supabase.co`）
   - **anon public** キー（`eyJ...` で始まる長い文字列。新しい画面では **Publishable key** `sb_publishable_...`）
3. リポジトリ直下に `.env` を作成（`.env.example` をコピー）

   ```
   VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...（または sb_publishable_...）
   ```

   画面上部の「Connect」→「App Frameworks」→ React / Vite で表示される2行をそのまま貼ってもOKです
   （`VITE_SUPABASE_PUBLISHABLE_KEY` という名前でも読み込みます）。

4. `npm run dev` を再起動 → 画面右上に「ログイン」が出ればクラウドモードです

> ⚠️ **service_role キー（secret キー）は絶対にアプリや `.env` に入れない・人に渡さない**でください。
> 全データを読み書きできる管理者用キーです。アプリで使うのは anon（publishable）キーだけです。
> anon キーはブラウザに配布される前提の公開用キーで、データは RLS（本人だけアクセス可）で守られています。

## 5. 動作確認

1. `/signup` でアカウント登録 → ログイン
2. 目標を入力して工程を作る → Supabase の Table Editor の `projects` / `steps` に行が増える
3. 別のブラウザ（またはシークレットウィンドウ）で同じアカウントにログイン → 同じプロジェクトの続きから進められる

## 補足：環境変数が未設定のとき

`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` が未設定なら、これまで通りログインなし・ブラウザ保存（localStorage）で動きます。
