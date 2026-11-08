import { describe, expect, it } from "vite-plus/test";
import { pageTitle, site } from "../shared/site";

describe("site", () => {
  it("公開名にドラフト用のホストが含まれる", () => {
    expect(site.host).toBe("draft.shade4827.net");
    expect(pageTitle()).toBe(site.name);
    expect(pageTitle("ホーム")).toBe(`ホーム · ${site.name}`);
  });
});
