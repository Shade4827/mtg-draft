-- カードは oracle_id ごとに1行。印刷差分は取り込みスクリプトがマージしてから書く。
-- 検索が見るのは card_meta.active_slot の側だけ。反対側は次回の取り込み用。
-- name_search は正規化済みの表示用テキスト。name_index は FTS5 trigram に渡す索引テキスト。
-- 部分一致の LIKE '%q%' は B-tree を使えない。二次索引は書き込み行数だけ増やすので付けない。

CREATE TABLE IF NOT EXISTS cards_a (
  id INTEGER PRIMARY KEY,
  oracle_id TEXT NOT NULL,
  name_en TEXT NOT NULL,
  name_ja TEXT,
  type_line TEXT NOT NULL,
  mana_cost TEXT,
  colors TEXT NOT NULL,
  rarity TEXT NOT NULL,
  set_code TEXT NOT NULL,
  set_name TEXT NOT NULL,
  released_at TEXT NOT NULL,
  image_small TEXT,
  image_normal TEXT,
  image_small_back TEXT,
  image_normal_back TEXT,
  name_search TEXT NOT NULL,
  name_index TEXT NOT NULL,
  content_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cards_b (
  id INTEGER PRIMARY KEY,
  oracle_id TEXT NOT NULL,
  name_en TEXT NOT NULL,
  name_ja TEXT,
  type_line TEXT NOT NULL,
  mana_cost TEXT,
  colors TEXT NOT NULL,
  rarity TEXT NOT NULL,
  set_code TEXT NOT NULL,
  set_name TEXT NOT NULL,
  released_at TEXT NOT NULL,
  image_small TEXT,
  image_normal TEXT,
  image_small_back TEXT,
  image_normal_back TEXT,
  name_search TEXT NOT NULL,
  name_index TEXT NOT NULL,
  content_hash TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS cards_fts_a USING fts5(
  name_index,
  content = 'cards_a',
  content_rowid = 'id',
  tokenize = 'trigram'
);

CREATE VIRTUAL TABLE IF NOT EXISTS cards_fts_b USING fts5(
  name_index,
  content = 'cards_b',
  content_rowid = 'id',
  tokenize = 'trigram'
);

CREATE TABLE IF NOT EXISTS card_meta (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  active_slot TEXT NOT NULL DEFAULT 'a' CHECK (active_slot IN ('a', 'b')),
  updated_at TEXT,
  scryfall_updated_at TEXT,
  card_count INTEGER NOT NULL DEFAULT 0,
  import_lock TEXT,
  import_lock_at TEXT
);

INSERT INTO card_meta (id, active_slot, card_count)
VALUES (1, 'a', 0)
ON CONFLICT(id) DO NOTHING;
