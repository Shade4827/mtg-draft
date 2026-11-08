import { cardSearchQuery } from "#shared/card-query";
import { parseSlot } from "#shared/card-slots";
import type { CardSearchResponse, CardSummary } from "#shared/cards";
import { likePatternForQuery, normalizeForSearch } from "#shared/search-text";
import { parseColors, textOrNull, useCardDb } from "../../utils/cards-db";

interface MetaRow {
  active_slot: unknown;
  card_count: unknown;
}

interface CardRow {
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

export default defineEventHandler(async (event): Promise<CardSearchResponse> => {
  const rawQuery = firstQueryValue(getQuery(event).q);
  const normalized = normalizeForSearch(rawQuery);
  const pattern = likePatternForQuery(normalized);
  if (!pattern) {
    return { query: rawQuery, cards: [], reason: "too_short" };
  }

  try {
    const db = useCardDb(event);
    const meta = await db
      .prepare("SELECT active_slot, card_count FROM card_meta WHERE id = 1")
      .first<MetaRow>();
    if (!meta || Number(meta.card_count ?? 0) === 0) {
      return { query: rawQuery, cards: [] };
    }

    const { sql, params } = cardSearchQuery(
      parseSlot(meta.active_slot),
      pattern,
      normalized,
      parseLimit(getQuery(event).limit),
    );
    const result = await db
      .prepare(sql)
      .bind(...params)
      .all<CardRow>();
    return {
      query: rawQuery,
      cards: (result.results ?? []).map(mapCard),
    };
  } catch (error) {
    if (isHttpError(error)) throw error;
    console.error("card search failed", error);
    throw createError({ statusCode: 503, statusMessage: "database_unavailable" });
  }
});

function mapCard(row: CardRow): CardSummary {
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

function firstQueryValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}

function parseLimit(value: unknown): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = typeof raw === "string" ? Number(raw) : 30;
  if (!Number.isFinite(parsed)) return 30;
  return parsed;
}

function isHttpError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "statusCode" in error;
}
