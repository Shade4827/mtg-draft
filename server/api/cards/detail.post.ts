import type { H3Event } from "h3";
import { cardDetailQuery, detailOracleIds } from "#shared/card-detail-query";
import type { CardDetailResponse } from "#shared/cards";
import { parseSlot } from "#shared/card-slots";
import { mapCardDetail, useCardDb, type CardDetailRow } from "../../utils/cards-db";

interface MetaRow {
  active_slot: unknown;
  card_count: unknown;
}

export default defineEventHandler(async (event): Promise<CardDetailResponse> => {
  const oracleIds = await readOracleIds(event);
  if (!oracleIds) throw createError({ statusCode: 400, statusMessage: "invalid_body" });

  try {
    const db = useCardDb(event);
    const meta = await db
      .prepare("SELECT active_slot, card_count FROM card_meta WHERE id = 1")
      .first<MetaRow>();
    if (!meta || Number(meta.card_count ?? 0) === 0) return { cards: [] };

    const query = cardDetailQuery(parseSlot(meta.active_slot), oracleIds);
    const result = await db
      .prepare(query.sql)
      .bind(...query.params)
      .all<CardDetailRow>();
    return { cards: (result.results ?? []).map(mapCardDetail) };
  } catch (error) {
    if (isHttpError(error)) throw error;
    console.error("card detail lookup failed", error);
    throw createError({ statusCode: 503, statusMessage: "database_unavailable" });
  }
});

async function readOracleIds(event: H3Event): Promise<string[] | null> {
  const body = await readBody(event);
  if (!body || typeof body !== "object") return null;
  return detailOracleIds((body as { oracleIds?: unknown }).oracleIds);
}

function isHttpError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "statusCode" in error;
}
