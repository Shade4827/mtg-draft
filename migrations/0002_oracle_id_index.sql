-- oracle_id での等価検索。プール画像がカード表を全行読まないようにする。

CREATE INDEX IF NOT EXISTS cards_a_oracle_id ON cards_a (oracle_id);
CREATE INDEX IF NOT EXISTS cards_b_oracle_id ON cards_b (oracle_id);
