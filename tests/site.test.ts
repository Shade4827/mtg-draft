import { describe, expect, it } from "vite-plus/test";
import { pageTitle, site } from "../shared/site";

describe("site", () => {
  it("uses the draft host in the public name", () => {
    expect(site.host).toBe("draft.shade4827.net");
    expect(pageTitle()).toBe(site.name);
    expect(pageTitle("ホーム")).toBe(`ホーム · ${site.name}`);
  });
});
