import { describe, expect, it } from "vite-plus/test";
import {
  LIKE_PATTERN_MAX_BYTES,
  buildNameIndex,
  buildSearchText,
  likePatternForQuery,
  nameIndexMatches,
  normalizeForSearch,
} from "../shared/search-text";

describe("normalizeForSearch", () => {
  it("英字の大小と全角を揃える", () => {
    expect(normalizeForSearch("Lightning Bolt")).toBe("lightning bolt");
    expect(normalizeForSearch("SHOCK")).toBe("shock");
    expect(normalizeForSearch("Ｓｈｏｃｋ")).toBe("shock");
    expect(normalizeForSearch("  Ｂｏｌｔ  ")).toBe("bolt");
  });

  it("ひらがなとカタカナ、半角カナを区別しない", () => {
    expect(normalizeForSearch("ショック")).toBe("しょっく");
    expect(normalizeForSearch("しょっく")).toBe("しょっく");
    expect(normalizeForSearch("ｼｮｯｸ")).toBe("しょっく");
  });

  it("長音と中黒の有無を無視する", () => {
    expect(normalizeForSearch("ソーサリー")).toBe("そさり");
    expect(normalizeForSearch("ソサリ")).toBe("そさり");
    expect(normalizeForSearch("そーさり")).toBe("そさり");
    expect(normalizeForSearch("ニコル・ボーラス")).toBe("にこるぼらす");
    expect(normalizeForSearch("ニコルボーラス")).toBe("にこるぼらす");
    expect(normalizeForSearch("ﾆｺﾙ･ﾎﾞｰﾗｽ")).toBe("にこるぼらす");
  });

  it("検索テキストは重複を除いて連結する", () => {
    expect(buildSearchText(["Lightning Bolt", "LIGHTNING BOLT", "稲妻", null, ""])).toBe(
      "lightning bolt 稲妻",
    );
  });
});

describe("likePatternForQuery", () => {
  it("2文字未満は検索しない", () => {
    expect(likePatternForQuery("a")).toBeNull();
    expect(likePatternForQuery("ー")).toBeNull();
    expect(nameIndexMatches("lightning bolt", "b")).toBe(false);
  });

  it("英語の部分一致と、2文字の日本語を索引テキストに載せる", () => {
    expect(nameIndexMatches("lightning bolt いなずま", "BOLT")).toBe(true);
    expect(nameIndexMatches("lightning bolt いなずま", "light")).toBe(true);
    expect(nameIndexMatches("稲妻", "稲妻")).toBe(true);
    expect(nameIndexMatches("にこるぼらす", "ボーラス")).toBe(true);
    expect(nameIndexMatches("shock", "bolt")).toBe(false);
    expect(buildNameIndex("稲妻")).toContain("稲妻\u0001");
  });

  it("LIKE パターンは D1 の 50 バイト以内に収める", () => {
    const pattern = likePatternForQuery("あ".repeat(40));
    expect(pattern).not.toBeNull();
    expect(new TextEncoder().encode(pattern ?? "").length).toBeLessThanOrEqual(
      LIKE_PATTERN_MAX_BYTES,
    );
  });

  it("% と _ をエスケープする", () => {
    const pattern = likePatternForQuery("100%_");
    expect(pattern).toContain("\\%");
    expect(pattern).toContain("\\_");
  });
});
