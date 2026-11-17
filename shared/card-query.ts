import { prefixLikePattern } from "./search-text";
import { slotTables, type CardSlot } from "./card-slots";

export interface SqlQuery {
  sql: string;
  params: string[];
}

export const CARD_SUMMARY_COLUMNS = `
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
  c.image_small,
  c.image_normal,
  c.image_small_back,
  c.image_normal_back
`;

/**
 * 部分一致は FTS5 trigram に任せる。name_search の B-tree は前方一致にしか効かず、
 * 書き込み行数が増えるので付けない。ORDER BY はヒットした行だけを並べる。
 */
export function cardSearchQuery(
  slot: CardSlot,
  pattern: string,
  normalized: string,
  limit: number,
): SqlQuery {
  const { cards, fts } = slotTables(slot);
  const safeLimit = Math.min(50, Math.max(1, Math.floor(limit)));
  const prefix = prefixLikePattern(normalized);
  const params = [pattern, normalized];
  let prefixRank = "WHEN 0 THEN 1";
  if (prefix) {
    prefixRank = "WHEN c.name_search LIKE ? ESCAPE '\\' THEN 1";
    params.push(prefix);
  }
  params.push(String(safeLimit));

  const sql = `
SELECT ${CARD_SUMMARY_COLUMNS}
FROM ${fts} f
JOIN ${cards} c ON c.id = f.rowid
WHERE f.name_index LIKE ? ESCAPE '\\'
ORDER BY
  CASE
    WHEN c.name_search = ? THEN 0
    ${prefixRank}
    ELSE 2
  END,
  c.name_en
LIMIT ?
`.trim();

  return { sql, params };
}
