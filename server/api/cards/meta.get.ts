import type { CardMetaResponse } from "#shared/cards";
import { textOrNull, useCardDb } from "../../utils/cards-db";

interface MetaRow {
  updated_at: unknown;
  scryfall_updated_at: unknown;
  card_count: unknown;
}

export default defineEventHandler(async (event): Promise<CardMetaResponse> => {
  try {
    const row = await useCardDb(event)
      .prepare("SELECT updated_at, scryfall_updated_at, card_count FROM card_meta WHERE id = 1")
      .first<MetaRow>();
    return {
      updatedAt: textOrNull(row?.updated_at),
      scryfallUpdatedAt: textOrNull(row?.scryfall_updated_at),
      cardCount: Number(row?.card_count ?? 0),
    };
  } catch (error) {
    if (isHttpError(error)) throw error;
    console.error("card meta failed", error);
    throw createError({ statusCode: 503, statusMessage: "database_unavailable" });
  }
});

function isHttpError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "statusCode" in error;
}
