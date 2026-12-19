# Hono への段階移行

この文書は、現行のサーバ実装を読んだうえでの移行計画です。ルームとドラフトの規則は [draft-room.md](draft-room.md)、カード検索は [card-search.md](card-search.md) です。実装、設定、依存パッケージの変更は、後続の段階で行います。

## 目的

`/api/*` の処理と、必要になった時点の WebSocket 転送を、Hono のルートとミドルウェアへ移します。パス、メソッド、応答の JSON、エラーの `statusMessage`、Origin と回数制限は、画面と README が今使っている形のままにします。

画面は `$fetch` と `useFetch` でパスを直接呼び、応答の型は `shared/` から読んでいます。Hono の RPC クライアント（`hc`）は、ルートが揃ってから検討します。

## 前提

現行の実行環境は次のとおりです。移行後も同じ組み合わせを維持します。

| 項目         | 現行                                                                                                                  |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| アプリ       | Nuxt 4.6.4、Vue 3                                                                                                     |
| サーバ       | Nitro 2.13.6（nitropack）、preset `cloudflare_module`                                                                 |
| 実行         | Cloudflare Workers。Worker 名は `mtg-draft`                                                                           |
| カードデータ | D1 バインディング `DB`。検索系は `SELECT` だけ                                                                        |
| 卓の状態     | SQLite の Durable Object `DraftRoom`。バインディング `ROOMS`                                                          |
| 回数制限     | Workers の Rate Limiting。`API_RATE_LIMIT` と `ROOM_RATE_LIMIT`                                                       |
| 本番の入口   | `nuxt build` のときだけ `worker/entry.ts`。`DraftRoom` を export し、ルームの WebSocket を先に転送する                |
| 開発         | `vp run dev` は Worker 入口を使わない。カード検索はここでも動く。ルームの作成と WebSocket はビルド後の `wrangler dev` |

Cloudflare の無料枠を維持します。Worker は今の 1 つのままにし、D1 と Durable Object と回数制限のバインディングも今の名前のまま使います。検索のたびに D1 へ書かないこと、待っている卓を Hibernation に入れること、卓の状態を D1 に置かないことは、[draft-room.md](draft-room.md) の「実装の予定」と同じ制約です。有料プラン向けの機能、別 Worker、追加のデータベースは、この計画では足しません。

バインディングの読み方は、いまの Nitro 2.13 に合わせます。本番は `_module-handler` が `env` と `ExecutionContext` を載せ、開発は `plugin.dev` が `event.context.cloudflare` に載せます。アプリのコードは `event.context.cloudflare.env` を読んでいます。`event.context.cloudflare.context` が `waitUntil` を持つ `ExecutionContext` です。Nitro 3 の `event.req.runtime.cloudflare` は、このリポジトリでは使っていません。

`@cloudflare/workers-types` の巨大なグローバル型は、Nuxt のサーバ設定へ混ぜると DOM の型と衝突します。`worker/entry.ts` はそのため型検査を外しています。Hono 側でも、ハンドラが必要とする最小の形だけを受け取ります。いまの `server/utils/cards-db.ts` と `server/utils/rooms.ts` が、そのやり方です。

## アーキテクチャ方針

推奨は、Nuxt の Nitro の中に Hono を置き、`/api` のキャッチオールから段階的に移すことです。Worker の入口、静的アセット、ページの描画、`DraftRoom` の export は、移行の途中も今のまま残します。

置き場所の案は次のとおりです。実装時に名前は変えて構いませんが、役割は分けます。

| 役割               | 置き場所の案                                                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Hono アプリ本体    | `server/hono/app.ts`。ルートとミドルウェアをここに集める                                                                      |
| Nitro からの受け口 | `server/api/[...].ts`。`/api` と `/api/**` のうち、より具体的な Nitro のファイルが無いリクエストを受ける                      |
| バインディング     | 受け口が `event.context.cloudflare.env` と `.context` を取り、`app.fetch(request, env, executionCtx)` の第 2、第 3 引数へ渡す |
| 共有の判定         | `shared/api-guard.ts` はそのまま使う。Hono からも同じ関数を呼ぶ                                                               |

受け口では、h3 の `toWebRequest(event)` で `Request` を作り、Hono の `Response` をそのまま返します。`app.fetch` へ `env` を渡すと、Hono の `c.env` からバインディングを読めます。

Nitro のファイルベースのルートは、キャッチオールより具体的なパスが勝ちます。`server/api/health.get.ts` が残っている間、`GET /api/health` は今のハンドラが処理します。移したルートは、Hono に実装を足した同じ変更で、対応する `server/api/**` のファイルを消します。ファイルを残したまま Hono にも書くと、Nitro 側だけが動き、移行したつもりでも古い処理が残ります。

