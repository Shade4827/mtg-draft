import { describe, expect, it } from "vite-plus/test";
import { fanContentNotice } from "../shared/site";
import {
  DECK_LIST_MAX_CARDS,
  DECK_LIST_MAX_LINES,
  DECK_LIST_MAX_LOOKUP,
  cardMatchesDeckName,
  deckListLookupNames,
  deckListPreview,
  emptyResolvedDeckList,
  expandDeckList,
  formatDeckList,
  formatPoolHtml,
  parseDeckList,
  resolveDeckList,
  scryfallOraclePageUrl,
  trustedScryfallImageUrl,
  type DeckListCard,
  type PoolHtmlCard,
} from "../shared/deck-list";

const bolt: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-000000000001",
  nameEn: "Lightning Bolt",
  nameJa: "稲妻",
  releasedAt: "2024-02-23",
};

const plainsOld: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-000000000010",
  nameEn: "Plains",
  nameJa: "平地",
  releasedAt: "1993-08-05",
};

const plainsNew: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-000000000011",
  nameEn: "Plains",
  nameJa: "平地",
  releasedAt: "2021-06-18",
};

const plainsNewer: DeckListCard = {
  ...plainsNew,
  oracleId: "11111111-1111-4111-8111-000000000012",
  releasedAt: "2021-06-19",
};

const fire: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-000000000020",
  nameEn: "Fire",
  nameJa: "火",
  releasedAt: "1993-08-05",
};

const fireIce: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-000000000021",
  nameEn: "Fire // Ice",
  nameJa: "火 // 氷",
  releasedAt: "2019-06-14",
};

const island: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-00000000000a",
  nameEn: "Island",
  nameJa: null,
  releasedAt: "1993-08-05",
};

const bolas: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-00000000000b",
  nameEn: "Nicol Bolas",
  nameJa: "ニコル・ボーラス",
  releasedAt: "1993-10-04",
};

const delver: DeckListCard = {
  oracleId: "11111111-1111-4111-8111-000000000005",
  nameEn: "Delver of Secrets // Insectile Aberration",
  nameJa: "秘密を掘り下げる者 // 昆虫の変異体",
  releasedAt: "2011-09-30",
};

