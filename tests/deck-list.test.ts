import { describe, expect, it } from "vite-plus/test";
import {
  DECK_LIST_MAX_CARDS,
  DECK_LIST_MAX_LINES,
  cardMatchesDeckName,
  deckListLookupNames,
  deckListPreview,
  emptyResolvedDeckList,
  expandDeckList,
  formatDeckList,
  parseDeckList,
  resolveDeckList,
  type DeckListCard,
} from "../shared/deck-list";

const bolt: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-000000000001",
  nameEn: "Lightning Bolt",
  nameJa: "稲妻",
  setCode: "clu",
  setName: "Ravnica: Clue Edition",
  releasedAt: "2024-02-23",
};

const plainsOld: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-000000000010",
  nameEn: "Plains",
  nameJa: "平地",
  setCode: "lea",
  setName: "Limited Edition Alpha",
  releasedAt: "1993-08-05",
  collectorNumber: "331",
};

const plainsNew: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-000000000011",
  nameEn: "Plains",
  nameJa: "平地",
  setCode: "mh2",
  setName: "Modern Horizons 2",
  releasedAt: "2021-06-18",
  collectorNumber: "480",
};

const plainsSameSet: DeckListCard = {
  ...plainsNew,
  oracleId: "11111111-1111-4111-8111-000000000012",
  releasedAt: "2021-06-19",
  collectorNumber: "481",
};

const fire: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-000000000020",
  nameEn: "Fire",
  nameJa: "火",
  setCode: "lea",
  setName: "Limited Edition Alpha",
  releasedAt: "1993-08-05",
};

const fireIce: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-000000000021",
  nameEn: "Fire // Ice",
  nameJa: "火 // 氷",
  setCode: "mh1",
  setName: "Modern Horizons",
  releasedAt: "2019-06-14",
};

const island: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-00000000000a",
  nameEn: "Island",
  nameJa: null,
  setCode: "lea",
  setName: "Limited Edition Alpha",
  releasedAt: "1993-08-05",
};

const bolas: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-00000000000b",
  nameEn: "Nicol Bolas",
  nameJa: "ニコル・ボーラス",
  setCode: "leb",
  setName: "Limited Edition Beta",
  releasedAt: "1993-10-04",
};

const delver: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-000000000005",
  nameEn: "Delver of Secrets // Insectile Aberration",
  nameJa: "秘密を掘り下げる者 // 昆虫の変異体",
  setCode: "isd",
  setName: "Innistrad",
  releasedAt: "2011-09-30",
};

