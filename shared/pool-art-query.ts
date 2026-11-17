// 終了後のプール画像を oracle_id で読む。セット略号は選ばない。

import type { SqlQuery } from "./card-query";
import { slotTables, type CardSlot } from "./card-slots";
import { isPoolOracleId } from "./deck-list";

const BATCH = 80;

export function poolArtQueries(slot: CardSlot, oracleIds: readonly string[]): SqlQuery[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const id of oracleIds) {
    if (!isPoolOracleId(id) || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }

  const { cards } = slotTables(slot);
  const queries: SqlQuery[] = [];
  for (let index = 0; index < ids.length; index += BATCH) {
    const chunk = ids.slice(index, index + BATCH);
    queries.push({
      sql: `
SELECT c.oracle_id, c.image_normal, c.image_normal_back
FROM ${cards} c
WHERE c.oracle_id IN (${chunk.map(() => "?").join(", ")})
`.trim(),
      params: chunk,
    });
  }
  return queries;
}
