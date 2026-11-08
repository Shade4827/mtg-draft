# MTG Draft

友人同士でマジック：ザ・ギャザリングのブースタードラフトを進める Web アプリです。パックは実物を使い、アプリはデジタルパックを作りません。各自が手元のカードを登録し、ピックとパスをリアルタイムで同期します。プールの履歴も残します。

公開先は Cloudflare Workers 上の [draft.shade4827.net](https://draft.shade4827.net) です。個人サイト [shade4827.net](https://github.com/Shade4827/shade4827.net) とは別の Worker にします。

いま入っているのは **ステップ 1（基盤）** だけです。トップページと疎通確認用の `GET /api/health` 以外の機能はありません。Durable Objects、カード検索、ドラフト進行はまだ実装していません。

## 技術スタック

| 層                   | 採用                                                                                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| アプリ               | Nuxt 4、Vue 3、TypeScript                                                                                                           |
| ツールチェーン       | [Vite+](https://viteplus.dev)（`vite-plus` / `vp`）。作成、依存関係のインストール、フォーマット、リント、型チェック、ユニットテスト |
| サーバ               | Nitro `cloudflare_module`（Cloudflare Workers）                                                                                     |
| デプロイ設定         | Wrangler（`wrangler.jsonc`）。Worker 名は `mtg-draft`                                                                               |
| パッケージマネージャ | pnpm 12.18.0（`packageManager` で固定）。操作は Vite+ の `vp` に任せる                                                              |

Vite+ は Vite 8 / Rolldown を Nuxt のバンドラとして使います。Nuxt 4.6 の `@nuxt/vite-builder` は Vite 8 を要求します。`pnpm-workspace.yaml` の `overrides` で `vite` を `@voidzero-dev/vite-plus-core@1.5.0` に、`vitest` を Vite+ 同梱の 5.1.0 に揃えます。ビルドログには `Vite 8.x via Vite+` と出ます。

## 前提

- Node.js 22.18 以上。Vite+ に含まれる Vitest 5 は `^22.18.0 || ^24.11.0 || >=26.0.0` を要求します。22 または 24 の偶数版を使います。
- pnpm 12.18.0。`package.json` の `packageManager` で固定しています。普段は `vp` がこの版を取得するので、pnpm を別に入れる必要はありません。
- Vite+ の `vp` コマンド。プロジェクトの devDependency `vite-plus` がローカルの `vp` を提供します。グローバルに入れておくと、どのディレクトリからでも同じコマンド名で呼べます。依存関係の追加や削除も `vp add` と `vp remove` を使います。

## 環境構築

1. Node.js 22.18 以上を入れます。
2. リポジトリをクローンし、そのディレクトリへ移動します。

   ```bash
   git clone https://github.com/Shade4827/mtg-draft.git
   cd mtg-draft
   ```

3. Vite+ を用意します。まだ `vp` が無い場合は、グローバル CLI を入れます。

   ```bash
   curl -fsSL https://vite.plus | bash
   ```

   インストール後はシェルを開き直します。グローバルの `vp` は、プロジェクトに `vite-plus` があるとそちらの版へ委譲します。

4. 依存関係を入れます。

   ```bash
   vp install
   ```

   `vp install` は下で pnpm 12.18.0 を使います。ロックファイルは `pnpm-lock.yaml` です。

5. `postinstall` で `nuxt prepare` が走り、`.nuxt` の型が生成されます。pnpm は依存パッケージの install script を既定で実行しません。`esbuild` と `workerd`（Wrangler のローカル実行に必要）は `pnpm-workspace.yaml` の `allowBuilds` で許可してあります。

6. 開発サーバを起動します。

   ```bash
   vp run dev
   ```

   ブラウザで `http://localhost:3000` を開きます。

## 開発、ビルド、チェック

`vp dev` と `vp build` は **Vite 本体**の開発サーバと本番ビルドです。Nuxt アプリの起動や Workers 向けビルドにはなりません。開発とビルドは、必ず `vp run dev` と `vp run build` を使います。中身は `nuxt dev` と `nuxt build` です。

| やりたいこと                         | コマンド               |
| ------------------------------------ | ---------------------- |
| 依存関係のインストール               | `vp install`           |
| 開発サーバ                           | `vp run dev`           |
| Workers 向け本番ビルド               | `vp run build`         |
| ビルド結果を Wrangler でローカル確認 | `vp run preview`       |
| フォーマット + リント + 型チェック   | `vp check`             |
| リントのみ                           | `vp lint`              |
| フォーマットのみ                     | `vp fmt`               |
| ユニットテスト（Vitest）             | `vp test`              |
| フォーマットとリントの自動修正       | `vp check --fix`       |
| デプロイ                             | `vp run deploy`        |
| 依存パッケージの追加                 | `vp add` / `vp add -D` |
| 依存パッケージの削除                 | `vp remove`            |

`vp` が PATH に無いときは、上のグローバル CLI を入れるか、インストール後の `./node_modules/.bin/vp` を使います。パッケージの操作に pnpm を直接呼ぶ必要はありません。Vite+ が下で pnpm を実行します。

開発中の疎通確認:

```bash
curl -s http://localhost:3000/api/health
```

`{"ok":true,"service":"MTG Draft"}` が返ります。

本番ビルドの成果物は `.output/` です。`main` と静的アセットのパスは Nitro が `.output/server/wrangler.json` に書きます。ルートの `wrangler.jsonc` には `main` と `assets` を置かないでください。ルートのファイルだけを渡すと Worker の入口が見つかりません。`preview` と `deploy` は、ビルド後に `--config .output/server/wrangler.json` を付けて Wrangler を起動します。

ローカルで Workers ランタイムを使う場合は `vp run preview` です。ビルドから入るので、画面の確認は `vp run dev` の方が短いです。

リントとフォーマットの設定は `vite.config.ts` にあります。フォーマットは Oxfmt、リントと型チェックは Oxlint（tsgolint）、テストは Vitest です。

## ディレクトリ

```
app/                 Nuxt の UI。app.vue と pages/
server/api/          Nitro のサーバールート。いまは health のみ
shared/              クライアントとサーバで共有するコード
tests/               Vitest のユニットテスト
public/              そのまま配信する静的ファイル
nuxt.config.ts       Nuxt / Nitro（cloudflare_module）
vite.config.ts       Vite+ のフォーマット、リント、テスト。アプリのバンドラ設定ではない
pnpm-workspace.yaml  pnpm の overrides と allowBuilds
pnpm-lock.yaml       pnpm のロックファイル
wrangler.jsonc       Worker 名と compatibility_date。main と assets は書かない
AGENTS.md            エージェント向けの言語規則とコマンド
.cursor/rules/       Cursor に常時適用する言語規則
```

生成物の `.nuxt/`、`.output/`、`.wrangler/` はコミットしません。

## デプロイ

このリポジトリからはまだデプロイしていません。手順は次のとおりです。

1. Cloudflare にログインします。

   ```bash
   vp exec wrangler login
   ```

   API トークンで行う場合は、Wrangler の案内に従います。トークンの値はシェルの履歴やリポジトリに残さないでください。

2. ビルドしてデプロイします。

   ```bash
   vp run deploy
   ```

   Worker 名は `mtg-draft` です。`deploy` は `nuxt build` のあと `wrangler deploy --config .output/server/wrangler.json` を実行します。

3. カスタムドメイン `draft.shade4827.net` を、Cloudflare ダッシュボードでこの Worker に付けます（Workers → `mtg-draft` → ドメインとルート）。`wrangler.jsonc` の `routes` はコメントのままです。ダッシュボードでルートを作ったあと、コメントを外して宣言することもできます。

プルリクエストのプレビュー（Workers Builds の Preview URL）には `wrangler.jsonc` の `previews` が必要です。空のオブジェクトにしてあり、本番の `draft.shade4827.net` はプレビューに付きません。Durable Objects などを `env` から読むようになったら、プレビュー用のバインディングも `previews` に足します。

補足:

- `compatibility_date` は `2026-11-08` です。`2026-08-04` 以降は `nodejs_compat` が既定で有効なので、フラグは足していません。Nitro が生成する設定には `no_nodejs_compat_v2` が入ります。
- nitropack 2.12 以降は開発時の Cloudflare エミュレーションを内蔵しています。`nitro-cloudflare-dev` は入れないでください。
- バインディングは後から `event.context.cloudflare.env` で読みます。いまバインディングはありません。
- 秘密値は `.dev.vars`（gitignore 済み）に置き、`vp run cf-typegen`（`wrangler types`）で型を更新します。

## ロードマップ

1. **基盤**（このリポジトリの現状）。Nuxt、TypeScript、Vite+、Cloudflare Workers 向けの Nitro 設定、プレースホルダのトップページ。
2. **Scryfall Bulk Data によるカード検索。** ライブ API の連打は主経路にしない。セットを絞ったローカル検索を正とし、ライブ API は補助にする。
3. **Durable Objects のルームとピック / パス同期。** 1 ルーム = 1 つの状態機械。Workers 上の素の WebSocket では卓全体へ配れない。
4. **SQLite への永続化と Hibernation。** メモリだけの状態にはしない。アイドル中は Duration が積み上がらないようにする。
5. **UI の仕上げ。** カードグリッド、タイマー、座席など。

後回しにするもの: OCR、デジタルパック生成、本格的な認証、Socket.IO。ホスティングの第一候補は Cloudflare Workers のままです。

## 貢献

人が書く次の文章は日本語にします。

- プルリクエストのタイトルと本文
- 手書きのコミットメッセージ
- レビューコメント
- 自動生成でないコードコメント

ロックファイル、生成された型、スキャフォールドが置いた定型のコメントは、そのままで構いません。識別子、コマンド、パッケージ名、設定キーは英語のままです。

同じ規則を `AGENTS.md` と `.cursor/rules/language.mdc`（常時適用）に置いてあります。変更前に `vp check` と `vp test` を通してください。