describe("parseDeckList", () => {
  it("Arena と Moxfield の行を枚数、名前、セット、番号に分ける", () => {
    const parsed = parseDeckList("1 Lightning Bolt (2XM) 117");
    expect(parsed.entries).toEqual([
      {
        lineNumber: 1,
        raw: "1 Lightning Bolt (2XM) 117",
        count: 1,
        name: "Lightning Bolt",
        setCode: "2XM",
        collectorNumber: "117",
      },
    ]);
    expect(parsed.failed).toEqual([]);
  });

  it("枚数、セット、番号が無い行と、空行、見出し、コメントを受け付ける", () => {
    const parsed = parseDeckList(`Deck
Lightning Bolt

Sideboard:
1x Counterspell

// メモ
# tag

About
Name Sample
1 Island`);

    expect(parsed.entries.map((entry) => entry.name)).toEqual(["Lightning Bolt", "Counterspell"]);
    expect(parsed.entries[0]?.count).toBe(1);
    expect(parsed.entries[1]).toMatchObject({ count: 1, setCode: null, collectorNumber: null });
    expect(parsed.failed).toEqual([]);
    expect(parsed.ignored.map((line) => line.reason)).toEqual([
      "header",
      "blank",
      "header",
      "blank",
      "comment",
      "comment",
      "blank",
      "header",
      "about",
      "about",
    ]);
  });

  it("日本語名、全角、フォイル印、MTGO の括弧を読む", () => {
    const parsed = parseDeckList(`１　稲妻　（２ＸＭ）　１１７
1 Lightning Bolt (2XM) 117 *F* [foil]
SB: 1 [2XM#117] Lightning Bolt
1 [MH2] Counterspell`);

    expect(parsed.entries).toMatchObject([
      { count: 1, name: "稲妻", setCode: "2XM", collectorNumber: "117" },
      { count: 1, name: "Lightning Bolt", setCode: "2XM", collectorNumber: "117" },
      { count: 1, name: "Lightning Bolt", setCode: "2XM", collectorNumber: "117" },
      { count: 1, name: "Counterspell", setCode: "MH2", collectorNumber: null },
    ]);
    expect(parsed.failed).toEqual([]);
  });

  it("年号で始まるカード名は枚数にしない", () => {
    const parsed = parseDeckList("1996 World Champion (PC96) 1\n1 1996 World Champion");
    expect(parsed.entries).toMatchObject([
      { count: 1, name: "1996 World Champion", setCode: "PC96", collectorNumber: "1" },
      { count: 1, name: "1996 World Champion", setCode: null, collectorNumber: null },
    ]);
  });

  it("読めない行は理由を残す", () => {
    const parsed = parseDeckList(`*F*
0 Lightning Bolt
100 Lightning Bolt
1 ${"あ".repeat(181)}`);
    expect(parsed.failed.map((line) => line.reason)).toEqual([
      "unparsed",
      "bad_count",
      "too_many_copies",
      "name_too_long",
    ]);
  });

  it("行数が上限を超えるとカード行を作らない", () => {
    const parsed = parseDeckList(`${"1 Lightning Bolt\n".repeat(DECK_LIST_MAX_LINES + 1)}`);
    expect(parsed.tooLong).toBe(true);
    expect(parsed.entries).toEqual([]);
  });
});

describe("resolveDeckList", () => {
  it("英語名と日本語名を一致させ、日本語名が無いカードは英語名だけに一致する", () => {
    const parsed = parseDeckList(
      "LIGHTNING BOLT\n稲妻\nＬｉｇｈｔｎｉｎｇ　Ｂｏｌｔ\nニコルボーラス\n島",
    );
    const resolved = resolveDeckList(parsed.entries, [bolt, island, bolas]);
    expect(resolved.matched.map((item) => item.card.oracleId)).toEqual([
      bolt.oracleId,
      bolt.oracleId,
      bolt.oracleId,
      bolas.oracleId,
    ]);
    expect(resolved.unmatched.map((item) => item.entry.name)).toEqual(["島"]);
    expect(cardMatchesDeckName(island, "Island")).toBe(true);
    expect(cardMatchesDeckName(island, "島")).toBe(false);
  });

  it("両面カードの面の名前に一致する", () => {
    const parsed = parseDeckList("Insectile Aberration\n昆虫の変異体");
    const resolved = resolveDeckList(parsed.entries, [delver, bolt]);
    expect(resolved.matched.map((item) => item.card.oracleId)).toEqual([
      delver.oracleId,
      delver.oracleId,
    ]);
    expect(resolved.matched.every((item) => item.ambiguous)).toBe(false);
  });

  it("セットと番号が複数候補を絞り、無ければ新しい印刷を選ぶ", () => {
    const parsed = parseDeckList("平地\n1 Plains (LEA) 331\n1 Plains (MH2) 481\n1 Plains (2XM) 1");
    const resolved = resolveDeckList(parsed.entries, [plainsOld, plainsNew, plainsSameSet]);
    expect(resolved.matched.map((item) => item.card.oracleId)).toEqual([
      plainsSameSet.oracleId,
      plainsOld.oracleId,
      plainsSameSet.oracleId,
      plainsSameSet.oracleId,
    ]);
    expect(resolved.matched[0]?.note).toContain("収録日が新しい");
    expect(resolved.matched[1]?.note).toContain("コレクター番号 331");
    expect(resolved.matched[2]?.note).toContain("コレクター番号 481");
    expect(resolved.matched[3]?.note).toContain("収録日が新しい");
    expect(resolved.unmatched).toEqual([]);
  });

  it("カード名全体を、面の名前より優先する", () => {
    const parsed = parseDeckList("Fire\nIce");
    const resolved = resolveDeckList(parsed.entries, [fireIce, fire]);
    expect(resolved.matched[0]?.card.oracleId).toBe(fire.oracleId);
    expect(resolved.matched[0]?.note).toContain("カード名全体");
    expect(resolved.matched[1]?.card.oracleId).toBe(fireIce.oracleId);
    expect(resolved.matched[1]?.ambiguous).toBe(false);
  });

  it("入力のセットがデータに無くても、一致した1件を採用する", () => {
    const parsed = parseDeckList("1 Lightning Bolt (2XM) 117");
    const resolved = resolveDeckList(parsed.entries, [bolt]);
    expect(resolved.matched[0]?.card.setCode).toBe("clu");
    expect(resolved.matched[0]?.ambiguous).toBe(false);
    expect(resolved.matched[0]?.note).toBe("");
  });

  it("同じカードの複数枚はまとめずに展開する", () => {
    const parsed = parseDeckList("4 Lightning Bolt\nLightning Bolt");
    const resolved = resolveDeckList(parsed.entries, [bolt]);
    expect(resolved.matchedCount).toBe(5);
    const cards = expandDeckList(resolved.matched);
    expect(cards).toHaveLength(5);
    expect(new Set(cards.map((card) => card.oracleId))).toEqual(new Set([bolt.oracleId]));
  });

  it("照合に渡す名前は正規化して重複を除く", () => {
    const parsed = parseDeckList("Lightning Bolt\nLIGHTNING BOLT\n稲妻");
    expect(deckListLookupNames(parsed.entries)).toEqual(["Lightning Bolt", "稲妻"]);
  });
});

