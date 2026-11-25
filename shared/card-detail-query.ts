// ピック中のカード詳細を oracle_id で読む。画像は normal だけ。

import type { SqlQuery } from "./card-query";
import { slotTables, type CardSlot } from "./card-slots";
import { isPoolOracleId } from "./deck-list";

export const CARD_DETAIL_MAX_IDS = 80;

const DETAIL_COLUMNS = `
  c.oracle_id,
  c.name_en,
  c.name_ja,
  c.type_line,
  c.mana_cost,
  c.colors,
  c.rarity,
  c.set_code,
  c.set_name,
  c.released_at,
  c.image_normal,
  c.image_normal_back
`;

export function detailOracleIds(values: unknown): string[] | null {
  if (!Array.isArray(values) || values.length === 0 || values.length > CARD_DETAIL_MAX_IDS) {
    return null;
  }

  const ids: string[] = [];
  const seen = new Set<string>();
  for (const id of values) {
    if (typeof id !== "string" || !isPoolOracleId(id)) return null;
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids.length > 0 ? ids : null;
}

export function cardDetailQuery(slot: CardSlot, oracleIds: readonly string[]): SqlQuery {
  const { cards } = slotTables(slot);
  return {
    sql: `
SELECT ${DETAIL_COLUMNS}
FROM ${cards} c
WHERE c.oracle_id IN (${oracleIds.map(() => "?").join(", ")})
`.trim(),
    params: [...oracleIds],
  };
}