describe("parseDeckList", () => {
  it("セット略号とコレクター番号を除いて、枚数とカード名を読む", () => {
    const parsed = parseDeckList("1 Lightning Bolt (2XM) 117");
    expect(parsed.entries).toEqual([
      {
        lineNumber: 1,
        raw: "1 Lightning Bolt (2XM) 117",
        count: 1,
        name: "Lightning Bolt",
      },
    ]);
    expect(parsed.failed).toEqual([]);
  });

  it("枚数の無い行と、空行、見出し、コメントを受け付ける", () => {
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
    expect(parsed.entries[1]).toMatchObject({ count: 1, name: "Counterspell" });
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
      { count: 1, name: "稲妻" },
      { count: 1, name: "Lightning Bolt" },
      { count: 1, name: "Lightning Bolt" },
      { count: 1, name: "Counterspell" },
    ]);
    expect(parsed.failed).toEqual([]);
  });

  it("年号で始まるカード名は枚数にしない", () => {
    const parsed = parseDeckList("1996 World Champion (PC96) 1\n1 1996 World Champion");
    expect(parsed.entries).toMatchObject([
      { count: 1, name: "1996 World Champion" },
      { count: 1, name: "1996 World Champion" },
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
  });

  it("セットと番号では同名カードを分けない", () => {
    const parsed = parseDeckList("平地\n1 Plains (LEA) 331\n1 Plains (MH2) 481\n1 Plains (2XM) 1");
    const resolved = resolveDeckList(parsed.entries, [plainsOld, plainsNew, plainsNewer]);
    expect(parsed.entries.map((entry) => entry.name)).toEqual([
      "平地",
      "Plains",
      "Plains",
      "Plains",
    ]);
    expect(resolved.matched.map((item) => item.card.oracleId)).toEqual([
      plainsNewer.oracleId,
      plainsNewer.oracleId,
      plainsNewer.oracleId,
      plainsNewer.oracleId,
    ]);
    expect(resolved.unmatched).toEqual([]);
  });

  it("カード名全体を、面の名前より優先する", () => {
    const parsed = parseDeckList("Fire\nIce");
    const resolved = resolveDeckList(parsed.entries, [fireIce, fire]);
    expect(resolved.matched[0]?.card.oracleId).toBe(fire.oracleId);
    expect(resolved.matched[1]?.card.oracleId).toBe(fireIce.oracleId);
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
    const copies = parseDeckList("Lightning Bolt\n".repeat(DECK_LIST_MAX_LOOKUP + 5));
    expect(deckListLookupNames(copies.entries)).toEqual(["Lightning Bolt"]);
  });

  it("種類が上限を超えると照合できない", () => {
    const lines = Array.from({ length: DECK_LIST_MAX_LOOKUP + 1 }, (_, index) => `Card ${index}`);
    const parsed = parseDeckList(lines.join("\n"));
    expect(deckListLookupNames(parsed.entries)).toHaveLength(DECK_LIST_MAX_LOOKUP + 1);
    const preview = deckListPreview({
      parsed,
      resolved: emptyResolvedDeckList(),
      warning: "ignored",
    });
    expect(preview.violation).toBe(
      `一度に読み取れるカード名は${DECK_LIST_MAX_LOOKUP}種類までです。`,
    );
    expect(preview.warning).toBe("");
    expect(preview.matchedCount).toBe(0);
    expect(preview.lines).toEqual([]);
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
    expect(preview.lines[0]?.summary).toBe("1 × 稲妻（Lightning Bolt）");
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
    const text = formatDeckList([bolt, bolt, island, { nameEn: "Opt", nameJa: null }], "ja");
    expect(text).toBe("2 稲妻\n1 Island\n1 Opt");
    const parsed = parseDeckList(text);
    expect(parsed.entries).toMatchObject([
      { count: 2, name: "稲妻" },
      { count: 1, name: "Island" },
      { count: 1, name: "Opt" },
    ]);
  });

  it("英語では英語名だけを書く", () => {
    expect(formatDeckList([bolt], "en")).toBe("1 Lightning Bolt");
  });

  it("行は枚数とカード名だけで、セット略号とコレクター番号を付けない", () => {
    const text = formatDeckList([bolt, bolt, island, delver], "ja");
    expect(text).toBe("2 稲妻\n1 Island\n1 秘密を掘り下げる者 // 昆虫の変異体");
    for (const line of text.split("\n")) {
      expect(line).toMatch(/^\d+ \S/);
      expect(line).not.toMatch(/\([A-Za-z0-9]{2,8}\)/);
      expect(line).not.toMatch(/\s\d+$/);
    }
  });
});

const boltId = "11111111-1111-4111-8111-000000000001";
const islandId = "11111111-1111-4111-8111-00000000000a";
const delverId = "11111111-1111-4111-8111-000000000005";
const boltImage =
  "https://cards.scryfall.io/normal/front/7/6/7673784e-db4b-43a1-8d55-1bb9fc1e284f.jpg";
const delverFront =
  "https://cards.scryfall.io/normal/front/6/9/6904ea20-e504-47da-95a0-08739fdde260.jpg";
const delverBack =
  "https://img.scryfall.com/cards/normal/back/6/9/6904ea20-e504-47da-95a0-08739fdde260.jpg";

function poolCard(card: Pick<DeckListCard, "nameEn" | "nameJa">, oracleId: string): PoolHtmlCard {
  return { oracleId, nameEn: card.nameEn, nameJa: card.nameJa };
}

