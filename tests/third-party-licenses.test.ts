import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { thirdPartyEntries, thirdPartyLicensesMarkdown } from "../shared/third-party-licenses";

const licenseFiles = [
  ["lucide-vue-next", "node_modules/lucide-vue-next/LICENSE"],
  ["@fontsource/zen-kaku-gothic-new", "node_modules/@fontsource/zen-kaku-gothic-new/LICENSE"],
  ["@fontsource/ibm-plex-sans-jp", "node_modules/@fontsource/ibm-plex-sans-jp/LICENSE"],
  ["vue", "node_modules/vue/LICENSE"],
  ["vue-router", "node_modules/vue-router/LICENSE"],
  ["nuxt", "node_modules/nuxt/LICENSE"],
  ["three", "node_modules/three/LICENSE"],
] as const;

describe("第三者ライセンス", () => {
  it("各パッケージの LICENSE をそのまま持つ", () => {
    for (const [packageName, path] of licenseFiles) {
      const text = readFileSync(path, "utf8").replace(/\r\n/g, "\n").trimEnd() + "\n";
      const entry = thirdPartyEntries.find((item) => item.packageName === packageName);
      expect(entry?.text).toBe(text);
    }
  });

  it("リポジトリの一覧は画面と同じ文面", () => {
    expect(readFileSync("THIRD_PARTY_LICENSES.md", "utf8")).toBe(thirdPartyLicensesMarkdown());
  });
});
