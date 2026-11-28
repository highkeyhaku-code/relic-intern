# デスクトップ版（フェーズ3）

Web 版と同じ画面をデスクトップアプリ（Electron）の中で動かし、
**常に最前面に表示される小さなウィジェット**から今の工程を開始・完了できます。

## できること

| 機能 | 内容 |
| --- | --- |
| メイン画面 | Web 版と同じ画面。ログイン・計画・AIチャット・集中画面など |
| ウィジェット | 常に最前面・枠なしの小さな窓。今の工程と経過時間を表示し、その場で「開始」「完了」 |
| 透過表示 | マウスが乗っていないときは半透明になり、作業の邪魔をしない |
| 同期 | メイン画面とウィジェットは即座に同期。Web 版（ブラウザ・別の端末）での変更も15秒以内に反映 |
| 常駐 | ウィジェット表示中はメイン画面を閉じても常駐。トレイ（タスクバー/メニューバー）から表示切り替え・終了 |
| 外部リンク | 参考リンクなどは既定のブラウザで開く |

### 使い方

1. メイン画面右上の「ウィジェット」ボタンで表示・非表示
2. 集中画面の右上のアイコン（ウィジェットで続ける）で、メイン画面を隠してウィジェットだけで作業
3. ウィジェットの上部をつかむと移動できます（位置は次回起動時も保持）
4. ウィジェットに表示されるのは「最後に集中画面を開いたプロジェクト」（なければ進行中の最新）

## 自分のPCで動かす

前提：Node.js 20 以上（`node -v` で確認）。リポジトリのフォルダで：

```bash
npm install
```

開発モード（画面の変更がすぐ反映される）：

```bash
npm run desktop:dev
```

ビルドしたものを起動：

```bash
npm run desktop:start
```

> クラウド保存・本物のAIを使うには、ビルド前に `.env` に Supabase の接続情報を入れておいてください
> （[supabase-setup.md](supabase-setup.md)）。接続情報はビルド時にアプリへ組み込まれます。

## インストーラーを作る

使っているPCのOS向けのインストーラーが `release/` にできます。

```bash
npm run desktop:dist
```

| OS | できるもの |
| --- | --- |
| Windows | `Breakdown Setup x.y.z.exe`（インストーラー） |
| macOS | `Breakdown-x.y.z.dmg` |
| Linux | `Breakdown-x.y.z.AppImage` |

- コード署名はしていないため、初回起動時に OS の警告が出ます
  （Windows：「詳細情報」→「実行」／macOS：アプリを右クリック →「開く」）
- 各 OS のインストーラーは、その OS の上でビルドしてください

## 仕組み（開発者向け）

```
electron/
├─ main.ts      メインプロセス：メイン画面・ウィジェット・トレイ・app:// プロトコル
└─ preload.ts   画面に公開する最小限の API（window.desktop）
src/
├─ lib/desktop.ts        window.desktop の型と判定
├─ lib/sync.ts           画面間の同期（BroadcastChannel）・定期的な読み直し・ウィジェット対象の記憶
└─ pages/WidgetPage.tsx  ウィジェットの画面（/widget）
scripts/
├─ build-electron.mjs    electron/*.ts → dist-electron/*.cjs（esbuild）
└─ desktop-dev.mjs       Vite 開発サーバー + Electron を起動
```

- 本番では `app://breakdown/` で `dist/` を配信（Web 版と同じルーティングがそのまま動く）
- 安全のため、画面には Node.js を渡さない（`contextIsolation: true`・`sandbox: true`）
- フェーズ4（OS自動操作）は `electron/main.ts` に機能を足し、`preload.ts` 経由で画面から呼ぶ
