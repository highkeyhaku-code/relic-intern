# Breakdown — AI-DrivenAutonomous_TaskBreakdown_Engine（〜フェーズ2）

漠然とした目標を入力すると、AIがすぐ着手できる工程（3〜8個）に分解し、
「今やるべき1つ」だけを表示する目標達成コパイロットのMVPです。

> AIは現在モック。保存先は **Supabase の接続情報があればクラウド（要ログイン）、なければブラウザの localStorage** に自動で切り替わります。

| フェーズ | 状態 | 内容 |
| --- | --- | --- |
| MVP | ✅ | AI工程分解・下書き確定・シングルタスク表示・進捗のブラウザ保存 |
| フェーズ1：AIとの対話 | ✅ | チャットで工程の追加・削除・修正・並べ替え・詳細化。変更は下書き表示 → 反映／破棄／元に戻す。作業中の相談 |
| フェーズ2：クラウド化 | ✅（Supabase 接続待ち） | メール＋パスワードのログイン、クラウド保存（RLSで本人のみ）、複数プロジェクト管理（進行中／完了／アーカイブ）、ブラウザ保存データの取り込み |

## 起動

```bash
npm install
npm run dev
```

クラウド保存を使う場合は [docs/supabase-setup.md](docs/supabase-setup.md) の手順で Supabase を準備し、`.env` に接続情報を設定してください。

## 技術スタック

| 分類 | 採用技術 | 理由 |
| --- | --- | --- |
| ビルド | Vite 5 + TypeScript | bolt.new の標準テンプレートと同じ構成でそのまま動く |
| UI | React 18 | 企画書の指定。フェーズ3（デスクトップ化）でも同じ画面を流用 |
| ルーティング | React Router v6 | SPA。集中画面だけナビなしの全画面レイアウト |
| スタイル | Tailwind CSS v3 + tailwindcss-animate | bolt で最も安定している v3 系 |
| UIコンポーネント | shadcn/ui（Radix UI ベース） | `components.json` 同梱。`npx shadcn add` で追加可能 |
| アイコン / 通知 | lucide-react / sonner | shadcn/ui 標準の組み合わせ |
| バックエンド（予定） | Supabase（Auth / Postgres + RLS / Edge Functions） | `@supabase/supabase-js` 導入済み、`supabase/schema.sql` 用意済み |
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
├─ /projects              プロジェクト：進行中／完了／アーカイブのタブ・アーカイブ・削除・ブラウザ保存データの取り込み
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
│   └─ index.ts                 ← Edge Function 呼び出しに差し替え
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
├─ functions/generate-breakdown 工程生成 Edge Function の仕様
└─ functions/plan-chat          計画調整・相談 Edge Function の仕様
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

### 次にやること（Supabase 接続後）

- 工程生成・計画調整用の Edge Function（`supabase/functions/*/README.md`）を作り、`src/lib/ai/index.ts` を差し替え（APIキーはブラウザに置かない）
