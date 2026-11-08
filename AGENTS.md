# エージェント向け

このリポジトリで人が書く文章は日本語にする。対象は次のとおり。

- プルリクエストのタイトルと本文
- 手書きのコミットメッセージ
- レビューコメント
- 自動生成でないコードコメント

ロックファイル、生成された型、スキャフォールドが置いた定型のコメントは書き換えない。識別子、コマンド、パッケージ名、設定キーはそのままにする。

同じ規則は `.cursor/rules/language.mdc`（`alwaysApply: true`）と README の「貢献」にある。

## コマンド

パッケージマネージャは pnpm 12.18.0（`packageManager`）で、操作は Vite+ に任せる。`npm` も `pnpm` も直接呼ばない。

アプリの起動とビルドは Nuxt が行う。`vp dev` と `vp build` は Vite 本体であり、このアプリには使わない。

- インストール: `vp install`
- 依存の追加と削除: `vp add`、`vp add -D`、`vp remove`
- 開発: `vp run dev`
- 本番ビルド: `vp run build`
- フォーマット、リント、型チェック: `vp check`
- リントのみ: `vp lint`
- テスト: `vp test`

手順とデプロイは README を見る。Durable Objects、カード検索、ドラフト進行は、ロードマップの該当ステップまで実装しない。
