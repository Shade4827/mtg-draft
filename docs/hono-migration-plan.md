# Hono と cf への移行

この文書は、現行のサーバ実装と、Cloudflare CLI（`cf`）の公式ドキュメントを読んだうえでの移行計画です。ルームとドラフトの規則は [draft-room.md](draft-room.md)、カード検索は [card-search.md](card-search.md) です。実装、設定、依存パッケージの変更は、後続の段階で行います。

目標は二つです。API と WebSocket の転送を Hono の Worker へ移すことと、そのあと `cf` 1.0 へ移れることです。移行後の Nuxt は `server/` を使いません。

## 目的

`/api/*`、Origin チェックと回数制限、`DraftRoom`、`/rooms/:id/ws` の転送を、Hono の Worker に集めます。Nuxt は静的アセットだけを作り、同じ Worker が配信します。パス、メソッド、応答の JSON、エラーの `statusMessage`、Origin と回数制限は、画面と README が今使っている形のままにします。

画面は今 `$fetch` と `useFetch` でパスを直接呼び、応答の型は `shared/` から読んでいます。Hono の RPC クライアント（`hc`）は、ルートが揃ってから検討します。

以前の案は、Nitro の `server/api/[...].ts` から Hono を呼ぶものでした。その案では `server/` が残ります。`cf` の Nuxt 自動設定は `server/` があると止まるので、この文書では採用しません。

## 前提

現行の実行環境は次のとおりです。

| 項目         | 現行                                                                                                                  |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| アプリ       | Nuxt 4.6.4、Vue 3。SSR は既定のまま                                                                                   |
| サーバ       | Nitro 2.13.6（nitropack）、preset `cloudflare_module`                                                                 |
| 実行         | Cloudflare Workers。Worker 名は `mtg-draft`。デプロイは Wrangler                                                      |
| カードデータ | D1 バインディング `DB`。検索系は `SELECT` だけ                                                                        |
| 卓の状態     | SQLite の Durable Object `DraftRoom`。バインディング `ROOMS`                                                          |
| 回数制限     | Workers の Rate Limiting。`API_RATE_LIMIT` と `ROOM_RATE_LIMIT`                                                       |
| 本番の入口   | `nuxt build` のときだけ `worker/entry.ts`。`DraftRoom` を export し、ルームの WebSocket を先に転送する                |
| 開発         | `vp run dev` は Worker 入口を使わない。カード検索はここでも動く。ルームの作成と WebSocket はビルド後の `wrangler dev` |

Cloudflare の無料枠を維持します。Worker は 1 つのままにし、D1 と Durable Object と回数制限のバインディングも今の名前のまま使います。検索のたびに D1 へ書かないこと、待っている卓を Hibernation に入れること、卓の状態を D1 に置かないことは、[draft-room.md](draft-room.md) の「実装の予定」と同じ制約です。

2026-12-09 に `cf migrate --dry-run` を試したところ、次の 2 点で止まりました。

1. `cf` の Nuxt 自動設定は Nuxt 4.7.0 以上を要求する。このリポジトリは 4.6.4 である。
2. `server/api` と `server/middleware` がある。`cf` が使う Nuxt の Vite サーバービルダー（`server.builder: "vite"` と `@cloudflare/vite-plugin`）は、`server/` のルート、ミドルウェア、プラグインに対応していない。

同じ制限は、Cloudflare の workers-sdk にある Nuxt 対応の説明とも一致します。Nuxt 4.7.0 が下限であること、Vite サーバービルダーはサーバの実行環境を持たないこと、`server/api/`、`server/routes/`、`server/middleware/`、`server/plugins/` があると自動設定がエラーで止まること、`ssr: false` のときは静的ビルドを SPA として配信することです。Nuxt 4.7.0 のリリース（2026-11-23）にも、Cloudflare Vite plugin v2 の対応が入っています。