ルートの `server.ts` に Hono を置く方法は取りません。Nitro のサーバエントリは、どのルートにも当たらなかったリクエストの受け皿で、ページの描画の手前まで広がります。このリポジトリの本番入口はすでに `worker/entry.ts` で、`nuxt.config.ts` が `nitroConfig.entry` を差し替えています。サーバエントリを足すと、その差し替えと役割が重なります。

### 別 Worker に分ける案

API だけを別の Worker に出し、Hono をその入口にする案もあります。比較は次のとおりです。

| 観点           | Nuxt 内の Hono                                            | 別 Worker                                                                                         |
| -------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| デプロイ       | 今の `mtg-draft` 1 つ                                     | Worker が 2 つ。プレビューも二重                                                                  |
| バインディング | `DB`、`ROOMS`、回数制限を今の `wrangler.jsonc` のまま読む | 同じバインディングを別設定へ書き直す。プレビューは本番を継承しないので、`previews` も二重         |
| 画面との呼び方 | 同じオリジンの `/api/*` のまま                            | ルートを分けるか、サービスバインディングで中継する。`$fetch` のパスも変わる                       |
| Durable Object | `DraftRoom` のクラスと `ROOMS` は今の Worker にある       | クラスをどちらに置くか、もう一方からどう呼ぶかを先に決める必要がある                              |
| 無料枠         | リクエストは今と同じ 1 Worker                             | 中継するとリクエストが増える。Worker を増やすこと自体は無料枠の範囲でも、運用と設定の対象が増える |
| 段階移行       | Nitro のファイルを 1 本ずつ消せる                         | 切り替えの単位が Worker になり、途中の共存が難しい                                                |

現時点で別 Worker にしない理由は、API の本数が少なく、画面と同じ Worker で足りていることです。カード検索は D1 の読み取り、ルーム作成は同じ Worker の `ROOMS` への内部 `fetch`、同期は `worker/entry.ts` から `DraftRoom` への転送です。ここを分けると、無料枠の範囲でもバインディング、プレビュー、オリジン、WebSocket の転送先を同時に動かすことになります。Hono へ移す目的は、ルートとミドルウェアを一箇所に集めることです。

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

存在しない `/api/*` は、いまは Nitro の 404 です。キャッチオールを置いたあとは、Hono が同じステータスを返す必要があります。メソッド違いは、ファイルがあるパスでは今も 404 です。たとえば `POST /api/health` に GET 用のファイルしか無いとき、Nitro はそのメソッドのハンドラを探し、無ければ 404 にします。キャッチオールへ落ちて Hono が 405 を返すと、今と違います。移行中は、残している Nitro のファイルがメソッド違いも受け、Hono 側は未移行のパスを処理しない、という分担を崩しません。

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

Origin が拒否されるときと回数が足りないときは、middleware が `createError` します。Nitro の本番エラーハンドラは、`statusCode` と `statusMessage` を JSON で返します。本文の形は `{ error: true, url, statusCode, statusMessage, message }` です。部屋作成の画面は `app/display/home-screen.ts` の `createErrorText` が、`$fetch` のエラーにある `statusMessage` を読みます。`invalid_name` だけ文言を分け、それ以外は「部屋を作れませんでした。」です。

セッショントークンは、部屋ごとの秘密です。作成時と、未参加の `hello` で発行し、本人の応答にだけ平文を返します。サーバが残すのは SHA-256 です。ブラウザは部屋ごとのトークンを `localStorage` に置きます。再接続の `hello` で参加者 ID とトークンを送り、ハッシュが一致したときだけ、そのソケットに参加者 ID を添付します。添付があるソケットは、本文の参加者 ID が添付と違うメッセージを拒否します。詳細は [draft-room.md](draft-room.md) の「実装で置いたこと」です。HTTP のカード API と `POST /api/rooms` は、このトークンを要求しません。

カード系のハンドラは、D1 の失敗を捕まえて 503 にします。`createError` で投げた HTTP エラーは、そのまま投げ直します。入力が不正な POST は 400、`invalid_body` です。部屋作成の入力不正は 400 で、`invalid_participant` または `invalid_name` です。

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

型は `#shared/cards` などから読み、サーバのハンドラも同じ型を返します。生成された API クライアントはありません。検索は入力を 300ms 待ってから送り、前のリクエストは `AbortController` で止めます。プール画像は `DECK_LIST_MAX_LOOKUP`（80）件ずつ送ります。

