import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse, type ParseError, printParseErrorCode } from "jsonc-parser";
import { otherSlot, parseSlot, slotTables, type CardSlot } from "../shared/card-slots";
import {
  CARD_CONTENT_VERSION,
  createCardMerger,
  type CardRecord,
  type ScryfallPrinting,
} from "../shared/merge-cards";
import { LocalD1, RemoteD1, type D1Client, type D1Statement } from "./d1-client";
import { forEachJsonl, readableFromWeb } from "./jsonl";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BULK_DATA_URL = "https://api.scryfall.com/bulk-data";
const USER_AGENT = "MTGDraft/1.0 (+https://draft.shade4827.net)";
const PLACEHOLDER_DATABASE_ID = "00000000-0000-0000-0000-000000000000";
const LOCK_TTL_MS = 6 * 60 * 60 * 1000;
const STATEMENT_BATCH = 80;
const PAGE_SIZE = 500;

interface CliArgs {
  remote: boolean;
  local: boolean;
  plan: boolean;
  fixture?: string;
  persistTo?: string;
  scryfallUpdatedAt?: string;
}

interface ExistingRow {
  id: number;
  oracleId: string;
  contentHash: string;
  nameIndex: string;
}

interface BulkItem {
  type?: string;
  updated_at?: string;
  jsonl_download_uri?: string;
}

const isDirectRun =
  process.argv[1] !== undefined && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectRun) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.plan) {
    await runPlan(args);
    return;
  }
  const client = await createClient(args);
  const loaded = await loadRecords(args);
  console.log(
    `マージ後 ${loaded.records.length} 件（印刷 ${loaded.seen}、採用 ${loaded.kept}、除外 ${JSON.stringify(loaded.skipped)}）`,
  );

  const meta = await readMeta(client);
  const target = otherSlot(meta.activeSlot);
  const lockId = randomUUID();
  const locked = await acquireLock(client, lockId);
  if (!locked) {
    throw new Error("別の取り込みが実行中です。終わってから再実行してください。");
  }

  try {
    const written = await syncSlot(client, target, loaded.records);
    const count = await countSlot(client, target);
    if (count !== loaded.records.length) {
      throw new Error(
        `件数が一致しません。スロット ${target} は ${count} 件、期待は ${loaded.records.length} 件です。公開は切り替えません。`,
      );
    }
    const updatedAt = new Date().toISOString();
    await publish(client, {
      slot: target,
      updatedAt,
      scryfallUpdatedAt: loaded.scryfallUpdatedAt,
      cardCount: count,
      lockId,
    });
    const writtenNote = written > 0 ? `、書き込み行数の合計 ${written}` : "";
    console.log(
      `取り込み完了。公開スロット ${target}、${count} 件、更新日 ${updatedAt}${writtenNote}`,
    );
  } finally {
    await releaseLock(client, lockId).catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
    });
  }
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { remote: false, local: false, plan: false };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") continue;
    if (token === "--remote") args.remote = true;
    else if (token === "--local") args.local = true;
    else if (token === "--plan") args.plan = true;
    else if (token === "--fixture") {
      const value = argv[++i];
      if (!value) throw new Error("--fixture にパスが必要です");
      args.fixture = value;
    } else if (token === "--persist-to") {
      const value = argv[++i];
      if (!value) throw new Error("--persist-to にパスが必要です");
      args.persistTo = value;
    } else if (token === "--scryfall-updated-at") {
      const value = argv[++i];
      if (!value) throw new Error("--scryfall-updated-at に値が必要です");
      args.scryfallUpdatedAt = value;
    } else if (token === "--help" || token === "-h") {
      console.log(`使い方: vp run import-cards -- --local|--remote [--plan] [--fixture ファイル] [--persist-to ディレクトリ]

--local   ローカルの D1（wrangler d1 --local）へ書く
--remote  Cloudflare の D1 へ書く。CLOUDFLARE_API_TOKEN と CLOUDFLARE_ACCOUNT_ID が必要
--plan    設定の確認と件数だけ出す。D1 にも Scryfall にも接続しない
--fixture JSON 配列、JSONL、または gzip した JSONL。省略時は Scryfall の All Cards を取得する`);
      process.exit(0);
    } else {
      throw new Error(`不明な引数です: ${token ?? ""}`);
    }
  }
  if (args.plan && !args.local && !args.remote) args.remote = true;
  if (args.remote === args.local) {
    throw new Error("--local か --remote のどちらか一方を指定してください");
  }
  return args;
}

