import { cardSearchQuery } from "#shared/card-query";
import { parseSlot } from "#shared/card-slots";
import type { CardSearchResponse } from "#shared/cards";
import { likePatternForQuery, normalizeForSearch } from "#shared/search-text";
import { mapCardRow, useCardDb, type CardRow } from "../../utils/cards-db";

interface MetaRow {
  active_slot: unknown;
  card_count: unknown;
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
      cards: (result.results ?? []).map(mapCardRow),
    };
  } catch (error) {
    if (isHttpError(error)) throw error;
    console.error("card search failed", error);
    throw createError({ statusCode: 503, statusMessage: "database_unavailable" });
  }
});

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
