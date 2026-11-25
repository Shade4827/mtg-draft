import type { H3Event } from "h3";
import type { CardDetail, CardSummary } from "#shared/cards";

interface D1Result<T> {
  results?: T[];
}

interface D1Prepared {
  bind(...values: unknown[]): D1Prepared;
  all<T>(): Promise<D1Result<T>>;
  first<T>(): Promise<T | null>;
}

interface CardDatabase {
  prepare(sql: string): D1Prepared;
}

export function useCardDb(event: H3Event): CardDatabase {
  const env = event.context.cloudflare?.env as { DB?: CardDatabase } | undefined;
  const db = env?.DB;
  if (!db) {
    throw createError({ statusCode: 503, statusMessage: "database_unavailable" });
  }
  return db;
}

export function parseColors(value: unknown): string[] {
  if (typeof value !== "string" || value.length === 0) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

export function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export interface CardRow {
  oracle_id: unknown;
  name_en: unknown;
  name_ja: unknown;
  type_line: unknown;
  mana_cost: unknown;
  colors: unknown;
  rarity: unknown;
  set_code: unknown;
  set_name: unknown;
  released_at: unknown;
  image_small: unknown;
  image_normal: unknown;
  image_small_back: unknown;
  image_normal_back: unknown;
}

export function mapCardRow(row: CardRow): CardSummary {
  return {
    oracleId: textOrNull(row.oracle_id) ?? "",
    nameEn: textOrNull(row.name_en) ?? "",
    nameJa: textOrNull(row.name_ja),
    typeLine: textOrNull(row.type_line) ?? "",
    manaCost: textOrNull(row.mana_cost),
    colors: parseColors(row.colors),
    rarity: textOrNull(row.rarity) ?? "",
    setCode: textOrNull(row.set_code) ?? "",
    setName: textOrNull(row.set_name) ?? "",
    releasedAt: textOrNull(row.released_at) ?? "",
    imageSmall: textOrNull(row.image_small),
    imageNormal: textOrNull(row.image_normal),
    imageSmallBack: textOrNull(row.image_small_back),
    imageNormalBack: textOrNull(row.image_normal_back),
  };
}

export interface CardDetailRow {
  oracle_id: unknown;
  name_en: unknown;
  name_ja: unknown;
  type_line: unknown;
  mana_cost: unknown;
  colors: unknown;
  rarity: unknown;
  set_code: unknown;
  set_name: unknown;
  released_at: unknown;
  image_normal: unknown;
  image_normal_back: unknown;
}

export function mapCardDetail(row: CardDetailRow): CardDetail {
  return {
    oracleId: textOrNull(row.oracle_id) ?? "",
    nameEn: textOrNull(row.name_en) ?? "",
    nameJa: textOrNull(row.name_ja),
    typeLine: textOrNull(row.type_line) ?? "",
    manaCost: textOrNull(row.mana_cost),
    colors: parseColors(row.colors),
    rarity: textOrNull(row.rarity) ?? "",
    setCode: textOrNull(row.set_code) ?? "",
    setName: textOrNull(row.set_name) ?? "",
    releasedAt: textOrNull(row.released_at) ?? "",
    imageNormal: textOrNull(row.image_normal),
    imageNormalBack: textOrNull(row.image_normal_back),
  };
}
