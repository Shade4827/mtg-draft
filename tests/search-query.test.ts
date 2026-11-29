import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vite-plus/test";
import { cardSearchQuery } from "../shared/card-query";
import { mergeCards, type ScryfallPrinting } from "../shared/merge-cards";
import { likePatternForQuery, normalizeForSearch } from "../shared/search-text";

const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/scryfall-cards.json", import.meta.url), "utf8"),
) as ScryfallPrinting[];

describe("cardSearchQuery", () => {
  it("FTS5 で英語と日本語の部分一致ができる", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(readFileSync(new URL("../migrations/0001_cards.sql", import.meta.url), "utf8"));
    const insert = db.prepare(`INSERT INTO cards_b (
      id, oracle_id, name_en, name_ja, type_line, mana_cost, colors, rarity,
      set_code, set_name, released_at, image_small, image_normal, image_small_back, image_normal_back,
      name_search, name_index, content_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const index = db.prepare("INSERT INTO cards_fts_b (rowid, name_index) VALUES (?, ?)");
    for (const [offset, record] of mergeCards(fixture).entries()) {
      const id = offset + 1;
      insert.run(
        id,
        record.oracleId,
        record.nameEn,
        record.nameJa,
        record.typeLine,
        record.manaCost,
        JSON.stringify(record.colors),
        record.rarity,
        record.setCode,
        record.setName,
        record.releasedAt,
        record.imageSmall,
        record.imageNormal,
        record.imageSmallBack,
        record.imageNormalBack,
        record.nameSearch,
        record.nameIndex,
        "hash",
      );
      index.run(id, record.nameIndex);
    }

    const bolt = search(db, "BOLT");
    expect(bolt.map((row) => row.name_en)).toEqual(["Lightning Bolt"]);

    const inazuma = search(db, "稲妻");
    expect(inazuma.map((row) => row.name_en)).toEqual(["Lightning Bolt"]);

    const bolas = search(db, "ボーラス");
    expect(bolas.map((row) => row.oracle_id)).toEqual(["11111111-1111-4111-8111-00000000000b"]);

    const face = search(db, "Insectile");
    expect(face.map((row) => row.oracle_id)).toEqual(["11111111-1111-4111-8111-000000000005"]);

    const normalized = normalizeForSearch("Insectile");
    const pattern = likePatternForQuery(normalized);
    const query = cardSearchQuery("b", pattern ?? "", normalized, 30);
    const where = query.sql.split("ORDER BY")[0] ?? "";
    expect(where.includes("ESCAPE")).toBe(false);
    const plan = (
      db.prepare(`EXPLAIN QUERY PLAN ${query.sql}`).all(...query.params) as Array<{
        detail: string;
      }>
    ).map((row) => row.detail);
    expect(plan.some((detail) => /:L\d/.test(detail))).toBe(true);
    expect(plan.some((detail) => /SCAN (?:cards_[ab]|c)\b/.test(detail))).toBe(false);
  });
});

function search(db: DatabaseSync, raw: string): Array<{ name_en: string; oracle_id: string }> {
  const normalized = normalizeForSearch(raw);
  const pattern = likePatternForQuery(normalized);
  if (!pattern) return [];
  const query = cardSearchQuery("b", pattern, normalized, 30);
  return db.prepare(query.sql).all(...query.params) as Array<{
    name_en: string;
    oracle_id: string;
  }>;
}
