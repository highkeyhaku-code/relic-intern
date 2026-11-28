# Breakdown — AI-DrivenAutonomous_TaskBreakdown_Engine（〜フェーズ4）

漠然とした目標を入力すると、AIがすぐ着手できる工程（3〜8個）に分解し、
「今やるべき1つ」だけを表示する目標達成コパイロットのMVPです。

> **Supabase の接続情報があれば**：クラウド保存（要ログイン）＋ 本物のAI（Claude、Edge Function 経由）
> **なければ**：ブラウザ保存（localStorage）＋ 簡易AI（キーワードで動くモック）

| フェーズ | 状態 | 内容 |
| --- | --- | --- |
| MVP | ✅ | AI工程分解・下書き確定・シングルタスク表示・進捗のブラウザ保存 |
| フェーズ1：AIとの対話 | ✅ | チャットで工程の追加・削除・修正・並べ替え・詳細化。変更は下書き表示 → 反映／破棄／元に戻す。作業中の相談 |
| フェーズ2：クラウド化 | ✅ | メール＋パスワードのログイン、クラウド保存（RLSで本人のみ）、複数プロジェクト管理（進行中／完了／アーカイブ）、ブラウザ保存データの取り込み |
| フェーズ3：デスクトップ常駐 | ✅ | Electron 版。常に最前面の半透明ウィジェットで工程の開始・完了、メイン画面・Web 版と同期、トレイ常駐 |
| フェーズ4：OS自動操作 | ✅ | ツール管理の2層構造と初回セットアップ、工程ごとの作業環境（AI提案）、事前確認のうえでアプリ起動・URL展開・ウィンドウ整列、次工程では不要なものだけ最小化 |
| 本物のAI | ✅ | Edge Function `breakdown-ai` が Claude を呼ぶ。工程分解とAIチャットが自由な言い回しに対応 |

## 起動

```bash
npm install
npm run dev
```

クラウド保存を使う場合は [docs/supabase-setup.md](docs/supabase-setup.md) の手順で Supabase を準備し、`.env` に接続情報を設定してください。
本物のAIを使う場合は [docs/ai-setup.md](docs/ai-setup.md) の手順で Edge Function をデプロイしてください。
デスクトップ版は [docs/desktop.md](docs/desktop.md)、OS自動操作は [docs/os-automation.md](docs/os-automation.md) を参照してください。

テスト：`npm test`（単体テスト）／`npm run test:e2e`（デスクトップ版の通しテスト）。詳しくは [docs/testing.md](docs/testing.md)。

## 技術スタック

| 分類 | 採用技術 | 理由 |
| --- | --- | --- |
| ビルド | Vite 5 + TypeScript | bolt.new の標準テンプレートと同じ構成でそのまま動く |
| デスクトップ | Electron 45 + electron-builder | Web 版の画面をそのまま表示。Node.js だけでビルドでき、フェーズ4の OS 操作の土台になる |
| UI | React 18 | 企画書の指定。フェーズ3（デスクトップ化）でも同じ画面を流用 |
| ルーティング | React Router v6 | SPA。集中画面だけナビなしの全画面レイアウト |
| スタイル | Tailwind CSS v3 + tailwindcss-animate | bolt で最も安定している v3 系 |
| UIコンポーネント | shadcn/ui（Radix UI ベース） | `components.json` 同梱。`npx shadcn add` で追加可能 |
| アイコン / 通知 | lucide-react / sonner | shadcn/ui 標準の組み合わせ |
| バックエンド | Supabase（Auth / Postgres + RLS / Edge Functions） | ログイン・クラウド保存・AI呼び出し |
| AI | Claude（Anthropic API）＋ Edge Function（Deno） | APIキーはサーバー側のみ。JSON スキーマで出力を固定 |
| フォント | Inter + Noto Sans JP + JetBrains Mono | 静かで読みやすい、集中を邪魔しないトーン |

## サイトマップ

```
/login                    ログイン（クラウドモードのみ）
/signup                   新規登録
/forgot-password          パスワード再設定メールの送信
/reset-password           新しいパスワードの設定（メールのリンクから）

/                         ホーム：目標入力・AI生成中表示・進行中プロジェクト（最大3件）から再開
├─ /projects/:id/plan     計画：AI下書き（Ghost UI）→ 確定 / 作り直す / 元に戻す → 開始
│                           ＋ AIチャット（PC：右側パネル／スマホ：下からのシート）で計画を調整
├─ /projects/:id/focus    集中（全画面）：現在の工程だけ表示・完了で次へ・オフライン作業表示
│                           ＋「AIに相談」（詰まった・やる気が出ない・時間がない → 工程の修正案）
├─ /projects/:id/complete 完了（全画面）：全工程完了のまとめ
├─ /widget                デスクトップ版のウィジェット（常に最前面・半透明。今の工程の開始・完了）
├─ /projects              プロジェクト：進行中／完了／アーカイブのタブ・アーカイブ・削除・ブラウザ保存データの取り込み
├─ /tools                 ツール：アプリ・サイト・ファイルの登録、初回セットアップ、ウィンドウ操作のテスト
├─ /settings              設定：アカウント・ログアウト・データの扱い・全データ削除・ロードマップ
└─ *                      404
```

## ディレクトリ構成（拡張ポイント）

