import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { mergeCards, type CardRecord, type ScryfallPrinting } from "../shared/merge-cards";

const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/scryfall-cards.json", import.meta.url), "utf8"),
) as ScryfallPrinting[];

function byId(records: CardRecord[]): Map<string, CardRecord> {
  return new Map(records.map((record) => [record.oracleId, record]));
}

describe("mergeCards", () => {
  const records = mergeCards(fixture);
  const cards = byId(records);

  it("入力順が違っても同じ結果になる", () => {
    expect(mergeCards([...fixture].reverse())).toEqual(records);
  });

  it("新しい英語版を本文にし、それより古い日本語名を残す", () => {
    const bolt = cards.get("11111111-1111-4111-8111-000000000001");
    expect(bolt).toMatchObject({
      nameEn: "Lightning Bolt",
      nameJa: "稲妻",
      setCode: "clu",
      setName: "Ravnica: Clue Edition",
      rarity: "uncommon",
      releasedAt: "2024-02-23",
      manaCost: "{R}",
      imageSmall: "https://cards.scryfall.io/small/clu.jpg",
    });
    expect(bolt?.nameSearch).toContain("lightning bolt");
    expect(bolt?.nameSearch).toContain("稲妻");
    expect(bolt?.nameSearch).not.toContain("落雷");
  });

  it("トークン、アート、次元、デジタル専用、paper 以外を除く", () => {
    const ids = records.map((record) => record.oracleId);
    expect(ids).not.toContain("11111111-1111-4111-8111-000000000002");
    expect(ids).not.toContain("11111111-1111-4111-8111-000000000003");
    expect(ids).not.toContain("11111111-1111-4111-8111-000000000004");
    expect(records.find((record) => record.nameEn === "Goblin")).toBeUndefined();
  });

  it("両面カードは表面と裏面の画像と名前を持つ", () => {
    const delver = cards.get("11111111-1111-4111-8111-000000000005");
    expect(delver).toMatchObject({
      nameJa: "秘密を掘り下げる者 // 昆虫の変異体",
      manaCost: "{U}",
      imageSmall: "https://cards.scryfall.io/small/front/delver.jpg",
      imageSmallBack: "https://cards.scryfall.io/small/back/delver.jpg",
      setCode: "isd",
    });
    expect(delver?.nameSearch).toContain("insectile aberration");
    expect(delver?.nameSearch).toContain("昆虫の変異体");
  });

  it("同じ発売日なら英語を優先し、同じ言語なら id の大きい印刷を採る", () => {
    expect(cards.get("11111111-1111-4111-8111-000000000007")).toMatchObject({
      setCode: "en1",
      nameJa: "選択",
      imageSmall: "https://cards.scryfall.io/small/en.jpg",
    });
    expect(cards.get("11111111-1111-4111-8111-000000000006")).toMatchObject({
      setCode: "m11b",
      imageSmall: "https://cards.scryfall.io/small/promo.jpg",
    });
  });

  it("reversible_card は表面の oracle_id を使い、両面の名前を検索に含める", () => {
    const ratchet = cards.get("11111111-1111-4111-8111-000000000008");
    expect(ratchet?.nameEn).toBe("Ratchet, Field Medic // Ratchet, Rescue Racer");
    expect(ratchet?.imageSmallBack).toBe("https://cards.scryfall.io/small/back/ratchet.jpg");
    expect(ratchet?.nameSearch).toContain("ratchet, rescue racer");
    expect(cards.has("11111111-1111-4111-8111-000000000009")).toBe(false);
  });

  it("日本語名が無いカードは null", () => {
    expect(cards.get("11111111-1111-4111-8111-00000000000a")?.nameJa).toBeNull();
  });
});