async function runPlan(args: CliArgs): Promise<void> {
  if (args.remote) {
    const databaseId = readDatabaseId(await readFile(join(ROOT, "wrangler.jsonc"), "utf8"));
    if (databaseId === PLACEHOLDER_DATABASE_ID) {
      throw new Error(
        "wrangler.jsonc の database_id がプレースホルダのままです。wrangler d1 create の値を貼ってください",
      );
    }
    console.log(`database_id ${databaseId}`);
  } else {
    console.log("ローカル D1 に書く予定です。");
  }
  if (!args.fixture) {
    console.log("カードファイルは取得しません。書き込みません。");
    return;
  }
  const loaded = await loadRecords(args);
  console.log(`マージ後 ${loaded.records.length} 件。書き込みません。`);
}

async function createClient(args: CliArgs): Promise<D1Client> {
  if (args.local) {
    return new LocalD1(
      join(ROOT, "node_modules", ".bin", "wrangler"),
      ROOT,
      // wrangler はここに /v3 を足す。開発サーバの永続化先 .wrangler/state/v3 と揃える。
      resolve(args.persistTo ?? join(ROOT, ".wrangler", "state")),
    );
  }
  const target = remoteTarget(process.env, await readFile(join(ROOT, "wrangler.jsonc"), "utf8"));
  return new RemoteD1(target.accountId, target.databaseId, target.token);
}

export function remoteTarget(
  env: { CLOUDFLARE_API_TOKEN?: string; CLOUDFLARE_ACCOUNT_ID?: string },
  wranglerText: string,
): { token: string; accountId: string; databaseId: string } {
  const token = env.CLOUDFLARE_API_TOKEN;
  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  if (!token) throw new Error("CLOUDFLARE_API_TOKEN がありません");
  if (!accountId) throw new Error("CLOUDFLARE_ACCOUNT_ID がありません");
  const databaseId = readDatabaseId(wranglerText);
  if (databaseId === PLACEHOLDER_DATABASE_ID) {
    throw new Error(
      "wrangler.jsonc の database_id がプレースホルダのままです。wrangler d1 create の値を貼ってください",
    );
  }
  return { token, accountId, databaseId };
}

export function readDatabaseId(wranglerText: string): string {
  const parsed = parseJsonc(wranglerText) as {
    d1_databases?: { database_id?: string }[];
    previews?: { d1_databases?: { database_id?: string }[] };
  };
  const ids = [
    ...(parsed.d1_databases ?? []).map((item) => item.database_id),
    ...(parsed.previews?.d1_databases ?? []).map((item) => item.database_id),
  ].filter((id): id is string => typeof id === "string" && id.length > 0);
  const unique = new Set(ids);
  if (unique.size !== 1) {
    throw new Error("wrangler.jsonc の database_id が無いか、本番と previews で一致していません");
  }
  const id = ids[0];
  if (!id) throw new Error("database_id を読めませんでした");
  return id;
}

async function loadRecords(args: CliArgs): Promise<{
  records: CardRecord[];
  seen: number;
  kept: number;
  skipped: Record<string, number>;
  scryfallUpdatedAt: string | null;
}> {
  const merger = createCardMerger();
  let seen = 0;
  let scryfallUpdatedAt = args.scryfallUpdatedAt ?? null;
  const add = (value: unknown) => {
    seen += 1;
    if (seen % 100_000 === 0) {
      console.log(`読み込み ${seen} 印刷、採用 ${merger.kept}`);
    }
    merger.add(value as ScryfallPrinting);
  };

  if (args.fixture) {
    await readFixture(resolve(args.fixture), add);
  } else {
    scryfallUpdatedAt = await downloadAllCards(add);
  }

  return {
    records: merger.finish(),
    seen,
    kept: merger.kept,
    skipped: merger.skipped,
    scryfallUpdatedAt,
  };
}