describe("formatPoolHtml", () => {
  const cards = [
    poolCard(bolt, boltId),
    poolCard(bolt, boltId),
    poolCard(island, islandId),
    poolCard(delver, delverId),
  ];
  const art = [
    { oracleId: boltId, imageNormal: boltImage, imageNormalBack: null },
    {
      oracleId: delverId,
      imageNormal: `${delverFront}?1783908173`,
      imageNormalBack: delverBack,
    },
  ];

  it("日本語では枚数とカード名を書き、日本語名が無いカードは英語名にする", () => {
    const html = formatPoolHtml(cards, "ja", art);
    const text = formatDeckList(cards, "ja");
    for (const line of text.split("\n")) {
      expect(html).toContain(`<p>${line}</p>`);
    }
    expect(html).toContain(`href="${scryfallOraclePageUrl(boltId)}"`);
    expect(html).toContain(`src="${boltImage}"`);
    expect(html.match(new RegExp(boltImage, "g"))).toHaveLength(1);
    expect(html).toContain(`src="${delverFront}?1783908173"`);
    expect(html).toContain(`src="${delverBack}"`);
    expect(html).toContain('alt="秘密を掘り下げる者 // 昆虫の変異体（裏面）"');
    expect(html).toContain(`href="${scryfallOraclePageUrl(islandId)}"`);
    const withoutPageUrls = html.replace(
      /https:\/\/scryfall\.com\/search\?q=oracleid%3A[0-9a-f-]+/g,
      "",
    );
    expect(withoutPageUrls).not.toContain(islandId);
    expect(html).not.toContain("2XM");
    expect(html).not.toContain("(ISD)");
    expect(html).not.toMatch(/\s117\b/);
    expect(html).not.toContain("<script");
    expect(html.toLowerCase()).not.toContain("javascript:");
    expect(html).toContain(fanContentNotice);
  });

  it("英語では英語名と裏面の alt を英語にする", () => {
    const html = formatPoolHtml(cards, "en", art);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain("<p>2 Lightning Bolt</p>");
    expect(html).toContain("<p>1 Island</p>");
    expect(html).toContain("<p>1 Delver of Secrets // Insectile Aberration</p>");
    expect(html).toContain('alt="Delver of Secrets // Insectile Aberration (back)"');
    expect(html).not.toContain("稲妻");
    expect(html).toContain("Open on Scryfall");
  });

  it("カード名をエスケープし、信頼できない URL は入れない", () => {
    const hostileName = `稲妻</script><script>alert("x")</script><img src=x onerror=alert(1)> & 'z'`;
    const attributeBreak = `"><script>alert(1)</script>`;
    const html = formatPoolHtml(
      [
        {
          oracleId: boltId,
          nameEn: `Bolt <script>alert("x")</script>`,
          nameJa: hostileName,
        },
        { oracleId: attributeBreak, nameEn: "Sneaky", nameJa: null },
      ],
      "ja",
      [
        {
          oracleId: boltId,
          imageNormal: "javascript:alert(1)",
          imageNormalBack: "https://evil.example/card.jpg",
        },
        {
          oracleId: boltId,
          imageNormal: "http://cards.scryfall.io/normal/front/a.jpg",
          imageNormalBack: "https://user:pass@cards.scryfall.io/a.jpg",
        },
        {
          oracleId: boltId,
          imageNormal: "https://cards.scryfall.io.evil.com/a.jpg",
          imageNormalBack: null,
        },
        {
          oracleId: attributeBreak,
          imageNormal: boltImage,
          imageNormalBack: null,
        },
      ],
    );

    expect(html).toContain(
      "稲妻&lt;/script&gt;&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt; &amp; &#39;z&#39;",
    );
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("</script>");
    expect(html.toLowerCase()).not.toContain("javascript:");
    expect(html).not.toContain("evil.example");
    expect(html).not.toContain("user:pass");
    expect(html).not.toContain(attributeBreak);
    expect(html).not.toContain(boltImage);
    expect(html).toContain(`href="${scryfallOraclePageUrl(boltId)}"`);
    expect(html).toContain("<p>1 Sneaky</p>");
  });
});

describe("trustedScryfallImageUrl", () => {
  it("Scryfall の HTTPS 画像だけを残す", () => {
    expect(trustedScryfallImageUrl(boltImage)).toBe(boltImage);
    expect(trustedScryfallImageUrl(`${boltImage}?1783903008`)).toBe(`${boltImage}?1783903008`);
    expect(trustedScryfallImageUrl(delverBack)).toBe(delverBack);
    expect(trustedScryfallImageUrl("http://cards.scryfall.io/a.jpg")).toBeNull();
    expect(trustedScryfallImageUrl("https://evil.example/a.jpg")).toBeNull();
    expect(trustedScryfallImageUrl("javascript:alert(1)")).toBeNull();
    expect(trustedScryfallImageUrl(`https://cards.scryfall.io/a.jpg" onload="alert(1)`)).toBeNull();
    expect(trustedScryfallImageUrl("https://cards.scryfall.io/a.jpg\n")).toBeNull();
    expect(trustedScryfallImageUrl(null)).toBeNull();
  });
});
