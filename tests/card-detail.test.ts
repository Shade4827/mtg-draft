import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vite-plus/test";
import {
  cardDetailModel,
  detailButtonLabel,
  detailCacheUpdates,
  detailRequestIds,
  readableCardImageUrl,
} from "../app/display/card-detail";
import { CARD_DETAIL_MAX_IDS, cardDetailQuery, detailOracleIds } from "../shared/card-detail-query";
import type { CardDetail } from "../shared/cards";
import { mergeCards, type ScryfallPrinting } from "../shared/merge-cards";

const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/scryfall-cards.json", import.meta.url), "utf8"),
) as ScryfallPrinting[];

const bolt = "11111111-1111-4111-8111-000000000001";
const delver = "11111111-1111-4111-8111-000000000005";
const normal = "https://cards.scryfall.io/normal/front/a/b/card.jpg";
const back = "https://cards.scryfall.io/normal/back/a/b/card.jpg";

describe("card detail query", () => {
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

  it("oracle_id の詳細を返し、小さい画像は読まない", () => {
    const ids = detailOracleIds([bolt, bolt, delver]);
    const query = cardDetailQuery("b", ids ?? []);
    expect(query.sql.includes("image_small")).toBe(false);
    expect(query.sql.toLowerCase().includes("set_code")).toBe(false);
    expect(query.sql.toLowerCase().includes("set_name")).toBe(false);
    expect(query.sql.includes(bolt)).toBe(false);
    expect(query.params).toEqual([bolt, delver]);
    const rows = db.prepare(query.sql).all(...query.params) as Array<Record<string, unknown>>;
    const byId = new Map(rows.map((row) => [row.oracle_id, row]));
    expect(byId.get(bolt)).toMatchObject({
      name_en: "Lightning Bolt",
      name_ja: "稲妻",
      type_line: "Instant",
      mana_cost: "{R}",
      rarity: "uncommon",
      image_normal: "https://cards.scryfall.io/normal/clu.jpg",
      image_normal_back: null,
    });
    expect(JSON.parse(String(byId.get(bolt)?.colors))).toEqual(["R"]);
    expect(byId.get(delver)).toMatchObject({
      type_line: "Creature — Human Wizard // Creature — Human Insect",
      mana_cost: "{U}",
      image_normal: "https://cards.scryfall.io/normal/front/delver.jpg",
      image_normal_back: "https://cards.scryfall.io/normal/back/delver.jpg",
    });
    expect(rows).toHaveLength(2);
    expect(rows.some((row) => "image_small" in row || "image_small_back" in row)).toBe(false);
  });

  it("oracle_id が不正なら読まない", () => {
    expect(detailOracleIds([])).toBeNull();
    expect(detailOracleIds("bolt")).toBeNull();
    expect(detailOracleIds([bolt, "not-an-id"])).toBeNull();
    expect(detailOracleIds([`${bolt}' OR '1'='1`])).toBeNull();
    expect(
      detailOracleIds(Array.from({ length: CARD_DETAIL_MAX_IDS + 1 }, (_, index) => idAt(index))),
    ).toBeNull();
    expect(
      detailOracleIds(Array.from({ length: CARD_DETAIL_MAX_IDS }, (_, index) => idAt(index))),
    ).toHaveLength(CARD_DETAIL_MAX_IDS);
  });
});