async function readFixture(path: string, add: (value: unknown) => void): Promise<void> {
  if (path.endsWith(".jsonl") || path.endsWith(".jsonl.gz") || path.endsWith(".gz")) {
    const bytes = await readFile(path);
    await forEachJsonl(Readable.from(bytes), add);
    return;
  }
  const parsed = JSON.parse(await readFile(path, "utf8")) as unknown;
  if (!Array.isArray(parsed)) throw new Error("fixture は JSON 配列か JSONL です");
  for (const item of parsed) add(item);
}

async function downloadAllCards(add: (value: unknown) => void): Promise<string> {
  console.log("Scryfall の bulk-data を確認しています");
  const list = await scryfallFetch(BULK_DATA_URL, "application/json");
  const body = (await list.json()) as { data?: BulkItem[] };
  const allCards = body.data?.find((item) => item.type === "all_cards");
  const uri = allCards?.jsonl_download_uri;
  const updatedAt = allCards?.updated_at;
  if (!uri || !updatedAt) {
    throw new Error("all_cards の jsonl_download_uri または updated_at がありません");
  }
  console.log(`All Cards を取得します（updated_at ${updatedAt}）`);
  const file = await scryfallFetch(uri, "application/gzip, application/x-ndjson, */*;q=0.1");
  if (!file.body) throw new Error("All Cards のボディが空です");
  await forEachJsonl(readableFromWeb(file.body), add);
  return updatedAt;
}

export async function scryfallFetch(
  url: string,
  accept: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const headers = { "User-Agent": USER_AGENT, Accept: accept };
  const first = await fetchImpl(url, { headers, signal: AbortSignal.timeout(30 * 60 * 1000) });
  if (first.ok) return first;
  if (first.status !== 429 && first.status < 500) {
    throw new Error(`Scryfall が ${first.status} を返しました: ${url}`);
  }
  const retryAfter = Number(first.headers.get("retry-after"));
  const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000;
  await new Promise((resolvePromise) => setTimeout(resolvePromise, waitMs));
  const second = await fetchImpl(url, { headers, signal: AbortSignal.timeout(30 * 60 * 1000) });
  if (!second.ok) throw new Error(`Scryfall が ${second.status} を返しました: ${url}`);
  return second;
}

function hashCard(record: CardRecord): string {
  return createHash("sha256")
    .update(JSON.stringify({ v: CARD_CONTENT_VERSION, ...record }))
    .digest("hex");
}

async function readMeta(client: D1Client): Promise<{ activeSlot: CardSlot }> {
  const [result] = await client.batch([
    {
      sql: "SELECT active_slot FROM card_meta WHERE id = 1",
      params: [],
    },
  ]);
  const slot = result?.rows[0]?.active_slot;
  if (slot !== "a" && slot !== "b") {
    throw new Error("card_meta がありません。先に wrangler d1 migrations apply を実行してください");
  }
  return { activeSlot: parseSlot(slot) };
}

async function acquireLock(client: D1Client, lockId: string): Promise<boolean> {
  const now = new Date();
  const [result] = await client.batch([
    {
      sql: `UPDATE card_meta
SET import_lock = ?, import_lock_at = ?
WHERE id = 1
  AND (import_lock IS NULL OR import_lock_at IS NULL OR import_lock_at < ?)
RETURNING id`,
      params: [lockId, now.toISOString(), new Date(now.getTime() - LOCK_TTL_MS).toISOString()],
    },
  ]);
  // ローカルの wrangler は meta.changes を返さないので、RETURNING の行で判定する。
  return (result?.rows.length ?? 0) > 0;
}

async function releaseLock(client: D1Client, lockId: string): Promise<void> {
  await client.batch([
    {
      sql: "UPDATE card_meta SET import_lock = NULL, import_lock_at = NULL WHERE id = 1 AND import_lock = ?",
      params: [lockId],
    },
  ]);
}