```
src/
├─ types/domain.ts              確定版と同じ項目名のデータ型（environment, resume_note など将来用の入れ物込み）
├─ lib/repository/              ★保存処理の集約点
│   ├─ types.ts                 ProjectRepository インターフェース
│   ├─ state.ts                 状態遷移（確定・完了・変更案の反映など）の純粋関数。両実装で共用
│   ├─ local-repository.ts      localStorage 実装（ログインなし）
│   ├─ supabase-repository.ts   Supabase 実装（読み込み＝select、書き込み＝RPC save_project_state で一括保存）
│   └─ index.ts                 接続情報の有無で自動切り替え
├─ lib/ai/                      ★AIの集約点
│   ├─ mock-provider.ts         MVP：テンプレートで工程を生成するモック
│   ├─ mock-chat.ts             フェーズ1：日本語の指示を解釈して変更案を返すモック
│   ├─ edge-provider.ts         Edge Function（breakdown-ai）経由で Claude を呼ぶ。未デプロイ時はモックで続行
│   └─ index.ts                 クラウドモードなら edge、ブラウザ保存モードなら mock
├─ lib/plan-ops.ts              変更操作（追加/修正/削除/移動）の適用・検証・下書きプレビュー（純粋関数）
├─ hooks/useChat.ts             会話と変更案（下書き → 反映 / 破棄 / 元に戻す）の状態管理
├─ components/chat/             チャットパネル・変更案カード
├─ lib/supabase.ts              Supabase クライアント（env 未設定なら null）
├─ contexts/AuthContext.tsx     ログイン状態（Supabase Auth）。ローカルモードでは常に通す
├─ pages/auth/                  ログイン・新規登録・パスワード再設定
├─ components/ui/               shadcn/ui
├─ components/plan/             工程カード（Ghost UI）・作業種別バッジ・参考リンク
└─ pages/                       各画面
supabase/
├─ schema.sql                   projects / steps / chat_messages + RLS（本人のみ）+ RPC save_project_state
└─ functions/breakdown-ai       Edge Function：工程分解（action: breakdown）と計画調整チャット（action: chat）
```

## MVP完成条件との対応

1. 目標入力 → AI工程が**半透明・破線の下書き**で表示（`/projects/:id/plan`）
2. 「この計画で確定」で通常表示に変わり、工程開始までは「元に戻す」で下書きに戻せる
3. 開始すると集中画面で現在の工程だけを表示。「完了して次へ」で全工程を完了できる
4. 進捗は localStorage に保存。再訪時はホームの「続きから再開」から続行できる

## フェーズ1：AIとの対話

**完了条件**：AIとの会話で工程を追加・削除・修正でき、変更は下書きとして表示されたうえで確定できる

- AIは計画を直接書き換えず、変更操作（`PlanOperation`：add / update / remove / move）を **変更案** として返す
- 変更案は `chat_messages.proposal_status = "pending"` として保存され、計画画面では変更箇所に「追加／修正／削除／移動」タグ付きの Ghost UI で表示
- 「反映する」で工程に適用（反映前の工程を `snapshot` に保存）。直後なら「元に戻す」で取り消せる。「破棄」で計画は変わらない
- 完了済みの工程は変更不可、進行中の工程は削除不可（`validateOperations`）
- 新しい変更案が来たら、未反映の古い案は `superseded` に置き換え

モックAIが理解する話しかけ方の例：

| 種類 | 例 |
| --- | --- |
| 追加 | 「『参考書を買う』を最初に追加して」「散歩を3番目の後に入れて」 |
| 削除 | 「3番目を削除して」「公開の工程はいらない」 |
| 修正 | 「1番目を『やりたいことを3行メモ』に変更して」「4番目をオフライン作業に」「5番目を30分に」 |
| 詳細化 | 「2番目をもっと細かく分けて」 |
| 並べ替え | 「1番目と2番目を入れ替えて」「5番目を後回しにして」 |
| 作業中の相談 | 「詰まった」「やる気が出ない」「時間がない」 |

## フェーズ2：クラウド化

**完了条件**：ログインした状態で、別のブラウザから同じプロジェクトを開いて続きを進められる。複数のプロジェクトを切り替えられる

- `.env` に `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` があればクラウドモード（未ログインはログイン画面へ）
- 書き込みは「`state.ts` で次の状態を計算 → RPC `save_project_state` でプロジェクト・全工程・メッセージを1トランザクションで保存」
- RLS により本人以外のデータは読めない・書けない（`save_project_state` も `security invoker` で RLS が効く）
- 画面に戻ってきたとき（タブの切り替え・別端末から戻る）に最新の状態を読み直す
- ログイン前にブラウザに保存していた計画は、ログイン後のバナーからアカウントに取り込める

セットアップ手順：[docs/supabase-setup.md](docs/supabase-setup.md)

## 本物のAI（Claude）

- Edge Function `supabase/functions/breakdown-ai/index.ts` が Anthropic API（Claude Opus 5.5）を呼ぶ
  - 出力は JSON スキーマで固定（工程分解：title + steps / チャット：reply + operations）
  - 工程は `S1, S2…` の参照IDで AI に渡し、関数側で実IDに戻す。完了済みの工程の変更・進行中の工程の削除などの守れない操作は関数側でも除外
  - ログイン中のユーザーだけが呼べる（関数内でトークンを検証）。APIキーは Supabase Secrets のみ
  - 安全分類で断られた場合はサーバー側フォールバックで別モデルが引き継ぐ
- 関数が未デプロイ・接続できない場合、アプリは簡易AI（モック）で続行し、トーストで案内
- 手順：[docs/ai-setup.md](docs/ai-setup.md)
