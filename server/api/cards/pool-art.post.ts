import type { H3Event } from "h3";
import type { PoolArtResponse } from "#shared/cards";
import { parseSlot } from "#shared/card-slots";
import {
  DECK_LIST_MAX_LINES,
  DECK_LIST_MAX_LOOKUP,
  isPoolOracleId,
  type PoolCardArt,
} from "#shared/deck-list";
import { poolArtQueries } from "#shared/pool-art-query";
import { textOrNull, useCardDb } from "../../utils/cards-db";

interface MetaRow {
  active_slot: unknown;
  card_count: unknown;
}

interface ArtRow {
  oracle_id: unknown;
  image_normal: unknown;
  image_normal_back: unknown;
}

export default defineEventHandler(async (event): Promise<PoolArtResponse> => {
  const oracleIds = await readOracleIds(event);
  if (!oracleIds) throw createError({ statusCode: 400, statusMessage: "invalid_body" });

  try {
    const db = useCardDb(event);
    const meta = await db
      .prepare("SELECT active_slot, card_count FROM card_meta WHERE id = 1")
      .first<MetaRow>();
    if (!meta || Number(meta.card_count ?? 0) === 0) return { cards: [] };

    const found = new Map<string, PoolCardArt>();
    for (const query of poolArtQueries(parseSlot(meta.active_slot), oracleIds)) {
      const result = await db
        .prepare(query.sql)
        .bind(...query.params)
        .all<ArtRow>();
      for (const row of result.results ?? []) {
        const card = mapArt(row);
        if (!card.oracleId || found.has(card.oracleId)) continue;
        found.set(card.oracleId, card);
      }
    }
    return { cards: [...found.values()] };
  } catch (error) {
    if (isHttpError(error)) throw error;
    console.error("pool art lookup failed", error);
    throw createError({ statusCode: 503, statusMessage: "database_unavailable" });
  }
});

async function readOracleIds(event: H3Event): Promise<string[] | null> {
  const body = await readBody(event);
  if (!body || typeof body !== "object") return null;
  const oracleIds = (body as { oracleIds?: unknown }).oracleIds;
  if (
    !Array.isArray(oracleIds) ||
    oracleIds.length === 0 ||
    oracleIds.length > DECK_LIST_MAX_LINES
  ) {
    return null;
  }

  const ids: string[] = [];
  const seen = new Set<string>();
  for (const id of oracleIds) {
    if (typeof id !== "string" || !isPoolOracleId(id)) return null;
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  if (ids.length === 0 || ids.length > DECK_LIST_MAX_LOOKUP) return null;
  return ids;
}

function mapArt(row: ArtRow): PoolCardArt {
  return {
    oracleId: textOrNull(row.oracle_id) ?? "",
    imageNormal: textOrNull(row.image_normal),
    imageNormalBack: textOrNull(row.image_normal_back),
  };
}

function isHttpError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "statusCode" in error;
}