開発中の疎通は README の `curl -s http://localhost:3000/api/health` です。デッキリストとプール画像の `curl` 例は、ビルド後の `http://localhost:8787` 向けです。どちらも `Origin` を付けないので、Origin チェックは通ります。

## 段階的な移行ステップ

各段階は小さなプルリクエストにします。画面のパスと応答は変えません。問題があれば、その段階の差分を戻します。依存の追加が必要な段階だけ `vp add` で `hono` を足します。この計画のプルリクエストでは足しません。

移行の途中で、Origin と回数制限の実施点は常に 1 つにします。Nitro の middleware と Hono の middleware が同じリクエストで両方 `limit` を呼ぶと、回数が二重に減ります。

### 1. Hono の受け口と、読み取り 1 本の試験移行

何を変えるか:

- `hono` を依存に足す。
- `server/hono/app.ts` に Hono アプリを置く。最初のルートは `GET /api/health` だけにする。このルートは D1 も `ROOMS` も使わない。
- `server/api/[...].ts` を置き、`toWebRequest` と `app.fetch` で Hono へ渡す。`env` と `ExecutionContext` も渡す。
- `server/api/health.get.ts` を消す。残すとキャッチオールは呼ばれない。
- `server/middleware/api-guard.ts` は残す。試験中の `/api/health` にも、今と同じ Origin と回数制限が掛かる。

どう検証するか:

- `vp check`、`vp test`、`vp run build`。
- `vp run dev` で `GET /api/health` が `{"ok":true,"service":"Passring"}` を返す。
- `GET /api/cards/meta` と `GET /api/cards/search` は、まだ Nitro のファイルが処理する。トップの `useFetch` が今までどおり動く。
- `POST /api/health` が 404 のままであること。
- ビルド後の `.output` にキャッチオールが入り、`wrangler dev` でも同じ応答になること。
- 受け口のテストで、偽の `env` と `ExecutionContext` が `app.fetch` の引数に渡ること。

戻しやすさ: `health.get.ts` を戻し、キャッチオールと Hono のファイルと依存を消せば、この段階の前に戻ります。ほかの API ファイルは触りません。

### 2. Origin と回数制限を Hono へ移し、テストを足す

何を変えるか:

- 判定は `shared/api-guard.ts` のまま、Hono の middleware から同じ関数を呼ぶ実装を足す。
- この段階では、実施点をまだ切り替えない。Nitro の API ファイルが残っている間、`server/middleware/api-guard.ts` が唯一の実施点である。Hono 側の middleware は、単体テストで先に固定する。
- ハンドラのテストを足す。少なくとも、許可しない Origin の `POST` が 403 になること、`GET` は Origin を見ないこと、部屋作成が `ROOM_RATE_LIMIT` を使うこと、デッキリストとプール画像の `delta` が今と同じこと。

実施点を Hono へ切り替えるのは、段階 3 ですべての `/api` が Hono になったあとです。切り替える変更では、Hono の middleware を有効にし、`server/middleware/api-guard.ts` を外します。両方を有効にしたままにしません。

どう検証するか:

- 既存の `tests/api-guard.test.ts` が通る。
- Hono の middleware 単体で、403、429、503 の `statusMessage` が今と同じ。
- 切り替え前のローカル確認で、`POST /api/cards/deck-list` に許可しない `Origin` を付けると 403 になる。実施点が Nitro のままなので、Hono へ移した `/api/health` にも掛かる。
- 切り替え後は、同じ 403 と、ローカル以外で回数制限のバインディングが無いときの 503 を、Hono 経由のパスで確認する。

戻しやすさ: 切り替え前なら、Hono 側の middleware とテストを消しても、Nitro の middleware が守り続けます。切り替え後に問題が出たら、middleware のファイルを戻し、Hono 側の middleware を外します。

### 3. 残りの API を順に移す

何を変えるか。1 本ずつ、Hono に実装を足し、対応する Nitro のファイルを消します。順番の目安は次のとおりです。

1. `GET /api/cards/meta`。D1 を読む最初のルート。`useCardDb` 相当が `c.env.DB` を読めることを、ここで確かめる。
2. `GET /api/cards/search`。クエリの `q` と `limit`、2 文字未満の `too_short`。
3. `POST /api/cards/detail`。本文の検証と 400。
4. `POST /api/cards/deck-list`。名前の正規化、80 種類の上限、回数の `delta` 4。
5. `POST /api/cards/pool-art`。`oracle_id` の検証、回数の `delta` 2。
6. `POST /api/rooms`。`c.env.ROOMS` と、Durable Object への内部 `fetch`。

