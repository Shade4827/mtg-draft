import { describe, expect, it } from "vite-plus/test";
import { fanContentNotice, ogImageUrl, pageMeta, pageTitle, site, siteUrl } from "../shared/site";

describe("site", () => {
  it("公開名にドラフト用のホストが含まれる", () => {
    expect(site.host).toBe("draft.shade4827.net");
    expect(site.url).toBe("https://draft.shade4827.net");
    expect(site.themeColor).toBe("#0e0e10");
    expect(site.locale).toBe("ja_JP");
    expect(site.description).toBe(
      "リアルカードでオンラインドラフトを。開けたMTGのパックを登録し、友人とピックを同期して、終了後のプールを手元に保存します。",
    );
    expect(pageTitle()).toBe(site.name);
    expect(pageTitle("部屋")).toBe(`部屋 | ${site.name}`);
    expect(siteUrl("/")).toBe("https://draft.shade4827.net/");
    expect(siteUrl("/licenses")).toBe("https://draft.shade4827.net/licenses");
    expect(ogImageUrl).toBe("https://draft.shade4827.net/og.png");
    expect(pageMeta({ path: "/" })).toEqual({
      meta: [{ property: "og:url", content: "https://draft.shade4827.net/" }],
      link: [{ rel: "canonical", href: "https://draft.shade4827.net/" }],
    });
  });

  it("部屋のURLは検索対象外で、共有URLは部屋を指す", () => {
    expect(pageMeta({ path: "/rooms/abc", title: "部屋", robots: "noindex" })).toEqual({
      title: "部屋",
      meta: [
        { property: "og:url", content: "https://draft.shade4827.net/rooms/abc" },
        { name: "robots", content: "noindex" },
      ],
      link: [{ rel: "canonical", href: "https://draft.shade4827.net/rooms/abc" }],
    });
  });

  it("見つからないページは正規URLを出さない", () => {
    expect(
      pageMeta({
        path: "/missing",
        title: "ページが見つかりません",
        robots: "noindex",
        canonical: false,
      }).link,
    ).toEqual([]);
  });

  it("ファンコンテンツの告知は方針の英文のまま", () => {
    expect(site.name).toBe("Passring");
    expect(fanContentNotice).toBe(
      "Passring is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.",
    );
  });
});