describe("card detail view", () => {
  const card = { nameEn: "Lightning Bolt", nameJa: "稲妻" };

  it("詳細ボタンはカード名を読み上げ、選択とは別のラベルになる", () => {
    expect(detailButtonLabel(card)).toBe("稲妻（Lightning Bolt）の詳細");
    expect(detailButtonLabel({ nameEn: "Opt", nameJa: null })).toBe("Optの詳細");
  });

  it("文字が読める Scryfall の画像だけを残す", () => {
    expect(readableCardImageUrl(normal)).toBe(normal);
    expect(readableCardImageUrl("https://cards.scryfall.io/large/front/a/b/card.jpg")).toContain(
      "/large/",
    );
    expect(readableCardImageUrl("https://cards.scryfall.io/png/front/a/b/card.png")).toContain(
      "/png/",
    );
    expect(readableCardImageUrl("https://cards.scryfall.io/small/front/a/b/card.jpg")).toBeNull();
    expect(readableCardImageUrl("https://evil.example/normal/a.jpg")).toBeNull();
    expect(readableCardImageUrl("http://cards.scryfall.io/normal/a.jpg")).toBeNull();
  });

  it("読み込み中と失敗でも名前は残る", () => {
    expect(cardDetailModel(card, { status: "loading", detail: null })).toMatchObject({
      title: "稲妻（Lightning Bolt）",
      message: "読み込んでいます…",
      tone: "muted",
      faces: [],
      fields: [],
    });
    expect(cardDetailModel(card, { status: "error", detail: null }).tone).toBe("error");
    expect(cardDetailModel(card, { status: "missing", detail: null }).message).toBe(
      "カードデータがありません。",
    );
    expect(cardDetailModel(card, { status: "ready", detail: null }).message).toBe(
      "カードデータがありません。",
    );
  });

  it("片面は normal を大きく見る項目にし、小さい画像は使わない", () => {
    const model = cardDetailModel(card, { status: "ready", detail: sample() });
    expect(model.faces).toEqual([
      { key: "front", src: normal, alt: "稲妻（Lightning Bolt）", label: "" },
    ]);
    expect(model.fields).toEqual([
      { label: "タイプ", value: "インスタント" },
      { label: "マナコスト", value: "{R}" },
      { label: "色", value: "赤" },
      { label: "レアリティ", value: "コモン" },
    ]);
    expect(model.fields.some((field) => field.label === "セット")).toBe(false);
    const small = cardDetailModel(card, {
      status: "ready",
      detail: { ...sample(), imageNormal: "https://cards.scryfall.io/small/front/a/b/card.jpg" },
    });
    expect(small.faces).toEqual([]);
    expect(small.fields[0]?.value).toBe("インスタント");
  });

  it("カードタイプだけを面ごとに日本語にし、4種以外のレアリティは出さない", () => {
    expect(typeOf("Legendary Creature — Elf Rogue")).toBe("クリーチャー");
    expect(typeOf("Basic Snow Land — Island")).toBe("土地");
    expect(typeOf("Artifact Creature — Thopter")).toBe("アーティファクト・クリーチャー");
    expect(typeOf("Tribal Instant — Eldrazi")).toBe("同族・インスタント");
    expect(typeOf("Kindred Sorcery — Elemental")).toBe("同族・ソーサリー");
    expect(typeOf("Enchantment — Aura")).toBe("エンチャント");
    expect(typeOf("Legendary Planeswalker — Jace")).toBe("プレインズウォーカー");
    expect(typeOf("Battle — Siege")).toBe("バトル");
    expect(typeOf("Sorcery")).toBe("ソーサリー");
    expect(typeOf("Creature — Human Wizard // Creature — Human Insect")).toBe(
      "クリーチャー // クリーチャー",
    );
    expect(typeOf("Legendary Artifact Creature — Robot // Legendary Artifact — Vehicle")).toBe(
      "アーティファクト・クリーチャー // アーティファクト",
    );
    expect(typeOf("Plane — Zendikar")).toBeUndefined();
    expect(typeOf("Legendary")).toBeUndefined();

    const model = cardDetailModel(
      {
        nameEn: "Delver of Secrets // Insectile Aberration",
        nameJa: "秘密を掘り下げる者 // 昆虫の変異体",
      },
      {
        status: "ready",
        detail: {
          ...sample(),
          nameEn: "Delver of Secrets // Insectile Aberration",
          nameJa: "秘密を掘り下げる者 // 昆虫の変異体",
          typeLine: "Creature — Human Wizard // Creature — Human Insect",
          manaCost: null,
          colors: [],
          rarity: "masterpiece",
          imageNormalBack: back,
        },
      },
    );
    expect(model.faces.map((face) => face.label)).toEqual(["第1面", "第2面"]);
    expect(model.faces[1]?.alt).toContain("（第2面）");
    expect(model.faces[1]?.src).toBe(back);
    expect(model.fields.find((field) => field.label === "マナコスト")).toBeUndefined();
    expect(model.fields.find((field) => field.label === "レアリティ")).toBeUndefined();
    expect(model.fields.find((field) => field.label === "セット")).toBeUndefined();
    expect(model.fields).toContainEqual({ label: "タイプ", value: "クリーチャー // クリーチャー" });
    expect(model.fields).toContainEqual({ label: "色", value: "無色" });
    expect(typeOf("Instant", "uncommon")).toBe("インスタント");
    expect(rarityOf("uncommon")).toBe("アンコモン");
    expect(rarityOf("rare")).toBe("レア");
    expect(rarityOf("mythic")).toBe("神話レア");
    expect(rarityOf("special")).toBeUndefined();
    expect(rarityOf("bonus")).toBeUndefined();
  });

  it("開いたカードを先に、未取得の手札だけをまとめて頼む", () => {
    const cached = new Set([bolt]);
    expect(detailRequestIds([bolt, delver, "nope", delver], delver, cached, 80)).toEqual([delver]);
    expect(detailRequestIds([delver, bolt], bolt, new Set(), 1)).toEqual([bolt]);
    expect(detailRequestIds([delver], bolt, cached, 80)).toEqual([delver]);
  });

  it("返らなかった oracle_id は無いものとして覚える", () => {
    const detail = sample();
    expect(
      detailCacheUpdates([bolt, delver, bolt], [detail, { ...detail, oracleId: "nope" }]),
    ).toEqual([
      { oracleId: bolt, card: detail },
      { oracleId: delver, card: null },
    ]);
  });
});

function sample(): CardDetail {
  return {
    oracleId: bolt,
    nameEn: "Lightning Bolt",
    nameJa: "稲妻",
    typeLine: "Instant",
    manaCost: "{R}",
    colors: ["R"],
    rarity: "common",
    releasedAt: "2024-02-23",
    imageNormal: normal,
    imageNormalBack: null,
  };
}

function typeOf(typeLine: string, rarity = "common"): string | undefined {
  return fieldValue(typeLine, rarity, "タイプ");
}

function rarityOf(rarity: string): string | undefined {
  return fieldValue("Instant", rarity, "レアリティ");
}

function fieldValue(typeLine: string, rarity: string, label: string): string | undefined {
  const model = cardDetailModel(
    { nameEn: "Lightning Bolt", nameJa: "稲妻" },
    { status: "ready", detail: { ...sample(), typeLine, rarity } },
  );
  return model.fields.find((field) => field.label === label)?.value;
}

function idAt(index: number): string {
  return `11111111-1111-4111-8111-${index.toString(16).padStart(12, "0")}`;
}
