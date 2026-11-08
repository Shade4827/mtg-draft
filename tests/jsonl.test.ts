import { Readable } from "node:stream";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vite-plus/test";
import { forEachJsonl } from "../scripts/jsonl";

describe("forEachJsonl", () => {
  it("gzip した JSONL を行ごとに読み、全体を配列として保持しない", async () => {
    const lines = `${JSON.stringify({ name: "Lightning Bolt" })}\n\n${JSON.stringify({ name: "稲妻" })}\n`;
    const gzipped = gzipSync(Buffer.from(lines));
    const seen: unknown[] = [];
    const count = await forEachJsonl(Readable.from(gzipped), (value) => {
      seen.push(value);
    });
    expect(count).toBe(2);
    expect(seen).toEqual([{ name: "Lightning Bolt" }, { name: "稲妻" }]);
  });

  it("gzip でない JSONL も読む", async () => {
    const raw = Buffer.from('{"id":1}\n{"id":2}\n');
    const seen: number[] = [];
    await forEachJsonl(Readable.from(raw), (value) => {
      seen.push((value as { id: number }).id);
    });
    expect(seen).toEqual([1, 2]);
  });
});