async function syncSlot(client: D1Client, slot: CardSlot, records: CardRecord[]): Promise<number> {
  const existing = await readSlot(client, slot);
  const byOracle = new Map(existing.map((row) => [row.oracleId, row]));
  const desired = new Set(records.map((record) => record.oracleId));
  let nextId = existing.reduce((max, row) => Math.max(max, row.id), 0);
  const statements: D1Statement[] = [];

  for (const record of records) {
    const hash = hashCard(record);
    const prev = byOracle.get(record.oracleId);
    if (!prev) {
      nextId += 1;
      statements.push(...insertStatements(slot, nextId, record, hash));
      continue;
    }
    if (prev.contentHash === hash) continue;
    statements.push(...updateStatements(slot, prev, record, hash));
  }
  for (const prev of existing) {
    if (!desired.has(prev.oracleId)) statements.push(...deleteStatements(slot, prev));
  }

  console.log(`スロット ${slot} へ ${statements.length} ステートメント`);
  let written = 0;
  for (let offset = 0; offset < statements.length; offset += STATEMENT_BATCH) {
    const chunk = statements.slice(offset, offset + STATEMENT_BATCH);
    const results = await client.batch(chunk);
    written += results.reduce((sum, result) => sum + result.rowsWritten, 0);
    const done = Math.min(offset + STATEMENT_BATCH, statements.length);
    if (done === statements.length || done % 400 === 0) {
      console.log(`書き込み ${done}/${statements.length}（rows_written 累計 ${written}）`);
    }
  }
  return written;
}

async function readSlot(client: D1Client, slot: CardSlot): Promise<ExistingRow[]> {
  const { cards } = slotTables(slot);
  const rows: ExistingRow[] = [];
  let lastId = 0;
  for (;;) {
    const [page] = await client.batch([
      {
        sql: `SELECT id, oracle_id, content_hash, name_index FROM ${cards} WHERE id > ? ORDER BY id LIMIT ${PAGE_SIZE}`,
        params: [String(lastId)],
      },
    ]);
    const chunk = page?.rows ?? [];
    for (const row of chunk) {
      const id = Number(row.id);
      const oracleId = stringField(row.oracle_id);
      const contentHash = stringField(row.content_hash);
      const nameIndex = stringField(row.name_index);
      if (!oracleId || !contentHash || nameIndex === null || !Number.isInteger(id)) {
        throw new Error(`スロット ${slot} の行を読めませんでした`);
      }
      rows.push({ id, oracleId, contentHash, nameIndex });
      lastId = id;
    }
    if (chunk.length < PAGE_SIZE) break;
  }
  return rows;
}

async function countSlot(client: D1Client, slot: CardSlot): Promise<number> {
  const { cards } = slotTables(slot);
  const [result] = await client.batch([{ sql: `SELECT COUNT(*) AS c FROM ${cards}`, params: [] }]);
  return Number(result?.rows[0]?.c ?? 0);
}

async function publish(
  client: D1Client,
  input: {
    slot: CardSlot;
    updatedAt: string;
    scryfallUpdatedAt: string | null;
    cardCount: number;
    lockId: string;
  },
): Promise<void> {
  const scryfallSql = input.scryfallUpdatedAt === null ? "NULL" : "?";
  const params = [input.slot, input.updatedAt];
  if (input.scryfallUpdatedAt !== null) params.push(input.scryfallUpdatedAt);
  params.push(String(input.cardCount), input.lockId);
  const [result] = await client.batch([
    {
      sql: `UPDATE card_meta
SET active_slot = ?, updated_at = ?, scryfall_updated_at = ${scryfallSql}, card_count = ?, import_lock = NULL, import_lock_at = NULL
WHERE id = 1 AND import_lock = ?
RETURNING id`,
      params,
    },
  ]);
  if ((result?.rows.length ?? 0) < 1) {
    throw new Error("公開スロットを切り替えられませんでした。ロックが別の取り込みに移っています");
  }
}

