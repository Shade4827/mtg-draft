import type { H3Event } from "h3";
import type { DeckListLookupResponse } from "#shared/cards";
import { parseSlot } from "#shared/card-slots";
import {
  DECK_LIST_MAX_LINES,
  DECK_LIST_MAX_LOOKUP,
  cardMatchesDeckName,
  dedupeDeckNames,
} from "#shared/deck-list";
import { deckListQueries } from "#shared/deck-list-query";
import { MAX_CARD_NAME_LENGTH } from "#shared/draft-progress";
import { mapCardRow, useCardDb, type CardRow } from "../../utils/cards-db";

interface MetaRow {
  active_slot: unknown;
  card_count: unknown;
}

export default defineEventHandler(async (event): Promise<DeckListLookupResponse> => {
  const names = await readNames(event);
  if (!names) throw createError({ statusCode: 400, statusMessage: "invalid_body" });

  try {
    const db = useCardDb(event);
    const meta = await db
      .prepare("SELECT active_slot, card_count FROM card_meta WHERE id = 1")
      .first<MetaRow>();
    if (!meta || Number(meta.card_count ?? 0) === 0) return { cards: [] };

    const slot = parseSlot(meta.active_slot);
    const found = new Map<string, ReturnType<typeof mapCardRow>>();
    for (const query of deckListQueries(slot, names)) {
      await collect(db, query.sql, query.params, found);
    }

    return {
      cards: [...found.values()].filter((card) =>
        names.some((name) => cardMatchesDeckName(card, name)),
      ),
    };
  } catch (error) {
    if (isHttpError(error)) throw error;
    console.error("deck list lookup failed", error);
    throw createError({ statusCode: 503, statusMessage: "database_unavailable" });
  }
});

async function readNames(event: H3Event): Promise<string[] | null> {
  const body = await readBody(event);
  if (!body || typeof body !== "object") return null;
  const names = (body as { names?: unknown }).names;
  if (!Array.isArray(names) || names.length === 0 || names.length > DECK_LIST_MAX_LINES) {
    return null;
  }

  const cleaned: string[] = [];
  for (const name of names) {
    if (typeof name !== "string") return null;
    const trimmed = name.normalize("NFKC").trim();
    if (!trimmed || codePointLength(trimmed) > MAX_CARD_NAME_LENGTH) return null;
    cleaned.push(trimmed);
  }
  const unique = dedupeDeckNames(cleaned);
  if (unique.length === 0 || unique.length > DECK_LIST_MAX_LOOKUP) return null;
  return unique;
}

async function collect(
  db: ReturnType<typeof useCardDb>,
  sql: string,
  params: readonly string[],
  found: Map<string, ReturnType<typeof mapCardRow>>,
): Promise<void> {
  const result = await db
    .prepare(sql)
    .bind(...params)
    .all<CardRow>();
  for (const row of result.results ?? []) {
    const card = mapCardRow(row);
    if (!card.oracleId || found.has(card.oracleId)) continue;
    found.set(card.oracleId, card);
  }
}

function codePointLength(value: string): number {
  let length = 0;
  for (let index = 0; index < value.length;) {
    const code = value.codePointAt(index);
    if (code === undefined) break;
    index += code > 0xffff ? 2 : 1;
    length += 1;
  }
  return length;
}

function isHttpError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "statusCode" in error;
}