`cf migrate` の公式手順は、[Migrate a Wrangler project](https://developers.cloudflare.com/cf/wrangler/migrate/) です。`cloudflare.config.ts` を書き、Durable Object の migration などは手作業として残します。この計画の執筆時点では、`cf migrate --dry-run` を再実行していません。再実行の結果は、実装の段階で確認します。

## 目標構成

移行後は、次の分担にします。

| 役割              | 置き場所                                                                       |
| ----------------- | ------------------------------------------------------------------------------ |
| HTTP API 7 本     | Hono。`/api/health`、カード 5 本、`POST /api/rooms`                            |
| Origin と回数制限 | Hono の middleware。判定は今の `shared/api-guard.ts`                           |
| WebSocket の転送  | Hono の Worker 入口。`/rooms/:id/ws` を `DraftRoom` へ渡す                     |
| Durable Object    | `DraftRoom` を同じ Worker から export する。クラス名と SQLite の中身は変えない |
| 画面              | Nuxt。`server/` は置かない。ビルド結果は静的ファイル                           |
| 配信              | 1 つの Worker。`/api/*` と `/rooms/:id/ws` は Hono、それ以外は静的アセット     |

Worker のソースは `server/` の外に置きます。案は `worker/app.ts` に Hono を置き、`worker/entry.ts` をその Worker の入口にすることです。`DraftRoom` の export は今と同じく入口から行います。Nitro の `cloudflare_module` と、Nitro の入口を包む今の `worker/entry.ts` は、切り替えの段階で外します。

バインディングは、Hono の `c.env` から読みます。`DB`、`ROOMS`、`API_RATE_LIMIT`、`ROOM_RATE_LIMIT` です。`@cloudflare/workers-types` の巨大なグローバル型は、Nuxt の画面側へ混ぜません。`worker/tsconfig.json` は今も Durable Object 用です。Hono のコードも、ハンドラが使う最小の型で足ります。

### サーバに依存している画面

`server/` を外す前に、画面がサーバ描画や Nitro に頼っている箇所を外します。該当は次のとおりです。

| 箇所                             | 今の動き                                                               | 静的配信で必要なこと                                                                 |
| -------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `app/pages/index.vue`            | `await useFetch("/api/cards/meta")`。SSR のときにサーバから API を呼ぶ | ブラウザから同じパスを呼ぶ。取得中と失敗の表示は今の `meta` / `metaError` に合わせる |
| `app/pages/rooms/[id]/index.vue` | `useRequestURL()` で共有 URL の origin を作る                          | ブラウザでは `location.origin` で足りる。サーバのリクエスト URL は使わない           |
| `app/pages/rooms/[id]/index.vue` | WebSocket、`localStorage`、再接続は `onMounted` 以降                   | この部分は今もクライアントだけなので、そのまま使える                                 |
| `app/pages/rooms/[id]/left.vue`  | 表示名の読み込みは `onMounted`                                         | 変更は不要                                                                           |
| `app/pages/licenses.vue`         | API を呼ばない                                                         | 変更は不要                                                                           |
| `app/error.vue`                  | Nuxt のエラー画面                                                      | SPA でもクライアントのエラー表示として残る                                           |
| `app/composables/useSiteHead.ts` | `useHead` で title と meta を書く                                      | クライアント描画でも動く。最初の HTML にはページごとの値が入らない                   |
| `$fetch` の各呼び出し            | ブラウザから `/api/*` を呼ぶ                                           | パスが同じなら変更は不要                                                             |
| `nuxt.config.ts`                 | Nitro の preset、`worker/entry.ts` への差し替え、`_headers` の書き直し | 静的配信へ切り替えたあと外す                                                         |
| `vp run dev`                     | Nitro が `/api` を処理する                                             | 開発中は Hono へプロキシするか、ビルド後の Worker で確認する                         |

`useFetch` はトップのカードデータ更新日だけです。部屋の作成、検索、照合、画像、詳細は、すでにブラウザの `$fetch` です。

### SSG と SPA

推奨は SPA（`ssr: false`）です。

SSG（`nuxt generate`）は、ビルド時にルートごとの HTML を作ります。このアプリで事前に描けるのは、トップ、ライセンス、退室画面くらいです。`/rooms/:id` の ID は実行時に決まるので、全部は作れません。Nuxt の静的配信は、そのために `200.html` のフォールバックを使います。結局、部屋の画面はブラウザで描きます。

トップの更新日も、SSG ではビルド時点の D1 を読めません。生成時に API が無いので、HTML に確定した日付を埋め込めません。日付は今も画面を開いてから表示しています。

SPA なら、出力は `index.html` と JavaScript です。`/rooms/:id` の直開きは、静的アセットの `not_found_handling` を `single-page-application` にして `index.html` を返します。Cloudflare の SPA 向けドキュメントも、この設定です。workers-sdk の Nuxt 対応も、`ssr: false` なら静的ビルドを SPA として配信する、と書いています。

失うものは、最初の HTML に本文とカードデータ更新日が入らないことです。このサイトの主な操作は、部屋の URL を開いてからの同期です。部屋のページは `noindex` です。検索エンジン向けの本文より、同じ Worker で API と WebSocket を動かすことの方が先です。トップの説明文と OGP は、`nuxt.config.ts` の `app.head` に既にあるので、SPA の `index.html` にも入ります。

SSG を選ぶ場合でも、`server/` は置けません。部屋ルートのフォールバックと、クライアントでの API 呼び出しは SPA と同じだけ必要です。そのうえで、生成物とフォールバックの確認が増えます。

## 構成案の比較

### (A) 1 つの Worker で Hono と静的アセットを配信する

Worker の入口は Hono です。静的ファイルは assets として同じ Worker に載せ、必要なときだけ `ASSETS` から返します。`/api/*` と `/rooms/:id/ws` は Worker が先に処理します。`run_worker_first` をそのパスに限ると、画面の HTML と JavaScript はアセット側で返せます。

### (B) API の Worker と、画面用の Worker または Pages を分ける

API と Durable Object は一方、画面はもう一方です。ブラウザから見るとオリジンが分かれます。

| 観点           | (A) 1 Worker                                                                    | (B) 分割                                                                                                           |
| -------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| デプロイ       | 今と同じく `mtg-draft` を 1 回出す                                              | 2 つの成果物を出し、URL と設定を揃える                                                                             |
| 無料枠         | リクエストと Durable Object は今と同じ 1 Worker                                 | Worker が増える。画面から API を呼ぶ回数も、構成によっては増える                                                   |
| 同一オリジン   | 画面と `/api` と WebSocket が同じオリジン。今の Origin チェックがそのまま使える | オリジンが違う。`POST /api/*` の許可 Origin に画面の URL を足し、CORS も足す必要がある。WebSocket の接続先も変わる |
| プレビュー     | 今と同じく、ブランチごとに 1 つの Preview                                       | Preview が二つになり、画面の Preview からどの API Preview を呼ぶかを決める必要がある                               |
| Durable Object | クラスと `ROOMS` は API と同じ Worker に置ける                                  | クラスをどちらの Worker に置くかを先に決める                                                                       |

推奨は (A) です。今の Origin チェックは、`shared/site.ts` の `site.url`、localhost、`https://*.workers.dev` だけを通します。画面と API を分けると、この判定と CORS を同時に変えることになります。無料枠でも、デプロイとプレビューの対象は 1 つの方が少ないです。`DraftRoom` も、今と同じ Worker に置けます。

(B) は、画面だけを別の場所へ出す必要が出たときの案です。今回の移行では使いません。

## 現行サーバー構成の棚卸し

### HTTP の API

`server/` 配下の HTTP ルートは次の 7 本です。`server/routes/` はありません。WebSocket の受け口は `worker/entry.ts` です。

| パス                   | メソッド | 役割                                                                   | D1       | `DraftRoom`                                                  | 実装                                 |
| ---------------------- | -------- | ---------------------------------------------------------------------- | -------- | ------------------------------------------------------------ | ------------------------------------ |
| `/api/health`          | GET      | 疎通確認。`{ ok: true, service: site.name }` を返す                    | 使わない | 使わない                                                     | `server/api/health.get.ts`           |
| `/api/cards/meta`      | GET      | カードデータの更新日時と件数                                           | 読む     | 使わない                                                     | `server/api/cards/meta.get.ts`       |
| `/api/cards/search`    | GET      | 英語名と日本語名の部分一致。`q` と任意の `limit`                       | 読む     | 使わない                                                     | `server/api/cards/search.get.ts`     |
| `/api/cards/detail`    | POST     | `oracleIds` でカード詳細を読む。最大 80 件                             | 読む     | 使わない                                                     | `server/api/cards/detail.post.ts`    |
| `/api/cards/deck-list` | POST     | デッキリストの名前を照合する。重複を除いて最大 80 種類                 | 読む     | 使わない                                                     | `server/api/cards/deck-list.post.ts` |
| `/api/cards/pool-art`  | POST     | プール保存用に `oracle_id` から画像 URL を読む                         | 読む     | 使わない                                                     | `server/api/cards/pool-art.post.ts`  |
| `/api/rooms`           | POST     | ルームを作り、ホストの参加者として登録する。`{ roomId, token }` を返す | 使わない | `ROOMS` 経由で内部 `POST https://draft-room.internal/create` | `server/api/rooms/index.post.ts`     |

カード系の読み取りは、`server/utils/cards-db.ts` の `useCardDb` が `event.context.cloudflare.env.DB` を取ります。バインディングが無いときは 503、`database_unavailable` です。`card_meta` の `active_slot` が示す側の表だけを読みます。検索の SQL は `shared/card-query.ts`、詳細は `shared/card-detail-query.ts`、デッキリストは `shared/deck-list-query.ts`、プール画像は `shared/pool-art-query.ts` です。

`GET /api/cards/search` は、正規化後が 2 文字未満なら D1 を読まず `{ query, cards: [], reason: "too_short" }` を返します。`limit` の既定は 30、上限は 50 です。`card_count` が 0 のときは空の一覧です。

`POST /api/rooms` は、`participantId` が UUID か、表示名が 1〜40 文字かを見ます。ルーム ID は `crypto.randomUUID()` です。Durable Object へは `server/utils/rooms.ts` の `useRooms` が `env.ROOMS` を渡します。バインディングが無いときは 503、`rooms_unavailable` です。作成の失敗は 503、`room_create_failed` です。成功時の本文は `{ roomId, token }` で、トークンの形式は `shared/room-token.ts` の 64 桁の hex です。

存在しない `/api/*` と、メソッド違いは、いまは Nitro の 404 です。Hono へ移したあとも 404 にします。Hono の既定の 405 にはしません。

### WebSocket

ブラウザは `app/pages/rooms/[id]/index.vue` から `/rooms/:id/ws` へ繋ぎます。プロトコルは、ページが `https` なら `wss`、それ以外は `ws` です。このパスは `/api` の外なので、Origin チェックも回数制限も掛かりません。

本番と `wrangler dev` では、`worker/entry.ts` が Nitro より先に見ます。`Upgrade: websocket` で、パスが `/rooms/:id/ws`、ID が UUID のとき、`env.ROOMS` の `DraftRoom` へリクエストをそのまま渡します。ID が不正なら 400 で本文は `invalid room`、`ROOMS` が無ければ 503 で本文は `rooms_unavailable` です。どちらもプレーンテキストです。Upgrade 以外の `/rooms/:id/ws` は Nitro へ進みます。

`DraftRoom`（`worker/room-object.ts`）は Upgrade を受けると `WebSocketPair` を作り、`acceptWebSocket` で Hibernation 付きの接続にします。HTTP の `POST /create` だけが、作成用の内部呼び出しです。それ以外の HTTP は 404 です。

`vp run dev` は `worker/entry.ts` を使わず、Wrangler の `getPlatformProxy` も同じ Worker 内の Durable Object を動かしません。ルームの作成と WebSocket は、README にあるビルド後の `wrangler dev --persist-to "$PWD/.wrangler/state"` で確認します。`--remote` は付けません。

### 共通処理とセキュリティ

| 機構                     | 実装                                                | 適用範囲                                                                                                                                           |
| ------------------------ | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Origin と回数制限の入口  | `server/middleware/api-guard.ts`                    | Nitro の全リクエスト。パスが `/api` でも `/api/` で始まるときだけ判定する                                                                          |
| 判定の本体               | `shared/api-guard.ts`                               | パスの正規化、Origin、`Sec-Fetch-Site`、回数の枠、キー、ローカル判定                                                                               |
| Origin                   | `originDenial`                                      | `POST` かつ `/api` 配下だけ。`GET` は見ない。`/rooms/:id/ws` も見ない                                                                              |
| 許可する Origin          | `isAllowedApiOrigin`                                | `shared/site.ts` の `site.url`、`http://localhost` / `127.0.0.1` / `[::1]`（ポート不問）、`https://*.workers.dev`。`Origin` が無いリクエストは通す |
| cross-site               | `Sec-Fetch-Site: cross-site`                        | `POST /api/*` では 403、`forbidden_origin`                                                                                                         |
| 回数制限                 | `rateLimitRule` と middleware の `enforceRateLimit` | `/api` 配下の全メソッド。キーは `CF-Connecting-IP`。無いときは `unknown`                                                                           |
| 部屋作成の枠             | `ROOM_RATE_LIMIT`                                   | `POST /api/rooms` と `POST /api/rooms/` で始まるパス。60 秒あたり 4 回                                                                             |
| その他の `/api`          | `API_RATE_LIMIT`                                    | 60 秒あたり 240 回。デッキリストは 1 回を 4、プール画像は 1 回を 2 として数える                                                                    |
| バインディングが無いとき | `allowMissingRateLimit`                             | `localhost`、`127.0.0.1`、`[::1]` だけ通す。本番と `*.workers.dev` は 503、`rate_limit_unavailable`                                                |
| 上限超過                 | 同上                                                | 429、`rate_limited`                                                                                                                                |
| D1 が無い                | `useCardDb`                                         | 503、`database_unavailable`                                                                                                                        |
| `ROOMS` が無い（HTTP）   | `useRooms`                                          | 503、`rooms_unavailable`                                                                                                                           |
| セッショントークン       | `worker/room-session.ts` の `authenticateHello`     | HTTP の API では見ない。WebSocket の最初の `hello` で見る                                                                                          |

Origin が拒否されるときと回数が足りないときは、middleware が `createError` します。Nitro の本番エラーハンドラは、`statusCode` と `statusMessage` を JSON で返します。本文の形は `{ error: true, url, statusCode, statusMessage, message }` です。部屋作成の画面は `app/display/home-screen.ts` の `createErrorText` が、`$fetch` のエラーにある `statusMessage` を読みます。`invalid_name` だけ文言を分け、それ以外は「部屋を作れませんでした。」です。Hono へ移したあとも、同じステータスと `statusMessage` を返します。

セッショントークンは、部屋ごとの秘密です。作成時と、未参加の `hello` で発行し、本人の応答にだけ平文を返します。サーバが残すのは SHA-256 です。ブラウザは部屋ごとのトークンを `localStorage` に置きます。再接続の `hello` で参加者 ID とトークンを送り、ハッシュが一致したときだけ、そのソケットに参加者 ID を添付します。添付があるソケットは、本文の参加者 ID が添付と違うメッセージを拒否します。詳細は [draft-room.md](draft-room.md) の「実装で置いたこと」です。HTTP のカード API と `POST /api/rooms` は、このトークンを要求しません。

カード系のハンドラは、D1 の失敗を捕まえて 503 にします。入力が不正な POST は 400、`invalid_body` です。部屋作成の入力不正は 400 で、`invalid_participant` または `invalid_name` です。

`tests/api-guard.test.ts` は `shared/api-guard.ts` の判定と、`wrangler.jsonc` の回数制限が定数と一致することを見ています。middleware が実際のリクエストでその判定を呼ぶこと、ハンドラが D1 や `ROOMS` を読むことは、ユニットテストの対象になっていません。

### フロントエンドからの呼び出し

| 画面                                     | 呼び方      | パス                        | 型                                  |
| ---------------------------------------- | ----------- | --------------------------- | ----------------------------------- |
| トップ `app/pages/index.vue`             | `useFetch`  | `GET /api/cards/meta`       | `CardMetaResponse`                  |
| トップ                                   | `$fetch`    | `POST /api/rooms`           | `{ roomId: string; token: string }` |
| ドラフト `app/components/DraftBoard.vue` | `$fetch`    | `GET /api/cards/search?q=`  | `CardSearchResponse`                |
| ドラフト                                 | `$fetch`    | `POST /api/cards/detail`    | `CardDetailResponse`                |
| ドラフト                                 | `$fetch`    | `POST /api/cards/deck-list` | `DeckListLookupResponse`            |
| ドラフト                                 | `$fetch`    | `POST /api/cards/pool-art`  | `PoolArtResponse`                   |
| ルーム `app/pages/rooms/[id]/index.vue`  | `WebSocket` | `/rooms/:id/ws`             | `shared/draft-room.ts` のメッセージ |

検索は入力を 300ms 待ってから送り、前のリクエストは `AbortController` で止めます。プール画像は `DECK_LIST_MAX_LOOKUP`（80）件ずつ送ります。

## cf へ移す手順

Hono への切り替えと、`cf` への切り替えは分けます。`server/` が残っている間は、`cf migrate` が Nuxt の自動設定で止まります。先に Worker を Hono と静的アセットの構成にし、`server/` を消してから `cf` へ移します。途中も、本番の Worker 名、D1、`DraftRoom` は維持します。

### Nuxt の版

`cf` の Nuxt 自動設定は 4.7.0 以上を要求します。4.6.4 のままでは、workers-sdk の説明どおり、開発時の解決と `.output/public` の扱いで失敗します。Hono の Worker を出す前に、Nuxt を 4.7 以上へ上げます。上げた直後は、まだ Nitro の `cloudflare_module` で本番を動かしてよいです。Nuxt 4.7 でも、`nitro.preset` を明示している今の構成は Wrangler 向けのまま使えます。`cf` 用の `server.builder: "vite"` は、`server/` を消したあとに入れます。

Nuxt 4.7 は Vue `^3.5.46` を要求し、DevTools を本体から外します。更新のプルリクエストでは、その差分も見ます。

### Worker の入口

切り替え後の入口は Hono です。`worker/entry.ts` が Nitro を import している今の形は廃止します。新しい入口は、次の順で処理します。

1. `/rooms/:id/ws` の Upgrade を、今と同じ条件で `DraftRoom` へ渡す。
2. `/api` と `/api/` で始まるパスを Hono へ渡す。
3. それ以外は静的アセットへ渡す。部屋の画面の直開きは SPA のフォールバックに任せる。

`DraftRoom` は入口から export します。Upgrade の `Request` は作り直さず、Durable Object の `fetch` の戻りをそのまま返します。

### wrangler.jsonc

今のルートの `wrangler.jsonc` には `main` と `assets` がありません。Nitro が `.output/server/wrangler.json` に書くからです。Hono へ切り替えたあとは、ルートの設定に Worker の入口と静的ファイルの場所を書きます。`preview` と `deploy` が `.output/server/wrangler.json` を渡している今の手順も、そのときに変えます。

残すもの、変えるものは次のとおりです。

| 項目                                 | 扱い                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------- |
| Worker 名 `mtg-draft`                | 変えない                                                                      |
| D1 `DB` と `database_id`             | 変えない。プレビューも今と同じ ID を読む。検索は `SELECT` だけ                |
| `ratelimits`                         | 名前、`namespace_id`、回数、期間を変えない。プレビュー用の同じ値も残す        |
| Durable Object `ROOMS` / `DraftRoom` | 変えない。クラスの migration タグは今 `v1`                                    |
| `previews`                           | Wrangler の間は今の書き方を残す。プレビューは本番のバインディングを継承しない |
| `compatibility_date`                 | `2026-11-08` のまま始められる。上げる場合は別の変更にする                     |
| `main` と `assets`                   | Hono 切り替え後にルートへ書く                                                 |

`cf migrate` は、この Wrangler 設定を読んで `cloudflare.config.ts` を書きます。公式手順では、元の Wrangler ファイルは書き換えません。`cf` は `cloudflare.config.ts` だけを読みます。Wrangler のコマンドが不要になるまで、Wrangler ファイルは残します。

`cf migrate` が変換する項目は、[Wrangler to cf reference](https://developers.cloudflare.com/cf/wrangler/reference/) にあります。D1 は `bindings.d1()`、assets の `notFoundHandling` などは `worker.assets`、`previews` は `ctx.isPreview` の分岐です。`previews` は手で見直す required 項目です。

Durable Object は、binding ごとに見直しが必要です。`migrations` は変換されません。`worker.exports` に、今生きているクラスを `exports.durableObject({ storage: "sqlite" })` で書きます。`DraftRoom` は `new_sqlite_classes` で作っているので、storage は `sqlite` です。過去の rename や delete は書き写しません。

プレビューの Durable Object について、公式は次のように書いています。`env` の名前付き binding は、デプロイ済み Worker の名前空間を指します。プレビューごとに名前空間を分けるなら、`worker.exports` にクラスを書き、`ctx.exports` から呼びます。今のコードは `env.ROOMS` を読んでいます。`cf` へ移すときに `env.ROOMS` を残すか、`ctx.exports` に替えるかは、プレビューの卓を本番と分けるかどうかに関わります。今の Wrangler プレビューは、`previews.durable_objects.bindings` で `ROOMS` を宣言しています。`cf` へ移したあと、プレビューの卓が本番と分かれるかは、そのときの設定で確認します。ここは未確認のまま切り替えません。

`ratelimits` は、参照表に載っていません。`cloudflare.config.ts` には `bindings.rateLimit()` があり、`namespace` と `simple.limit` / `simple.period` を取ります。`cf migrate` が `wrangler.jsonc` の `ratelimits` を自動で写すかは、公式の対応表からは確認できませんでした。dry-run の結果を見て、写っていなければ手で足します。回数と `namespace_id` は今の `51001` と `51002` のままにします。

D1 の `migrations_dir` は `cloudflare.config.ts` に移りません。適用は `cf d1 migrations apply` です。公式手順では、`--local` を付けない限りリモートへ適用します。このリポジトリの作業では、リモート適用も `--remote` も行いません。ローカル確認は `--local` を付けます。

### Workers Builds

Workers Builds の設定は、リポジトリの Wrangler ファイルにも `cloudflare.config.ts` にもありません。ダッシュボードの Build 設定が正です。公式ドキュメントでは、ビルドコマンド、デプロイコマンド、プレビューコマンドを分けます。プレビューコマンドの例として `npx cf previews deploy` が載っています。`cf` 1.0 以上が必要です。

今のリポジトリの `deploy` は `nuxt build` のあと `wrangler deploy --config .output/server/wrangler.json` です。Workers Builds が今どのコマンドを保存しているかは、この計画ではダッシュボードを見ていないので未確認です。

`cf` へ移したあとの目安は次のとおりです。実際の文字列は、Builds の設定画面で合わせてから変えます。

| 項目       | 移行後の目安                                                                  |
| ---------- | ----------------------------------------------------------------------------- |
| ビルド     | 依存のインストールのあと、必要な生成があればそれを行い、`cf build` を実行する |
| デプロイ   | `cf deploy`。すでにビルド済みなら `cf deploy --prebuilt`                      |
| プレビュー | `cf previews deploy`                                                          |

`cf build` と `cf deploy` は `package.json` の `build` スクリプトを呼びません。Nuxt の静的ビルドを先に走らせる必要があるなら、Builds のビルドコマンドでその手順を先に実行します。`cf` が Nuxt を検出したとき、どのビルドコマンドを自分で呼ぶかは、公式のプロジェクト説明では「フレームワーク自身のコマンド」とだけあり、Nuxt について `nuxt build` か `nuxt generate` かは未確認です。

GitHub Actions の `.github/workflows/ci.yml` は、今も `vp check`、`vp lint`、`vp test`、`vp run build-storybook` だけです。デプロイはしません。`cf` へ移したあとも、このチェックは残します。

## 段階的な移行ステップ

各段階は小さなプルリクエストにします。本番のパスと応答は変えません。問題があれば、その段階の差分を戻します。ある段階の本番デプロイが終わるまで、次の切り替えはしません。

### 1. Nuxt を 4.7 以上へ上げる

何を変えるか: `nuxt` と、それに合わせて必要な Vue を上げます。`server/`、Nitro の preset、`worker/entry.ts` は残します。

どう検証するか: `vp check`、`vp test`、`vp run build`、`vp run build-storybook`。`vp run dev` でトップとカード検索。ビルド後の `wrangler dev` で部屋の作成と WebSocket。

戻しやすさ: 版を戻せば、この段階の前に戻ります。

### 2. 画面のサーバ依存を外す

何を変えるか: トップの `useFetch` を、ブラウザから呼ぶ取得に替えます。部屋画面の共有 URL は、サーバのリクエスト URL に頼らない形にします。この段階では SSR のままでも、静的配信の前でも構いません。API のパスは変えません。

どう検証するか: トップにカードデータ更新日が出ること、取得失敗の表示が出ること、部屋の共有 URL が今と同じ origin とパスになること。

戻しやすさ: 画面の呼び出しを戻せば足ります。

### 3. Hono の Worker を、本番の入口とは別に用意する

何を変えるか: `hono` を足し、API 7 本、Origin と回数制限、WebSocket の転送、`DraftRoom` の export を Hono 側に実装します。判定は `shared/api-guard.ts` を呼びます。この段階の本番入口は、まだ今の Nitro のままです。Hono はテストと、必要なら別のローカル起動で確認します。

どう検証するか: Hono のテストで、7 本の応答、404、403、429、503、`statusMessage` を見る。偽の `env` で `DB` と `ROOMS` と回数制限を渡す。WebSocket の転送条件は、今の `worker/entry.ts` と同じ入力で同じステータスになること。

戻しやすさ: 本番の入口を変えていないので、Hono のファイルを消せば戻ります。

### 4. Nuxt を SPA にし、Worker の入口を Hono へ切り替える

何を変えるか: `ssr: false` にします。Nuxt の静的成果物を assets にし、Worker の入口を Hono にします。`server/` を消します。Nitro の `cloudflare_module`、`nitro:config` での入口差し替え、`.output/server/wrangler.json` を渡す preview / deploy をやめます。ルートの `wrangler.jsonc` に `main` と `assets` を書きます。`run_worker_first` は `/api/*` と `/rooms/*/ws` にします。`not_found_handling` は `single-page-application` にします。

この切り替えは、プレビューで確認してから本番へ出します。切り替えた直後も、Worker 名、D1、`DraftRoom`、回数制限は同じです。

どう検証するか:

- `/api/health` が今と同じ JSON を返す。
- ローカル D1 で検索、詳細、デッキリスト、プール画像が今と同じ結果になる。
- 許可しない Origin の POST が 403、部屋作成の連打が 429 になる。
- 部屋を作り、二つのブラウザで参加し、再接続できる。
- `/rooms/:id` を直接開いても画面が出る。
- 存在しない `/api` と、メソッド違いが 404 のまま。
- 進行中の部屋がある状態で切り替えても、同じ ID で戻れる。

戻しやすさ: 直前の Worker の版へ戻せます。`DraftRoom` の SQLite は、この切り替えでは書き換えません。戻したあとも、保持期限内の部屋は残っている必要があります。

### 5. cf へ移す

何を変えるか: `server/` が無いこと、Nuxt が 4.7 以上であること、ルートの Wrangler 設定に入口があることを確認してから、`cf migrate --dry-run` を実行します。required 項目を解消し、`cloudflare.config.ts` を置きます。`cf deploy --dry-run` で、アップロードせずに binding を確認します。Workers Builds のコマンドを `cf` 向けに変えるのは、そのあとです。

`cf migrate` の本番実行、`cf deploy`、リモートの D1 操作は、この計画の確認作業には含めません。実装の段階で、手順として実行するかどうかは、そのときの判断です。

どう検証するか: dry-run が、Nuxt 4.7 未満や `server/` のエラーで止まらないこと。`DraftRoom` の exports、D1、回数制限、プレビューの分岐が、意図した内容であること。`cf deploy --dry-run` が binding を列挙すること。

戻しやすさ: `cloudflare.config.ts` を消すか使わなければ、Wrangler の設定が残っている間は Wrangler でデプロイできます。Builds のコマンドを先に変えないことが、戻しやすさの条件です。

### 6. 必要なら Hono RPC（`hc`）を検討する

すべての `/api` が Hono に載ったあと、画面の呼び出しを `hc` に替えるかを決めます。替える場合も、URL と JSON は変えません。この段階は任意です。

## リスクと検証

### Durable Object の互換

`DraftRoom` の SQLite は、各オブジェクトの `meta.schema_version` で版を見ます。今の版は 2 です。足りない列は足すだけです。Wrangler のクラス migration は `v1` のままです。Hono へ入口を替えても、クラス名 `DraftRoom` と storage の `sqlite` は変えません。変えると、既存の名前空間と対応しなくなります。

`cf` へ移すときは、`migrations` の履歴を `worker.exports` に置き換えます。最初の切り替えでは、今生きている `DraftRoom` だけを宣言します。進行中の部屋の行と `draft_state` は書き換えません。

保持期限は、最後に状態が変わってから 24 時間です。切り替えの前後で、期限内の部屋へ同じ ID で戻れることを確認します。

### セッショントークン

サーバが保存するのは SHA-256 だけです。平文は本人のブラウザだけが持ちます。移行で、ハッシュの作り方、比較、`hello` の手順を変えません。変えると、開いている部屋の再接続が失敗します。HTTP の API は、今もこのトークンを見ません。その分担も変えません。

### 静的配信とルーティング

`/api/*` をアセットより先に Worker へ渡さないと、API が `index.html` になります。`/rooms/:id/ws` も同じです。逆に、画面のパスまで Worker が先に受ける必要はありません。SPA のフォールバックが `index.html` を返します。

`vp run dev` の開発サーバは、切り替え後も Hono の Worker そのものではありません。API を開発サーバから呼ぶなら、プロキシか、ビルド後の Worker で確認します。部屋と WebSocket の確認は、今と同じくビルド後です。

### Origin と回数制限

実施点は、切り替え前は Nitro の middleware、切り替え後は Hono の middleware です。両方を本番で同時に動かしません。Hono の middleware は `/api` 全体に掛け、ルートごとに手で呼びません。`POST /api/rooms` が 4 回の枠のままか、デッキリストが `delta` 4 のままかを見ます。

### エラーの形

部屋作成の画面は `$fetch` の `statusMessage` を読みます。Hono の既定の 404 本文だけにすると、`invalid_name` の文言が変わります。移行後も、今と同じステータスと `statusMessage` を返します。

### 各段階のチェック

| 段階 | 確認                                                                                |
| ---- | ----------------------------------------------------------------------------------- |
| 1    | `vp check`、`vp test`、`vp run build`、`vp run build-storybook`。既存の部屋操作     |
| 2    | トップの更新日、共有 URL                                                            |
| 3    | Hono のテスト。本番の入口はまだ Nitro                                               |
| 4    | プレビューで API、Origin、回数制限、部屋、直開き。切り戻し手順                      |
| 5    | `cf migrate --dry-run` と `cf deploy --dry-run`。Builds のコマンドは dry-run のあと |

どの段階でも、この計画の確認ではデプロイと `--remote` を使いません。リモートの D1 と本番の Durable Object には繋ぎません。

## Nuxt 5 と Nitro v3 の `server.ts`

Nuxt 4.7 では、依存に `nitro` を足すと Nitro v3 でビルドできます。Nuxt 5 は Nitro v3 の上に載ります。Nitro の `server.ts` に Hono を置くと、Nitro のサーバエントリとして API を受けられます。

この案は今回採用しません。`cf` の Nuxt 自動設定は Vite サーバービルダーを使い、`server/` があると止まります。Nitro v3 の `server.ts` を残す構成は、その自動設定の前提と合いません。Nitro v3 自体も、Nuxt 4.7 の案内では実験的です。Hono は Nuxt の外の Worker 入口に置き、Nuxt は静的アセットだけを作ります。