各ルートで、`shared/` の SQL と検証はそのまま呼びます。D1 が無いとき、`ROOMS` が無いとき、入力が不正なときのステータスと `statusMessage` は変えません。すべて移し終えたら、段階 2 の切り替えを行い、Nitro の middleware を外します。`server/api/[...].ts` と Hono アプリは残します。

どう検証するか:

- 移したルートごとに `vp check`、`vp test`、`vp run build`。
- カード系は、フィクスチャを入れたローカル D1 で、README の検索と照合と同じ結果になること。
- トップの `useFetch("/api/cards/meta")` と、ドラフト画面の `$fetch` が同じ型の JSON を受け取ること。
- `POST /api/rooms` は `wrangler dev` で行い、`roomId` と `token` が返ること。`vp run dev` では Durable Object が動かない。
- 許可しない Origin の POST が 403、部屋作成の連打が 429 になること。
- エラー時に `$fetch` が `statusMessage` を読めること。部屋作成の `invalid_name` が今の文言になること。

戻しやすさ: 1 本ごとに、消した Nitro のファイルを戻し、Hono のルートを外せば、そのルートだけ元に戻ります。まだ移していないルートは、Nitro のファイルが処理します。

### 4. WebSocket と `DraftRoom` への転送

何を変えるか:

- `/api` の移行が終わってから行う。
- `worker/entry.ts` が先に見ている Upgrade の転送を、Hono から呼べる関数にまとめる。パス、UUID の検査、`env.ROOMS`、ステータスと本文は今と同じにする。
- 転送そのものは Worker の `fetch` に残す。Nitro のキャッチオールは `/api` だけを受け、`/rooms/:id/ws` は受けない。開発サーバは今も Worker 入口を使わないので、WebSocket の確認はビルド後のままにする。
- `DraftRoom` の `acceptWebSocket`、Hibernation、`hello` のトークン検証、アラームは変えない。

Hono を Worker の入口そのものにするのは、この段階では必須にしません。入口を差し替えると、Nitro のページと静的アセット、`DraftRoom` の export、`nuxt.config.ts` の entry 差し替えを一度に触ります。転送の条件を関数に切り出し、入口は今の `if (proxied) return proxied` のままにする方が、戻しやすいです。

どう検証するか:

- `vp run build` のあと、README の手順で `wrangler dev` を起動する。`--remote` は付けない。
- ルームを作り、二つのブラウザで参加し、ピックと再接続ができる。
- 不正なルーム ID の Upgrade が 400、`ROOMS` が無い状態を模したときは 503。
- Upgrade ヘッダの無い `GET /rooms/:id/ws` が、今と同じく Nitro 側へ進む。
- `hello` のトークンが違うとき、今と同じく参加者として扱われない。

戻しやすさ: `worker/entry.ts` の転送を元の関数に戻せば足ります。`DraftRoom` と画面の WebSocket はそのままです。

### 5. 必要なら Hono RPC（`hc`）を検討する

何を変えるか: すべての `/api` が Hono に載ったあと、画面の `$fetch` と `useFetch` を `hc` に替えるかを決めます。替える場合も、URL と JSON は変えません。型の正は、当面 `shared/` の応答型のままにします。

どう検証するか: トップとドラフトの呼び出しを、今のテストと画面操作で同じ結果にします。`useFetch` のサーバ側の取得が、`hc` でも同じメタデータを返すこと。

戻しやすさ: 呼び出し側だけを `$fetch` に戻せます。サーバのルートは変えません。

この段階は任意です。パスを直接呼ぶ今の形で、型の共有はすでにできています。

## リスク、注意点、検証方針

### `env` と `ExecutionContext` の受け渡し

受け口は、開発と本番の両方で `event.context.cloudflare` を読みます。本番の `_module-handler` は `cloudflare: { request, env, context, url }` を載せ、開発の `plugin.dev` は `cloudflare: { request, env, context }` を載せます。`env` が `DB`、`ROOMS`、`API_RATE_LIMIT`、`ROOM_RATE_LIMIT` を持ち、`context` が `waitUntil` を持つことを、受け口のテストで固定します。

`app.fetch(request)` だけを呼ぶと、ハンドラの `c.env` は空です。カード API は 503 になり、部屋作成も 503 になります。第 2 引数に `env`、第 3 引数に `ExecutionContext` を渡します。いまのハンドラは `waitUntil` を使っていませんが、渡しておかないと、あとから非同期の後処理を足したときに切れます。

`toWebRequest` は、本文のあるメソッドでストリームを渡します。POST の JSON を Nitro 側で一度 `readBody` してから Hono へ渡すと、本文が空になります。受け口では本文を読まず、`Request` のまま渡します。

