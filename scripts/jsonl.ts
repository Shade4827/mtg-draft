import { Readable } from "node:stream";
import type { ReadableStream as NodeWebStream } from "node:stream/web";
import { createGunzip } from "node:zlib";
import readline from "node:readline";

const GZIP_MAGIC_0 = 0x1f;
const GZIP_MAGIC_1 = 0x8b;

/**
 * JSONL を1行ずつ読む。先頭が gzip なら展開してから読む。
 * ファイル全体はメモリに載せない。
 */
export async function forEachJsonl(
  source: Readable,
  onObject: (value: unknown, lineNo: number) => void,
): Promise<number> {
  const { stream, gzipped } = await sniffGzip(source);
  const input = gzipped ? stream.pipe(createGunzip()) : stream;
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  let count = 0;
  let lineNo = 0;
  try {
    for await (const line of lines) {
      lineNo += 1;
      const trimmed = line.replace(/^\uFEFF/, "").trim();
      if (!trimmed) continue;
      let value: unknown;
      try {
        value = JSON.parse(trimmed) as unknown;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`JSONL の ${lineNo} 行目を解釈できません: ${message}`);
      }
      onObject(value, lineNo);
      count += 1;
    }
  } finally {
    lines.close();
  }
  return count;
}

export function readableFromWeb(body: ReadableStream<Uint8Array>): Readable {
  // fetch のボディは DOM の ReadableStream 型になるが、中身は Node の Web Stream。
  return Readable.fromWeb(body as unknown as NodeWebStream);
}

async function sniffGzip(source: Readable): Promise<{ stream: Readable; gzipped: boolean }> {
  const first = await readFirstChunk(source);
  const gzipped = first.length >= 2 && first[0] === GZIP_MAGIC_0 && first[1] === GZIP_MAGIC_1;
  return { stream: prepend(first, source), gzipped };
}

function readFirstChunk(source: Readable): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const onData = (chunk: Buffer | string) => {
      cleanup();
      resolve(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    };
    const onEnd = () => {
      cleanup();
      resolve(Buffer.alloc(0));
    };
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      source.off("data", onData);
      source.off("end", onEnd);
      source.off("error", onError);
    };
    source.once("data", onData);
    source.once("end", onEnd);
    source.once("error", onError);
  });
}

function prepend(first: Buffer, rest: Readable): Readable {
  if (first.length === 0) return rest;
  rest.pause();
  return Readable.from(chain(first, rest));
}

async function* chain(first: Buffer, rest: Readable): AsyncGenerator<Buffer> {
  yield first;
  rest.resume();
  for await (const chunk of rest) {
    yield Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
  }
}
