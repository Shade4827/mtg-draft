// デッキリストのカード名を active slot から探す。
// 英語名・日本語名の一致と、「//」で区切った面の名前を見る。長音や中黒の差は FTS で補う。

import { CARD_SUMMARY_COLUMNS, type SqlQuery } from "./card-query";
import { slotTables, type CardSlot } from "./card-slots";
import { escapeLike, likePatternForQuery, normalizeForSearch } from "./search-text";

const MAX_PARAMS = 80;

export function deckListExactQueries(slot: CardSlot, names: readonly string[]): SqlQuery[] {
  const queries: SqlQuery[] = [];
  let batch: string[] = [];
  let params = 0;
  const flush = () => {
    if (batch.length === 0) return;
    const query = buildExactQuery(slot, batch);
    if (query) queries.push(query);
    batch = [];
    params = 0;
  };

  for (const name of names) {
    const cost = exactParamCount(name);
    if (cost === 0) continue;
    if (batch.length > 0 && params + cost > MAX_PARAMS) flush();
    batch.push(name);
    params += cost;
  }
  flush();
  return queries;
}

export function deckListFoldQueries(slot: CardSlot, names: readonly string[]): SqlQuery[] {
  const patterns: string[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const pattern = likePatternForQuery(normalizeForSearch(name));
    if (!pattern || seen.has(pattern)) continue;
    seen.add(pattern);
    patterns.push(pattern);
  }

  const queries: SqlQuery[] = [];
  for (let index = 0; index < patterns.length; index += MAX_PARAMS - 1) {
    const chunk = patterns.slice(index, index + MAX_PARAMS - 1);
    if (chunk.length === 0) continue;
    queries.push(buildFoldQuery(slot, chunk));
  }
  return queries;
}

function buildExactQuery(slot: CardSlot, names: readonly string[]): SqlQuery | null {
  const { cards } = slotTables(slot);
  const clauses: string[] = [];
  const params: string[] = [];
  for (const name of names) {
    const clause = exactClause(name);
    if (!clause) continue;
    clauses.push(clause.sql);
    params.push(...clause.params);
  }
  if (clauses.length === 0) return null;
  params.push(String(Math.min(200, Math.max(20, names.length * 10))));
  return {
    sql: `
SELECT ${CARD_SUMMARY_COLUMNS}
FROM ${cards} c
WHERE ${clauses.join(" OR ")}
LIMIT ?
`.trim(),
    params,
  };
}

function buildFoldQuery(slot: CardSlot, patterns: readonly string[]): SqlQuery {
  const { cards, fts } = slotTables(slot);
  const params = [...patterns, String(Math.min(400, patterns.length * 30))];
  return {
    sql: `
SELECT ${CARD_SUMMARY_COLUMNS}
FROM ${fts} f
JOIN ${cards} c ON c.id = f.rowid
WHERE ${patterns.map(() => "f.name_index LIKE ? ESCAPE '\\'").join(" OR ")}
LIMIT ?
`.trim(),
    params,
  };
}

function exactClause(name: string): { sql: string; params: string[] } | null {
  const variants = nameVariants(name);
  if (variants.length === 0) return null;
  const parts: string[] = [];
  const params: string[] = [];
  for (const variant of variants) {
    parts.push("lower(c.name_en) = lower(?)");
    params.push(variant);
    parts.push("c.name_ja = ?");
    params.push(variant);
    const front = `${escapeLike(variant)} // %`;
    const back = `% // ${escapeLike(variant)}`;
    parts.push("c.name_en LIKE ? ESCAPE '\\'");
    params.push(front);
    parts.push("c.name_ja LIKE ? ESCAPE '\\'");
    params.push(front);
    parts.push("c.name_en LIKE ? ESCAPE '\\'");
    params.push(back);
    parts.push("c.name_ja LIKE ? ESCAPE '\\'");
    params.push(back);
  }
  return { sql: `(${parts.join(" OR ")})`, params };
}

function exactParamCount(name: string): number {
  return nameVariants(name).length * 6;
}

function nameVariants(name: string): string[] {
  const base = name.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (!base) return [];
  return [...new Set([base, toHiragana(base), toKatakana(base)])];
}

function toHiragana(text: string): string {
  return mapKana(text, 0x30a1, 0x3041);
}

function toKatakana(text: string): string {
  return mapKana(text, 0x3041, 0x30a1);
}

function mapKana(text: string, fromStart: number, toStart: number): string {
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0);
    if (code !== undefined && code >= fromStart && code <= fromStart + 0x55) {
      out += String.fromCodePoint(code - fromStart + toStart);
      continue;
    }
    out += char;
  }
  return out;
}
