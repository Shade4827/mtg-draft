import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vite-plus/test";

const exec = promisify(execFile);
const root = new URL("..", import.meta.url);
const wrangler = new URL("../node_modules/.bin/wrangler", import.meta.url);
const vpx = new URL("../node_modules/.bin/vpx", import.meta.url);

describe("local D1 import", () => {
  it("フィクスチャをローカル D1 に入れ、公開スロットから検索できる", async () => {
    const persistTo = await mkdtemp(join(tmpdir(), "mtg-draft-d1-"));
    try {
      await wranglerExec([
        "d1",
        "migrations",
        "apply",
        "mtg-draft",
        "--local",
        "--persist-to",
        persistTo,
      ]);
      await exec(
        vpx.pathname,
        [
          "scripts/import-cards.ts",
          "--local",
          "--fixture",
          "tests/fixtures/scryfall-cards.json",
          "--persist-to",
          persistTo,
          "--scryfall-updated-at",
          "2026-11-07T22:23:00.000Z",
        ],
        { cwd: root.pathname },
      );

      const meta = await query(
        persistTo,
        "SELECT active_slot, card_count, scryfall_updated_at FROM card_meta WHERE id = 1",
      );
      expect(meta[0]).toMatchObject({
        active_slot: "b",
        card_count: 7,
        scryfall_updated_at: "2026-11-07T22:23:00.000Z",
      });

      const bolt = await query(
        persistTo,
        "SELECT name_en, name_ja, set_code FROM cards_b WHERE oracle_id = '11111111-1111-4111-8111-000000000001'",
      );
      expect(bolt).toEqual([{ name_en: "Lightning Bolt", name_ja: "稲妻", set_code: "clu" }]);

      const found = await query(
        persistTo,
        `SELECT c.name_en
         FROM cards_fts_b f
         JOIN cards_b c ON c.id = f.rowid
         WHERE f.name_index LIKE '%稲妻%'
         LIMIT 5`,
      );
      expect(found.map((row) => row.name_en)).toEqual(["Lightning Bolt"]);
    } finally {
      await rm(persistTo, { recursive: true, force: true });
    }
  }, 180_000);
});

function wranglerExec(args: string[]): Promise<void> {
  return exec(wrangler.pathname, args, {
    cwd: root.pathname,
    env: { ...process.env, CI: "1" },
  }).then(() => undefined);
}

async function query(persistTo: string, sql: string): Promise<Array<Record<string, unknown>>> {
  const { stdout } = await exec(
    wrangler.pathname,
    [
      "d1",
      "execute",
      "mtg-draft",
      "--local",
      "--json",
      "--yes",
      "--persist-to",
      persistTo,
      "--command",
      sql,
    ],
    { cwd: root.pathname, env: { ...process.env, CI: "1" } },
  );
  const parsed = JSON.parse(stdout) as Array<{ results?: Array<Record<string, unknown>> }>;
  return parsed[0]?.results ?? [];
}
