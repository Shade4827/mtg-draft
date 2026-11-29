import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vite-plus/test";
import { cardMatchesDeckName } from "../shared/deck-list";
import { deckListQueries } from "../shared/deck-list-query";
import { poolArtQueries } from "../shared/pool-art-query";
import { mergeCards, type ScryfallPrinting } from "../shared/merge-cards";
import type { SqlQuery } from "../shared/card-query";

const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/scryfall-cards.json", import.meta.url), "utf8"),
) as ScryfallPrinting[];

describe("deck list lookup", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/0001_cards.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0002_oracle_id_index.sql", import.meta.url), "utf8"));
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

  it("保存されている英語名、日本語名、面の名前に一致する", () => {
    expect(namesOf(db, ["Lightning Bolt"])).toEqual(["Lightning Bolt"]);
    expect(namesOf(db, ["稲妻"])).toEqual(["Lightning Bolt"]);
    expect(namesOf(db, ["Ｌｉｇｈｔｎｉｎｇ　Ｂｏｌｔ"])).toEqual(["Lightning Bolt"]);
    expect(namesOf(db, ["ニコルボーラス"])).toEqual(["Nicol Bolas"]);
    expect(namesOf(db, ["Insectile Aberration"])).toEqual([
      "Delver of Secrets // Insectile Aberration",
    ]);
    expect(namesOf(db, ["昆虫の変異体"])).toEqual(["Delver of Secrets // Insectile Aberration"]);
  });

  it("部分一致や、データに残っていない日本語名は返さない", () => {
    expect(namesOf(db, ["Bolt"])).toEqual([]);
    expect(namesOf(db, ["落雷"])).toEqual([]);
    expect(namesOf(db, ["島"])).toEqual([]);
  });

  it("カード名を SQL 本文に埋め込まず、表全体は読まない", () => {
    const queries = deckListQueries("b", [
      "Lightning Bolt",
      "Insectile Aberration",
      "昆虫の変異体",
    ]);
    expect(queries.length).toBeGreaterThan(0);
    for (const query of queries) {
      expect(query.sql.includes("Lightning")).toBe(false);
      expect(query.sql.includes("ESCAPE")).toBe(false);
      expect(query.sql.includes("name_en LIKE")).toBe(false);
      expect(query.sql.toLowerCase().includes("% //")).toBe(false);
      const plan = explain(db, query);
      expect(plan.some((detail) => /:L\d/.test(detail))).toBe(true);
      expect(plan.some((detail) => /SCAN (?:cards_[ab]|c)\b/.test(detail))).toBe(false);
      for (const detail of plan) {
        if (!detail.includes("VIRTUAL TABLE INDEX")) continue;
        expect(detail).toMatch(/:L\d/);
      }
    }
    expect(queries[0]?.params).toContain("%lightning bolt%");
    expect(namesOf(db, ["Insectile Aberration"])).toEqual([
      "Delver of Secrets // Insectile Aberration",
    ]);
  });

  it("プール画像は oracle_id の索引を使う", () => {
    const bolt = "11111111-1111-4111-8111-000000000001";
    const delver = "11111111-1111-4111-8111-000000000005";
    const [query] = poolArtQueries("b", [bolt, delver]);
    const plan = explain(db, query ?? { sql: "", params: [] });
    expect(plan.some((detail) => detail.includes("USING INDEX cards_b_oracle_id"))).toBe(true);
    expect(plan.some((detail) => /SCAN (?:cards_[ab]|c)\b/.test(detail))).toBe(false);
  });

  it("oracle_id の画像だけを返し、セット略号は読まない", () => {
    const bolt = "11111111-1111-4111-8111-000000000001";
    const delver = "11111111-1111-4111-8111-000000000005";
    const [query] = poolArtQueries("b", [bolt, bolt, "not-an-id", `${bolt}' OR '1'='1`, delver]);
    expect(query?.sql.toLowerCase().includes("set_code")).toBe(false);
    expect(query?.sql.includes(bolt)).toBe(false);
    expect(query?.params).toEqual([bolt, delver]);
    const rows = db.prepare(query?.sql ?? "").all(...(query?.params ?? [])) as Array<{
      oracle_id: string;
      image_normal: string | null;
      image_normal_back: string | null;
    }>;
    const byId = new Map(rows.map((row) => [row.oracle_id, row]));
    expect(byId.get(bolt)?.image_normal).toBe("https://cards.scryfall.io/normal/clu.jpg");
    expect(byId.get(bolt)?.image_normal_back).toBeNull();
    expect(byId.get(delver)?.image_normal).toBe(
      "https://cards.scryfall.io/normal/front/delver.jpg",
    );
    expect(byId.get(delver)?.image_normal_back).toBe(
      "https://cards.scryfall.io/normal/back/delver.jpg",
    );
    expect(rows).toHaveLength(2);
  });
});

function namesOf(db: DatabaseSync, names: string[]): string[] {
  const rows = new Map<string, { nameEn: string; nameJa: string | null }>();
  for (const query of deckListQueries("b", names)) {
    for (const row of run(db, query)) {
      rows.set(row.oracle_id, { nameEn: row.name_en, nameJa: row.name_ja });
    }
  }
  return [...rows.values()]
    .filter((row) => names.some((name) => cardMatchesDeckName(row, name)))
    .map((row) => row.nameEn)
    .sort();
}

function explain(db: DatabaseSync, query: SqlQuery): string[] {
  const rows = db.prepare(`EXPLAIN QUERY PLAN ${query.sql}`).all(...query.params) as Array<{
    detail: string;
  }>;
  return rows.map((row) => row.detail);
}

function run(
  db: DatabaseSync,
  query: SqlQuery,
): Array<{ oracle_id: string; name_en: string; name_ja: string | null }> {
  return db.prepare(query.sql).all(...query.params) as Array<{
    oracle_id: string;
    name_en: string;
    name_ja: string | null;
  }>;
}
