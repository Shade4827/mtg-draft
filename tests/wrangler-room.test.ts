import { readFileSync } from "node:fs";
import { parse } from "jsonc-parser";
import { describe, expect, it } from "vite-plus/test";

interface Binding {
  name?: string;
  class_name?: string;
}

interface WranglerConfig {
  main?: string;
  assets?: unknown;
  durable_objects?: { bindings?: Binding[] };
  migrations?: { tag?: string; new_sqlite_classes?: string[] }[];
  previews?: {
    migrations?: unknown;
    durable_objects?: { bindings?: Binding[] };
  };
}

describe("wrangler.jsonc の Durable Object", () => {
  const config = parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"), [], {
    allowTrailingComma: true,
  }) as WranglerConfig;

  it("本番と previews の両方に同じバインディングがある", () => {
    expect(config.main).toBeUndefined();
    expect(config.assets).toBeUndefined();
    expect(config.durable_objects?.bindings).toEqual([{ name: "ROOMS", class_name: "DraftRoom" }]);
    expect(config.previews?.durable_objects?.bindings).toEqual([
      { name: "ROOMS", class_name: "DraftRoom" },
    ]);
  });

  it("SQLite クラスの migration はトップレベルだけにある", () => {
    expect(config.migrations).toEqual([{ tag: "v1", new_sqlite_classes: ["DraftRoom"] }]);
    expect(config.previews?.migrations).toBeUndefined();
  });
});
