import { describe, expect, it } from "vite-plus/test";
import { fanContentNotice, pageTitle, site } from "../shared/site";

describe("site", () => {
  it("公開名にドラフト用のホストが含まれる", () => {
    expect(site.host).toBe("draft.shade4827.net");
    expect(pageTitle()).toBe(site.name);
    expect(pageTitle("ホーム")).toBe(`ホーム · ${site.name}`);
  });

  it("ファンコンテンツの告知は方針の英文のまま", () => {
    expect(site.name).toBe("Passring");
    expect(fanContentNotice).toBe(
      "Passring is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.",
    );
  });
});