型は `Cloudflare.Env` を Nuxt のサーバへ広げず、ハンドラが使うバインディングだけの型にします。`worker/tsconfig.json` は Durable Object 用で、`@cloudflare/workers-types` を読んでいます。Hono のコードをその設定へ混ぜません。

### ルーティングの優先順位

Nitro は、具体的なファイルルートをキャッチオールより先に使います。共存の規則は次のとおりです。

- 未移行のパスは、今の `server/api/**` のファイルを残す。
- 移行したパスは、同じ変更でそのファイルを消す。
- キャッチオールは `/api` 配下だけに置く。`/rooms/:id/ws` とページは対象にしない。
- Hono に無い `/api` のパスは 404 にする。Nitro のファイルが残っているパスは、キャッチオールまで来ない。
- メソッド違いのステータスが今と変わっていないかを、移行したパスごとに見る。

`server/middleware/api-guard.ts` はルートより先に走ります。キャッチオールへ進むリクエストにも掛かります。段階 1 と、段階 3 の途中は、この middleware を外しません。

### Origin と回数制限の掛け漏れ

漏れを防ぐ単位は `/api` 全体です。`shared/api-guard.ts` の `originDenial` と `rateLimitRule` は、すでに `/api` と `/api/` で始まるパスを対象にしています。新しいパスを足しても、この関数を通る限り判定は掛かります。移行で先に見るのは、実施点が一つも無い状態と、Nitro と Hono の両方で実施している状態です。

- 実施点は、Nitro の middleware か Hono の middleware のどちらか一方。
- 切り替えの変更では、両方を有効にした状態を残さない。
- Hono の middleware は、`/api` 用のアプリ全体に掛ける。ルートごとに手で呼ばない。
- テストは、判定関数の単体に加えて、実際の受け口を通した 403 と 429 を見る。
- `POST /api/rooms` が検索と同じ 240 回の枠に入っていないこと、デッキリストが `delta` 4 のままであることを見る。

`/rooms/:id/ws` は今も Origin と回数制限の対象外です。移行で対象を広げるかどうかは、この計画では決めません。広げる場合は、Upgrade の前に判定を足し、今の接続手順が壊れないことを先に確認します。

### WebSocket のアップグレード

Upgrade は、ステータス 101 と `webSocket` を持つ応答です。途中で本文を読んだり、ヘッダを組み直したりすると、接続が成立しません。`worker/entry.ts` は、条件が合えば `DraftRoom` の `fetch` の戻りをそのまま返しています。Hono へ寄せる場合も、同じ `Request` を渡し、同じ `Response` を返します。

`toWebRequest` で作り直した `Request` は、Upgrade の転送には使いません。ルームのパスは Nitro のキャッチオールに入れません。

`vp run dev` では、今も WebSocket は確認できません。移行後の確認も、ビルド後の `wrangler dev` です。トークンの検証は Durable Object の中にあり、転送を移しても `hello` の手順は変えません。

### エラーの形

画面と `curl` は、ステータスと `statusMessage` を前提にしています。Hono の既定の 404 や、独自の `{ error: "..." }` だけを返すと、部屋作成の `createErrorText` が `invalid_name` を読めません。移行したルートは、今と同じステータスと `statusMessage` を返します。可能なら、Nitro の JSON にある `statusCode` と `statusMessage` も揃えます。

### 各段階のチェック

| 段階 | ユニットテスト                                                        | 結合に近い確認                                                                        | ビルド                                                          |
| ---- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 1    | 受け口が `env` と `ExecutionContext` を渡す。`GET /api/health` の本文 | `vp run dev` の health。未移行の meta と search。`POST /api/health` は 404            | `vp check`、`vp test`、`vp run build`、`vp run build-storybook` |
| 2    | Hono middleware の 403 / 429 / 503。既存の `api-guard` テスト         | 切り替え前は Nitro middleware 経由で 403。切り替え後は Hono 経由で同じ結果            | 同上                                                            |
| 3    | 移したハンドラの入力不正と、バインディング欠如                        | ローカル D1 での検索と照合。`wrangler dev` での部屋作成。画面の `$fetch` / `useFetch` | 同上                                                            |
| 4    | ルーム ID の検査と、転送条件                                          | `wrangler dev` で作成、参加、再接続。不正 ID は 400                                   | 同上                                                            |
| 5    | クライアントの型が今の応答と合う                                      | トップとドラフトの呼び出し                                                            | 同上                                                            |

どの段階でも、デプロイと `--remote` は使いません。リモートの D1 と本番の Durable Object には繋ぎません。Storybook は API を呼ばないので、サーバ移行の合否には使いません。ただし、各段階の終わりに `vp run build-storybook` が通ることは確認します。
