# MTG Draft

友人同士のブースタードラフトを進めるための Web アプリです。パックは実物を使い、アプリはデジタルパックを作りません。ピックとパスのタイミング、手元のカード、プールだけをオンラインで揃えます。

公開先は Cloudflare Workers 上の [draft.shade4827.net](https://draft.shade4827.net) です。このリポジトリは個人サイト [shade4827.net](https://github.com/Shade4827/shade4827.net) とは別の Worker です。

いま入っているのは **ステップ 1（基盤）** だけです。トップページと疎通確認用の `GET /api/health` 以外の機能はありません。Durable Objects、カード検索、ドラフト進行はまだ実装していません。

## 技術スタック

| 層                   | 採用                                                                                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| アプリ               | Nuxt 4、Vue 3、TypeScript                                                                                                           |
| ツールチェーン       | [Vite+](https://viteplus.dev)（`vite-plus` / `vp`）。作成、依存関係のインストール、フォーマット、リント、型チェック、ユニットテスト |
| サーバ               | Nitro `cloudflare_module`（Cloudflare Workers）                                                                                     |
| デプロイ設定         | Wrangler（`wrangler.jsonc`）。Worker 名は `mtg-draft`                                                                               |
| パッケージマネージャ | npm 12（`package.json` の `devEngines`。`vp install` が必要なら取得する）                                                           |

Vite+ は Vite 8 / Rolldown を Nuxt のバンドラとして使います。Nuxt 4.6 の `@nuxt/vite-builder` は Vite 8 を要求し、`vp create` が `overrides.vite` に `@voidzero-dev/vite-plus-core` を入れます。ビルドログには `Vite 8.x via Vite+` と出ます。

## Vite+ と Nuxt のコマンドの違い

`vp dev` と `vp build` は **Vite 本体**の開発サーバと本番ビルドです。Nuxt アプリの起動や Workers 向けビルドにはなりません。Nuxt 側は `package.json` のスクリプトを `vp run` で実行します。

| やりたいこと                         | コマンド             |
| ------------------------------------ | -------------------- |
| 依存関係のインストール               | `vp install`         |
| 開発サーバ                           | `vp run dev`         |
| Workers 向け本番ビルド               | `vp run build`       |
| ビルド結果を Wrangler でローカル確認 | `vp run preview`     |
| フォーマット + リント + 型チェック   | `vp check`           |
| リントのみ / フォーマットのみ        | `vp lint` / `vp fmt` |
| ユニットテスト（Vitest）             | `vp test`            |
| デプロイ（手動。この PR では未実施） | `vp run deploy`      |

`vp` はプロジェクトローカルの `vite-plus` が提供します。グローバルの `vp` を入れている場合、開発コマンドはローカルの版に委譲されます。未導入なら `npx vp <command>` でも同じです。

## セットアップ

Node.js 22.18 以上が必要です。Vite+ に含まれる Vitest 5 がこの範囲を要求します。

```bash
vp install
```

`package.json` の `devEngines` は npm 12.2.2 を指定しています。`vp install` は、いまの npm がその版でなければ取得してからインストールします。npm 11 で直接 `npm install` すると、版の不一致で止まります。

`postinstall` で `nuxt prepare` が走り、`.nuxt` の型が生成されます。npm 12 では依存パッケージの install script が既定で止まります。`esbuild` と `workerd`（Wrangler のローカル実行に必要）は `allowScripts` で許可してあります。

## 開発

```bash
vp run dev
```

ブラウザで `http://localhost:3000` を開きます。疎通確認は `GET /api/health` です。

```bash
curl -s http://localhost:3000/api/health
```

## リント、フォーマット、テスト

設定は `vite.config.ts` にまとめてあります。フォーマットは Oxfmt、リントと型チェックは Oxlint（tsgolint）、テストは Vitest です。

```bash
vp check
vp test
```

ファイルを直すときは `vp check --fix` です。

## ビルド

```bash
vp run build
```

成果物は `.output/` です。`main` と静的アセットのパスは Nitro が `.output/server/wrangler.json` に書きます。ルートの `wrangler.jsonc` には `main` と `assets` を置かないでください。ルートのファイルだけを渡すと Worker の入口が見つかりません。`preview` と `deploy` は、ビルド後に `--config .output/server/wrangler.json` を付けて Wrangler を起動します。

ローカルで Workers ランタイムを使う場合:

```bash
vp run preview
```

初回ビルドが入るので、開発中の確認は `vp run dev` の方が短いです。

## デプロイ

このリポジトリからはまだデプロイしていません。出す前に、手元で Cloudflare へログインします。

```bash
npx wrangler login
```

API トークンで行う場合は、トークンをシェルに残さず Wrangler の案内に従います。トークンの値はコミットしないでください。

```bash
vp run deploy
```

Worker 名は `mtg-draft` です。カスタムドメイン `draft.shade4827.net` は Cloudflare ダッシュボードでこの Worker に付けます。`wrangler.jsonc` の `routes` はコメントのままにしてあります。ダッシュボード側でルートを作ったあと、コメントを外して宣言することもできます。

補足:

- `compatibility_date` は `2026-11-08` です。`2026-08-04` 以降は `nodejs_compat` が既定で有効なので、フラグは足していません。Nitro が生成する設定には `no_nodejs_compat_v2` が入ります。
- nitropack 2.12 以降は開発時の Cloudflare エミュレーションを内蔵しています。`nitro-cloudflare-dev` は入れないでください。
- バインディングは後から `event.context.cloudflare.env` で読みます。いまバインディングはありません。
- 秘密値は `.dev.vars`（gitignore 済み）に置き、`vp run cf-typegen`（`wrangler types`）で型を更新します。

## ロードマップ

1. **基盤**（このリポジトリの現状）。Nuxt、TypeScript、Vite+、Cloudflare Workers 向けの Nitro 設定、プレースホルダのトップページ。
2. **Scryfall Bulk Data によるカード検索。** ライブ API の連打は主経路にしない。セットを絞ったローカル検索を正とし、ライブ API は補助にする。
3. **Durable Objects のルームとピック / パス同期。** 1 ルーム = 1 つの状態機械。Workers 上の素の WebSocket では卓全体へ配れない。
4. **SQLite への永続化と Hibernation。** メモリだけの状態にはしない。アイドル中に Duration が積み上がらないようにする。
5. **UI の仕上げ。** カードグリッド、タイマー、座席など。

後回しにするもの: OCR、デジタルパック生成、本格的な認証、Socket.IO。ホスティングの第一候補は Cloudflare Workers のままです。
