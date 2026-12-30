# MTG Draft

友人同士でマジック：ザ・ギャザリングのブースタードラフトを進める Web アプリです。パックは実物を使い、アプリはデジタルパックを作りません。各自が手元のカードを登録し、ピックとパスをリアルタイムで同期します。プールの履歴も残します。

公開中のサイトは [draft.shade4827.net](https://draft.shade4827.net) です。

ルームの作成と参加、席順、パック登録、ピックとパス、ドラフト状態の保存と期限後の削除、終了後のプール保存ができます。トップページからルームを作れます。カード検索はパック登録の中で使います。疎通確認用の `GET /api/health` もあります。仕様は [docs/draft-room.md](docs/draft-room.md) です。

## 技術スタック

| 層                   | 採用                                                                                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| アプリ               | Nuxt 4、Vue 3、TypeScript                                                                                                           |
| ツールチェーン       | [Vite+](https://viteplus.dev)（`vite-plus` / `vp`）。作成、依存関係のインストール、フォーマット、リント、型チェック、ユニットテスト |
| サーバ               | Nitro `cloudflare_module`（Cloudflare Workers）                                                                                     |
| デプロイ設定         | Wrangler（`wrangler.jsonc`）。Worker 名は `mtg-draft`                                                                               |
| パッケージマネージャ | pnpm 12.31.0（`packageManager` で固定）。操作は Vite+ の `vp` に任せる                                                              |

Vite+ は Vite 8 / Rolldown を Nuxt のバンドラとして使います。Nuxt 4.6 の `@nuxt/vite-builder` は Vite 8 を要求します。`pnpm-workspace.yaml` の `overrides` で `vite` を `@voidzero-dev/vite-plus-core@1.5.0` に、`vitest` を Vite+ 同梱の 5.1.0 に揃えます。ビルドログには `Vite 8.x via Vite+` と出ます。

## 前提

- Node.js 26（Active LTS、コードネーム Lithium）。版の正はルートの `.node-version`（中身はメジャーの `26`）です。パッチは各ツールが 26 系の最新を取ります。`package.json` の `engines.node` は `>=26` で、26 未満を入れない下限です。GitHub Actions と Workers Builds も `.node-version` を読みます。
- pnpm 12.31.0。`package.json` の `packageManager` で固定しています。普段は `vp` がこの版を取得するので、pnpm を別に入れる必要はありません。Workers Builds もこの `packageManager` を読みます。
- Vite+ の `vp` コマンド。プロジェクトの devDependency `vite-plus` がローカルの `vp` を提供します。グローバルに入れておくと、どのディレクトリからでも同じコマンド名で呼べます。依存関係の追加や削除も `vp add` と `vp remove` を使います。

## 環境構築

1. Node.js 26 を入れます。Vite+ の管理モードなら、リポジトリで `vp env install` とすると `.node-version` の 26 系が入ります。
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

   `vp install` は下で pnpm 12.31.0 を使います。ロックファイルは `pnpm-lock.yaml` です。

5. `postinstall` で `nuxt prepare` が走り、`.nuxt` の型が生成されます。pnpm は依存パッケージの install script を既定で実行しません。`esbuild` と `workerd`（Wrangler のローカル実行に必要）は `pnpm-workspace.yaml` の `allowBuilds` で許可してあります。

6. 開発サーバを起動します。

   ```bash
   vp run dev
   ```

   ブラウザで `http://localhost:3000` を開きます。

## 開発、ビルド、チェック

`vp dev` と `vp build` は **Vite 本体**の開発サーバと本番ビルドです。Nuxt アプリの起動や Workers 向けビルドにはなりません。開発とビルドは、必ず `vp run dev` と `vp run build` を使います。中身は `nuxt dev` と `nuxt build` です。

| やりたいこと                         | コマンド                 |
| ------------------------------------ | ------------------------ |
| 依存関係のインストール               | `vp install`             |
| 開発サーバ                           | `vp run dev`             |
| Workers 向け本番ビルド               | `vp run build`           |
| ビルド結果を Wrangler でローカル確認 | `vp run preview`         |
| フォーマット + リント + 型チェック   | `vp check`               |
| リントのみ                           | `vp lint`                |
| フォーマットのみ                     | `vp fmt`                 |
| ユニットテスト（Vitest）             | `vp test`                |
| 画面状態の一覧（Storybook）          | `vp run storybook`       |
| Storybook の静的ビルド               | `vp run build-storybook` |
| フォーマットとリントの自動修正       | `vp check --fix`         |
| デプロイ                             | `vp run deploy`          |
| カードデータの取り込み               | `vp run import-cards`    |
| 依存パッケージの追加                 | `vp add` / `vp add -D`   |
| 依存パッケージの削除                 | `vp remove`              |

プルリクエストと `main` への push では、GitHub Actions（`.github/workflows/ci.yml`）が Ubuntu 上で `vp check`、`vp lint`、`vp test`、`vp run build-storybook` を実行します。結果はプルリクエストの Checks に出ます。同じプルリクエストへ新しい push があると、進行中の古い実行はキャンセルされます。デプロイ、リモートの D1、カード取り込み、Storybook の公開はこのワークフローでは走りません。

`vp` が PATH に無いときは、上のグローバル CLI を入れるか、インストール後の `./node_modules/.bin/vp` を使います。パッケージの操作に pnpm を直接呼ぶ必要はありません。Vite+ が下で pnpm を実行します。

## 画面の状態を Storybook で見る

WebSocket や複数のブラウザを使わず、トップとルームの各状態を見るには Storybook を使います。表示は props を受け取るコンポーネントに分かれていて、接続とカード検索はページ側のままです。

```bash
vp run storybook
```

ブラウザで `http://localhost:6006` を開きます。ツールバーの viewport から、iPhone などのスマホ幅に切り替えられます。

新しい状態を足すときは `stories/` に story を追加します。モックは `stories/fixtures.ts` に、`shared/` の型へ合わせて置きます。`oracleId` や参加者 ID は UUID にします。トップは `HomeScreen` の args、ルームは `roomStory` に接続状態と、必要なときだけ `DraftBoardView` の状態を渡します。サイドバーの名前は story の `name` に文字列で書きます。接続や検索の処理は story から呼びません。表示用の型は `app/display/` にあります。

終了後のプールは「ルーム/終了後のプール」です。言語を選んで「テキストで保存」または「HTMLで保存」を押すと、そのファイルを保存できます。テキストは枚数とカード名だけです。HTML の画像 URL は Scryfall のものです。ファイルを開くと、その画像を Scryfall から読み込みます。

静的ファイルは `vp run build-storybook` で `storybook-static/` に出ます。このディレクトリはコミットしません。Storybook は Nuxt のモジュールではないので、Workers の本番ビルドには入りません。公開やデプロイはしません。

開発中の疎通確認:

```bash
curl -s http://localhost:3000/api/health
```

`{"ok":true,"service":"Passring"}` が返ります。

## ルームをローカルで試す

ルームは SQLite を持つ Durable Object です。`vp run dev` が使う Wrangler の `getPlatformProxy` は、同じ Worker 内の Durable Object を実行しません。カード検索の画面確認は `vp run dev` のままでよく、ルームの作成と WebSocket はビルド後の Worker で確認します。本番の D1 やリモートの Durable Object には繋ぎません。`--remote` は付けません。

カード検索とルームを同じローカル D1 で試すときは、先にフィクスチャを取り込みます。取り込みはリポジトリ直下の `.wrangler/state` に書きます。Wrangler が `/v3` を足すので、パスの末尾には `v3` を付けません。

```bash
vp exec wrangler d1 migrations apply mtg-draft --local
vp run import-cards -- --local --fixture tests/fixtures/scryfall-cards.json
vp run build
vp exec wrangler dev --config .output/server/wrangler.json --persist-to "$PWD/.wrangler/state"
```

フィクスチャの `oracle_id` を更新したあとは、同じ取り込みをもう一度実行してから、上の `wrangler dev` を起動します。`--config` が `.output/server/wrangler.json` でも、`--persist-to` はリポジトリ直下の `"$PWD/.wrangler/state"` にします。付けないと永続化先が `.output/server/.wrangler/` になり、空の D1 で `no such table: card_meta` になります。`.output/` はビルドのたびに消えるので、そこへは取り込みません。

`vp run preview` は、ビルドと、同じ `--persist-to` を付けた `wrangler dev` を続けて実行します。2回目以降で成果物が新しければ、`wrangler dev` の行だけでも足ります。既定の URL は `http://localhost:8787` です。ルームの Durable Object もこの `--persist-to` の下に残ります。`.wrangler/` を消すと卓の状態も消え、最初からやり直します。`--remote` は付けません。

1. ブラウザでトップを開き、表示名を入れてルームを作ります。
2. 表示された URL を、別のブラウザかプライベートウィンドウで開きます。表示名を入れて参加します。4人揃うまで開始ボタンは押せません。8人を超えると参加できません。
3. 開始前に、ホストが他の参加者を追い出せます。開始すると席順が決まり、追い出しと新しい参加はできなくなります。
4. 参加したウィンドウを再読み込みします。同じブラウザなら、保存した ID で戻ります。
5. 4 人以上そろったらホストが登録方法を選んで開始します。各自が登録する方式か、ホストが参加者の人数ぶんのパックを登録して配る方式かです。選んだ方法は 3 巡とも変わりません。席順はこの開始で決まります。開始したあとの人数は変わりません。
6. パックのカードは、カード検索の結果から 1 枚ずつ追加するか、MTG Arena や Moxfield 形式のテキストを貼り付けてまとめて追加します。検索とテキストの照合を試すには、先にローカルのカードデータを入れてください（「カード検索」のフィクスチャ）。この巡の枚数と違うパックは警告を出しますが、そのまま登録できます。カードリストは「カードリストを読み込む」から開いて読み取ります。参加者の人数分がそろうと、その巡のピックが始まります。

テキストの例:

```text
Deck
1 Lightning Bolt (2XM) 117
1 稲妻
Counterspell

Sideboard
1 Sol Ring
```

空行と `Deck`、`Sideboard` は無視します。`About` より下はカードではないので無視します。枚数の無い行は 1 枚です。括弧内のセット略号とコレクター番号は無視します。1 行の先頭の数は 1 から 99 までを枚数とし、`1996 World Champion` のような年号で始まる名前はカード名の一部にします。

カード名は、取り込んだデータにある英語名、各面の名前、日本語名で照合します。日本語名が無いカードは英語名だけです。古い印刷だけの日本語名や、読み仮名は一致しません。セット名とコレクター番号は画面に出さず、保存もしません。同じ名前が複数あっても、セット略号では分けません。重複を除いて 80 種類までです。

画面の状態だけ見るときは Storybook の「ルーム/パック登録」にある「テキスト登録」です。

```bash
vp run storybook
```

ブラウザで `http://localhost:6006` を開きます。照合 API だけをローカル D1 で見るときは、上の `wrangler dev` のあとで次を実行します。

```bash
curl -s http://localhost:8787/api/cards/deck-list \
  -H 'content-type: application/json' \
  -d '{"names":["Lightning Bolt","稲妻"]}'
```

7. 手元のカードを選んで「確定」します。確定は取り消せません。次の席は受け取り待ちになり、自分のピックを確定したあと、溜まっているパックを受け取ります。1 巡目と 3 巡目は席番号が増える向き、2 巡目は減る向きです。3 巡が終わると、自分のピックだけが表示されます。そこから、自分のプールをテキストか HTML で保存できます。言語は日本語か英語です。日本語名がカードデータに無いカードは英語名になります。テキストの 1 行は枚数とカード名だけです。セット略号とコレクター番号は入れません。

   日本語の例:

   ```text
   2 稲妻
   1 Island
   ```

   同じプールの英語の例:

   ```text
   2 Lightning Bolt
   1 Island
   ```

   HTML は各カードの画像と Scryfall へのリンクです。ファイルにスクリプトはなく、画像の URL はカードデータに保存された Scryfall の URL だけを使います。ファイルを開くと、画像は Scryfall から読み込まれます。名前は、パックを登録したときに卓へ保存した英語名と日本語名です。画像の照合は `POST /api/cards/pool-art` で、卓の状態には画像 URL を足しません。

   ```bash
   curl -s http://localhost:8787/api/cards/pool-art \
     -H 'content-type: application/json' \
     -d '{"oracleIds":["11111111-1111-4111-8111-000000000001"]}'
   ```

再読み込み、切断、別タブでも、サーバに卓が残っていれば最後の状態が届きます。未開始、進行中、3 巡が終わったあと、どの卓も最後の操作から 24 時間で Durable Object のストレージが消え、それ以降は最初からやり直します。待っている間のポーリングはありません。期間の詳細は [docs/draft-room.md](docs/draft-room.md) の「実装で置いたこと」です。

本番ビルドの成果物は `.output/` です。`main` と静的アセットのパスは Nitro が `.output/server/wrangler.json` に書きます。ルートの `wrangler.jsonc` には `main` と `assets` を置かないでください。ルートのファイルだけを渡すと Worker の入口が見つかりません。`preview` と `deploy` は、ビルド後に `--config .output/server/wrangler.json` を付けて Wrangler を起動します。`preview` は、ローカル D1 を共有するため `--persist-to "$PWD/.wrangler/state"` も付けます。

ローカルで Workers ランタイムを使う場合は `vp run preview` です。カード検索だけなら `vp run dev` の方が短いです。ルームは上の手順です。

リントとフォーマットの設定は `vite.config.ts` にあります。フォーマットは Oxfmt、リントと型チェックは Oxlint（tsgolint）、テストは Vitest です。

## ディレクトリ

```
docs/                ルームとドラフトの仕様
.storybook/          Storybook の設定。アプリのビルドには入らない
stories/             画面状態の story とモック
app/                 Nuxt の UI。トップページとルーム
server/api/          Nitro のサーバールート。health、カード検索、デッキリストの照合、プールの画像、ルーム作成
server/utils/        D1 と Durable Object へアクセスするサーバ専用の関数
worker/              Durable Object の DraftRoom と、本番ビルドの Worker 入口
shared/              クライアントとサーバで共有するコード（正規化、マージ、検索 SQL、デッキリスト、ルーム規則）
scripts/             Worker の外で動くカード取り込み
migrations/          D1 のマイグレーション
tests/               Vitest のユニットテストと、ローカル D1 への取り込みテスト
public/              そのまま配信する静的ファイル
.github/workflows/   チェックとテスト、月次のカード取り込み
nuxt.config.ts       Nuxt / Nitro（cloudflare_module）
vite.config.ts       Vite+ のフォーマット、リント、テスト。アプリのバンドラ設定ではない
pnpm-workspace.yaml  pnpm の overrides と allowBuilds
pnpm-lock.yaml       pnpm のロックファイル
.node-version        Node.js の版。メジャーの 26。GitHub Actions、Workers Builds、Vite+ が読む
wrangler.jsonc       Worker 名、D1、Durable Object、回数制限、compatibility_date。main と assets は書かない
```

生成物の `.nuxt/`、`.output/`、`.wrangler/`、`storybook-static/` はコミットしません。

## カード検索

まとめ方、検索、取り込みの書き込み量は [docs/card-search.md](docs/card-search.md) にあります。

### データベースを作る

Cloudflare 上のデータベースは、自分のアカウントに作ります。リポジトリに入っている `database_id` は、自分の値に置き換えてから `--remote` を実行します。

1. データベースを作ります。すでに自分のデータベースがあるときは、作り直さずに、その `database_id` を次の手順で使います。

   ```bash
   vp exec wrangler d1 create mtg-draft
   ```

2. 自分の `database_id` を、`wrangler.jsonc` の `d1_databases` と `previews.d1_databases` の両方へ書き、いま入っている値と置き換えます。二つの値は同じにします。バインディング名は `DB` です。`remote` は付けません。付けると `vp run dev` が、その `database_id` の D1 を読みます。

3. マイグレーションを本番に適用します。

   ```bash
   vp exec wrangler d1 migrations apply mtg-draft --remote
   ```

4. 初回の取り込みです。All Cards をダウンロードします。

   ```bash
   vp run import-cards -- --remote
   ```

   `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` が環境に必要です。トークンの権限は下の「定期更新」です。設定だけ確認するときは `vp run import-cards -- --plan --remote` です。D1 にも Scryfall にも接続しません。

ローカルで画面を試すときは、小さなフィクスチャで足ります。

```bash
vp exec wrangler d1 migrations apply mtg-draft --local
vp run import-cards -- --local --fixture tests/fixtures/scryfall-cards.json
vp run dev
```

`--local` はリポジトリ直下の `.wrangler/state` を渡し、Wrangler が `/v3` を足して `.wrangler/state/v3` に書きます。`vp run dev` のカード検索はこの場所を読みます。ルームの確認は `vp run dev` ではなく、上の「ルームをローカルで試す」にある `wrangler dev --persist-to "$PWD/.wrangler/state"` を使います。`--remote` を付けない限り本番には書きません。

### 定期更新

`.github/workflows/import-cards.yml` が毎月1日 18:00 UTC と、Actions の手動実行（`workflow_dispatch`）で取り込みます。先にリモートへマイグレーションを適用してから取り込みます。

リポジトリシークレット:

| 名前                    | 内容                        |
| ----------------------- | --------------------------- |
| `CLOUDFLARE_API_TOKEN`  | 下の権限を持つ API トークン |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare のアカウント ID  |

トークンは「マイプロフィール → API トークン → カスタムトークン」で作ります。権限は **アカウントの D1 の編集** です。対象アカウントを含めます。値はリポジトリにコミットしません。

取り込みは公開中の表を直接書き換えません。`cards_a` と `cards_b` のうち、いま検索が読んでいない側へ差分を書き、最後に `card_meta.active_slot` を1行更新します。途中で失敗しても検索は前のスロットのままです。同じスロットへの再実行は、内容ハッシュが違う行だけを更新するので続きから入れます。

## 呼び出しの上限

`/api/*` は Workers の [Rate Limiting バインディング](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) で、`CF-Connecting-IP` ごとに回数を見ます。公式ドキュメントに有料プランの条件はなく、バインディング自体の追加料金はありません。数えるのは Workers のリクエストと CPU 時間です。期間に使える値は 10 秒か 60 秒で、ここでは 60 秒です。回数は Cloudflare のロケーションごとの概算で、ロケーションをまたいだ厳密な合計にはなりません。

| 対象                                          | 60 秒あたり                        |
| --------------------------------------------- | ---------------------------------- |
| 検索、メタデータ、疎通確認、その他の `/api/*` | 240 回                             |
| デッキリストの照合                            | 上の枠を 1 回につき 4 として数える |
| プール画像                                    | 上の枠を 1 回につき 2 として数える |
| 部屋の作成 `POST /api/rooms`                  | 別枠で 4 回                        |

4〜8 人が検索しながらドラフトする分には足ります。部屋の作成は Durable Object を作るので、検索とは別の小さい枠です。バインディングが無い本番と `*.workers.dev` のプレビューは 503 を返します。`localhost`、`127.0.0.1`、`[::1]` でバインディングが無いときだけ、回数を見ずに通します。

上限を超えると HTTP 429、`statusMessage` は `rate_limited` です。画面は、もともとの失敗メッセージのままです。

`POST /api/*` は `Origin` を見ます。次を通し、それ以外は 403（`forbidden_origin`）です。

- `shared/site.ts` の `site.url`。自分のドメインで公開するときは、この値をそのドメインにします
- `http://localhost`、`http://127.0.0.1`、`http://[::1]`（ポートは問わない）
- `https://*.workers.dev`（プレビュー）

`Origin` が無いリクエストはブラウザ以外なので通します。`Sec-Fetch-Site: cross-site` は拒否します。`curl` の例は `Origin` なしのまま使えます。

ダッシュボードでレート制限ルールを足す必要はありません。`wrangler.jsonc` の `ratelimits` が、デプロイ時にバインディングになります。プレビューは継承しないので、`previews.ratelimits` にも同じものを書いてあります。`namespace_id` は、自分の Cloudflare アカウントの中で一意な正の整数です。API 用と部屋の作成用で別の値にします。リポジトリにある値は `51001` と `51002` です。自分のアカウントのほかの Worker が同じ値を使っていなければ、そのままで構いません。同じ値だとカウンタを共有します。本番と `previews.ratelimits` は同じ値にします。

デッキリストが 80 種類を超えると、画面は「一度に読み取れるカード名は80種類までです。」と出します。API は HTTP 400、`invalid_body` です。

## デプロイ

自分の Cloudflare アカウントへ出す手順です。カードデータ用の D1 は、先に「データベースを作る」で自分の `database_id` に置き換えておきます。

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

3. 自分のドメインをこの Worker に付けるときは、Cloudflare ダッシュボードの Workers → `mtg-draft` → ドメインとルートを使います。`wrangler.jsonc` の `routes` はコメントのままです。ダッシュボードでルートを作ったあと、コメントを外し、パターンを自分のドメインに書き換えて宣言することもできます。

4. 自分のドメインで公開するときは、`shared/site.ts` の `host` と `url` をそのドメインにします。ページの URL と、`POST /api/*` が許可する `Origin` は、この `url` を使います。

Workers Builds の Node.js はルートの `.node-version`（メジャーの `26`）から決まり、pnpm は `package.json` の `packageManager`（`pnpm@12.31.0`）から決まります。ダッシュボードのビルド変数に `NODE_VERSION` や `PNPM_VERSION` を置いている場合は、リポジトリの指定と食い違わないように外すか揃えてください。`packageManager` があるときは、pnpm の版は `PNPM_VERSION` より `packageManager` が優先されます。

プルリクエストのプレビュー（Workers Builds の Preview URL）には `wrangler.jsonc` の `previews` が必要です。D1 は、上で置き換えた自分の `database_id` を本番とプレビューの両方に書きます。Durable Object のバインディング `ROOMS` は、本番と `previews.durable_objects.bindings` の両方にあります。クラスと migrations はトップレベルです。本番のカスタムドメインはプレビューに付きません。回数制限の `namespace_id` も、本番と `previews.ratelimits` で同じ自分の値にします。

補足:

- `compatibility_date` は `2026-11-08` です。`2026-08-04` 以降は `nodejs_compat` が既定で有効なので、フラグは足していません。Nitro が生成する設定には `no_nodejs_compat_v2` が入ります。
- nitropack 2.12 以降は開発時の Cloudflare エミュレーションを内蔵しています。`nitro-cloudflare-dev` は入れないでください。
- D1 バインディング `DB` は `event.context.cloudflare.env.DB` で読みます。検索ルートは `SELECT` だけを実行します。ルームのバインディング `ROOMS` は `event.context.cloudflare.env.ROOMS` で読みます。卓の状態は D1 には書きません。
- 秘密値は `.dev.vars`（gitignore 済み）に置き、`vp run cf-typegen`（`wrangler types`）で型を更新します。

## 貢献

人が書く次の文章は日本語にします。

- プルリクエストのタイトルと本文
- 手書きのコミットメッセージ
- レビューコメント
- 自動生成でないコードコメント

ロックファイル、生成された型、スキャフォールドが置いた定型のコメントは、そのままで構いません。識別子、コマンド、パッケージ名、設定キーは英語のままです。

変更前に `vp check` と `vp test` を通してください。

## ライセンス

このリポジトリのコードは [MIT License](LICENSE) です。カードの名前や画像、同梱しているライブラリは対象外です。それらについては [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) を見てください。
