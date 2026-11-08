import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";
import { describe, expect, it } from "vite-plus/test";
import { RemoteD1 } from "../scripts/d1-client";
import { readDatabaseId, remoteTarget, scryfallFetch } from "../scripts/import-cards";

const exec = promisify(execFile);
const root = new URL("..", import.meta.url);
const vpx = new URL("../node_modules/.bin/vpx", import.meta.url);
const databaseId = "bf493649-f439-473d-9567-aabca7023477";

describe("wrangler.jsonc", () => {
  it("本番の設定から database_id を読む", () => {
    const text = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
    expect(readDatabaseId(text)).toBe(databaseId);
  });

  it("コメントと末尾カンマを許す", () => {
    const text = `{
      // 観測
      "observability": { "enabled": true, },
      "d1_databases": [{ "database_id": "abc", }],
      "previews": { "d1_databases": [{ "database_id": "abc", }], },
    }`;
    expect(readDatabaseId(text)).toBe("abc");
  });

  it("本番と previews の id が違うと失敗する", () => {
    const text = `{
      "d1_databases": [{ "database_id": "aaa" }],
      "previews": { "d1_databases": [{ "database_id": "bbb" }] }
    }`;
    expect(() => readDatabaseId(text)).toThrow(/一致していません/);
  });

  it("トークンが無いリモート指定は失敗し、プレースホルダも失敗する", () => {
    const text = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
    expect(() => remoteTarget({}, text)).toThrow(/CLOUDFLARE_API_TOKEN/);
    expect(() =>
      remoteTarget(
        { CLOUDFLARE_API_TOKEN: "token", CLOUDFLARE_ACCOUNT_ID: "account" },
        `{
          "d1_databases": [{ "database_id": "00000000-0000-0000-0000-000000000000", }],
          "previews": { "d1_databases": [{ "database_id": "00000000-0000-0000-0000-000000000000", }] }
        }`,
      ),
    ).toThrow(/プレースホルダ/);
  });
});

describe("RemoteD1", () => {
  it("空のバッチは API を呼ばない", async () => {
    let called = false;
    const client = new RemoteD1("account", databaseId, "token", async () => {
      called = true;
      return new Response("{}", { status: 200 });
    });
    await expect(client.batch([])).resolves.toEqual([]);
    expect(called).toBe(false);
  });

  it("クエリの URL と本文を組み、失敗を返す", async () => {
    const requests: Array<{ url: string; body: unknown; authorization: string | null }> = [];
    const client = new RemoteD1("account", databaseId, "token", async (input, init) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const rawBody = init?.body;
      requests.push({
        url,
        body: JSON.parse(typeof rawBody === "string" ? rawBody : ""),
        authorization: new Headers(init?.headers).get("authorization"),
      });
      return Response.json({
        success: true,
        result: [
          { success: true, results: [{ active_slot: "a" }], meta: { rows_written: 0, changes: 0 } },
        ],
      });
    });
    const [result] = await client.batch([
      { sql: "SELECT active_slot FROM card_meta WHERE id = 1", params: [] },
    ]);
    expect(requests[0]?.url).toBe(
      `https://api.cloudflare.com/client/v4/accounts/account/d1/database/${databaseId}/query`,
    );
    expect(requests[0]?.authorization).toBe("Bearer token");
    expect(requests[0]?.body).toEqual({
      batch: [{ sql: "SELECT active_slot FROM card_meta WHERE id = 1", params: [] }],
    });
    expect(result?.rows[0]?.active_slot).toBe("a");

    const failing = new RemoteD1("account", databaseId, "token", async () =>
      Response.json({ success: false, errors: [{ message: "nope" }] }, { status: 400 }),
    );
    await expect(failing.batch([{ sql: "SELECT 1", params: [] }])).rejects.toThrow(/nope/);
  });
});

describe("scryfallFetch", () => {
  it("429 のあと一度だけ再試行し、404 では再試行しない", async () => {
    let calls = 0;
    const response = await scryfallFetch(
      "https://api.scryfall.com/bulk-data",
      "application/json",
      async () => {
        calls += 1;
        if (calls === 1)
          return new Response("", { status: 429, headers: { "retry-after": "0.001" } });
        return Response.json({ ok: true });
      },
    );
    expect(response.ok).toBe(true);
    expect(calls).toBe(2);
    expect(response.headers.get("content-type")).toContain("application/json");

    let notFoundCalls = 0;
    await expect(
      scryfallFetch("https://api.scryfall.com/missing", "application/json", async () => {
        notFoundCalls += 1;
        return new Response("", { status: 404 });
      }),
    ).rejects.toThrow(/404/);
    expect(notFoundCalls).toBe(1);
  });
});

describe("import plan", () => {
  it("資格情報なしで本番設定を読み、書き込まないと出る", async () => {
    const env = { ...process.env };
    delete env.CLOUDFLARE_API_TOKEN;
    delete env.CLOUDFLARE_ACCOUNT_ID;
    const { stdout } = await exec(
      vpx.pathname,
      [
        "scripts/import-cards.ts",
        "--plan",
        "--remote",
        "--fixture",
        "tests/fixtures/scryfall-cards.json",
      ],
      { cwd: root.pathname, env },
    );
    expect(stdout).toContain(`database_id ${databaseId}`);
    expect(stdout).toContain("マージ後 7 件。書き込みません。");
    expect(stdout).not.toContain("取り込み完了");
  }, 60_000);
});