describe("deckListPreview", () => {
  it("一致、失敗、枚数超過、カード行なしを分ける", () => {
    const parsed = parseDeckList("1 Lightning Bolt\nNot a Card\n*F*");
    const resolved = resolveDeckList(parsed.entries, [bolt]);
    const preview = deckListPreview({
      parsed,
      resolved,
      warning: "確認した 15 枚と違います。このまま登録できます。",
    });
    expect(preview.matchedCount).toBe(1);
    expect(preview.failureCount).toBe(2);
    expect(preview.lines.map((line) => line.status)).toEqual(["matched", "failed", "failed"]);
    expect(preview.warning).toContain("15");
    expect(preview.violation).toBe("");

    const empty = deckListPreview({
      parsed: parseDeckList("\nDeck\n"),
      resolved: emptyResolvedDeckList(),
      warning: "",
    });
    expect(empty.violation).toBe("カードの行がありません。");

    const missing = deckListPreview({
      parsed: parseDeckList("Not a Card"),
      resolved: resolveDeckList(parseDeckList("Not a Card").entries, []),
      warning: "",
    });
    expect(missing.violation).toBe("一致したカードがないため、パックに入れられません。");

    const many = parseDeckList(`${"6 Lightning Bolt\n".repeat(84)}`);
    const manyPreview = deckListPreview({
      parsed: many,
      resolved: resolveDeckList(many.entries, [bolt]),
      warning: "ignored",
    });
    expect(manyPreview.violation).toContain(String(DECK_LIST_MAX_CARDS));
    expect(manyPreview.warning).toBe("");
  });
});

describe("formatDeckList", () => {
  it("日本語では日本語名を使い、無いカードは英語名に戻す", () => {
    const text = formatDeckList(
      [bolt, bolt, { ...island, setCode: "lea" }, { nameEn: "Opt", nameJa: null }],
      "ja",
    );
    expect(text).toBe("2 稲妻 (CLU)\n1 Island (LEA)\n1 Opt");
    const parsed = parseDeckList(text);
    expect(parsed.entries).toMatchObject([
      { count: 2, name: "稲妻", setCode: "CLU", collectorNumber: null },
      { count: 1, name: "Island", setCode: "LEA", collectorNumber: null },
      { count: 1, name: "Opt", setCode: null, collectorNumber: null },
    ]);
  });

  it("英語では英語名とコレクター番号を書く", () => {
    expect(formatDeckList([{ ...bolt, setCode: "2xm", collectorNumber: "117" }], "en")).toBe(
      "1 Lightning Bolt (2XM) 117",
    );
  });
});