function insertStatements(
  slot: CardSlot,
  id: number,
  record: CardRecord,
  hash: string,
): D1Statement[] {
  const { cards, fts } = slotTables(slot);
  const columns = [
    "id",
    "oracle_id",
    "name_en",
    "name_ja",
    "type_line",
    "mana_cost",
    "colors",
    "rarity",
    "set_code",
    "set_name",
    "released_at",
    "image_small",
    "image_normal",
    "image_small_back",
    "image_normal_back",
    "name_search",
    "name_index",
    "content_hash",
  ];
  const { sql, params } = sqlList(cardValues(id, record, hash));
  return [
    {
      sql: `INSERT INTO ${cards} (${columns.join(", ")}) VALUES (${sql})`,
      params,
    },
    {
      sql: `INSERT INTO ${fts} (rowid, name_index) VALUES (?, ?)`,
      params: [String(id), record.nameIndex],
    },
  ];
}

function updateStatements(
  slot: CardSlot,
  prev: ExistingRow,
  record: CardRecord,
  hash: string,
): D1Statement[] {
  const { cards, fts } = slotTables(slot);
  const columns = [
    "name_en",
    "name_ja",
    "type_line",
    "mana_cost",
    "colors",
    "rarity",
    "set_code",
    "set_name",
    "released_at",
    "image_small",
    "image_normal",
    "image_small_back",
    "image_normal_back",
    "name_search",
    "name_index",
    "content_hash",
  ];
  const assigned = sqlAssignments(columns, cardValues(prev.id, record, hash).slice(2));
  const update: D1Statement = {
    sql: `UPDATE ${cards} SET ${assigned.sql} WHERE id = ?`,
    params: [...assigned.params, String(prev.id)],
  };
  if (prev.nameIndex === record.nameIndex) return [update];
  return [
    {
      sql: `INSERT INTO ${fts} (${fts}, rowid, name_index) VALUES ('delete', ?, ?)`,
      params: [String(prev.id), prev.nameIndex],
    },
    update,
    {
      sql: `INSERT INTO ${fts} (rowid, name_index) VALUES (?, ?)`,
      params: [String(prev.id), record.nameIndex],
    },
  ];
}

function deleteStatements(slot: CardSlot, prev: ExistingRow): D1Statement[] {
  const { cards, fts } = slotTables(slot);
  return [
    {
      sql: `INSERT INTO ${fts} (${fts}, rowid, name_index) VALUES ('delete', ?, ?)`,
      params: [String(prev.id), prev.nameIndex],
    },
    {
      sql: `DELETE FROM ${cards} WHERE id = ?`,
      params: [String(prev.id)],
    },
  ];
}

function cardValues(id: number, record: CardRecord, hash: string): Array<string | null> {
  return [
    String(id),
    record.oracleId,
    record.nameEn,
    record.nameJa,
    record.typeLine,
    record.manaCost,
    JSON.stringify(record.colors),
    record.rarity,
    record.setCode,
    record.setName,
    record.releasedAt,
    record.imageSmall,
    record.imageNormal,
    record.imageSmallBack,
    record.imageNormalBack,
    record.nameSearch,
    record.nameIndex,
    hash,
  ];
}

function sqlList(values: Array<string | null>): { sql: string; params: string[] } {
  const params: string[] = [];
  const sql = values
    .map((value) => {
      if (value === null) return "NULL";
      params.push(value);
      return "?";
    })
    .join(", ");
  return { sql, params };
}

function sqlAssignments(
  columns: string[],
  values: Array<string | null>,
): { sql: string; params: string[] } {
  const params: string[] = [];
  const sql = columns
    .map((column, index) => {
      const value = values[index];
      if (value === null) return `${column} = NULL`;
      params.push(value);
      return `${column} = ?`;
    })
    .join(", ");
  return { sql, params };
}

function stringField(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function parseJsonc(text: string): unknown {
  // wrangler.jsonc はコメントと末尾カンマを含む。JSON.parse では落ちる。
  const errors: ParseError[] = [];
  const value: unknown = parse(text, errors, { allowTrailingComma: true });
  if (errors.length > 0) {
    const detail = errors
      .map((error) => `${printParseErrorCode(error.error)} @${error.offset}`)
      .join("; ");
    throw new Error(`wrangler.jsonc を解釈できません: ${detail}`);
  }
  return value;
}
