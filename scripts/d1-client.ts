import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface D1Statement {
  sql: string;
  params: string[];
}

export interface D1Rows {
  rows: Record<string, unknown>[];
  rowsWritten: number;
  changes: number;
}

export interface D1Client {
  batch(statements: D1Statement[]): Promise<D1Rows[]>;
}

interface D1ResultItem {
  results?: Record<string, unknown>[];
  success?: boolean;
  error?: string;
  meta?: {
    rows_written?: number;
    changes?: number;
  };
}

interface CloudflareQueryResponse {
  success?: boolean;
  errors?: { message?: string }[];
  result?: D1ResultItem | D1ResultItem[];
}

const DATABASE_NAME = "mtg-draft";

export class RemoteD1 implements D1Client {
  constructor(
    private readonly accountId: string,
    private readonly databaseId: string,
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async batch(statements: D1Statement[]): Promise<D1Rows[]> {
    if (statements.length === 0) return [];
    const response = await this.fetchImpl(
      `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/d1/database/${this.databaseId}/query`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          batch: statements.map((statement) => ({
            sql: statement.sql,
            params: statement.params,
          })),
        }),
      },
    );
    const body = (await response.json()) as CloudflareQueryResponse;
    if (!response.ok || body.success === false) {
      const detail = body.errors
        ?.map((error) => error.message)
        .filter(Boolean)
        .join("; ");
      throw new Error(`D1 のクエリに失敗しました: ${detail || response.statusText}`);
    }
    return asResultList(body.result).map(mapResult);
  }
}

export class LocalD1 implements D1Client {
  constructor(
    private readonly wranglerBin: string,
    private readonly cwd: string,
    private readonly persistTo: string,
  ) {}

  async batch(statements: D1Statement[]): Promise<D1Rows[]> {
    if (statements.length === 0) return [];
    const dir = await mkdtemp(join(tmpdir(), "mtg-draft-d1-"));
    const file = join(dir, "batch.sql");
    try {
      await writeFile(file, `${statements.map(inlineStatement).join(";\n")};\n`, "utf8");
      const { stdout } = await run(
        this.wranglerBin,
        [
          "d1",
          "execute",
          DATABASE_NAME,
          "--local",
          "--json",
          "--yes",
          "--persist-to",
          this.persistTo,
          "--config",
          join(this.cwd, "wrangler.jsonc"),
          "--file",
          file,
        ],
        this.cwd,
      );
      return asResultList(parseJsonOutput(stdout)).map(mapResult);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

export function inlineStatement(statement: D1Statement): string {
  let index = 0;
  const sql = statement.sql.replace(/\?/g, () => {
    const value = statement.params[index];
    index += 1;
    if (value === undefined) throw new Error("プレースホルダより値が少ないです");
    return `'${value.replaceAll("'", "''")}'`;
  });
  if (index !== statement.params.length) throw new Error("プレースホルダより値が多いです");
  return sql;
}

function mapResult(item: D1ResultItem): D1Rows {
  if (item.success === false) {
    throw new Error(item.error || "D1 のステートメントに失敗しました");
  }
  return {
    rows: item.results ?? [],
    rowsWritten: item.meta?.rows_written ?? 0,
    changes: item.meta?.changes ?? 0,
  };
}

function asResultList(result: unknown): D1ResultItem[] {
  if (Array.isArray(result)) return result.filter(isResultItem);
  if (isResultItem(result)) return [result];
  return [];
}

function isResultItem(value: unknown): value is D1ResultItem {
  return typeof value === "object" && value !== null;
}

function parseJsonOutput(stdout: string): unknown {
  const trimmed = stdout.trim();
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    const start = trimmed.search(/[[{]/);
    if (start < 0) throw new Error(`JSON が返りませんでした: ${trimmed.slice(0, 500)}`);
    return JSON.parse(trimmed.slice(start)) as unknown;
  }
}

function run(
  command: string,
  args: string[],
  cwd: string,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, CI: "1" },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code: number | null) => {
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }
      reject(new Error(`wrangler が失敗しました (${code ?? "unknown"})\n${stderr}\n${stdout}`));
    });
  });
}
