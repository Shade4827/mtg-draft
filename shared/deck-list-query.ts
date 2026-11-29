// デッキリストの名前を FTS5 trigram で探す。
// 取り込みは英語名、各面の名前、日本語名を name_index に入れる。
// カード表への LIKE '% // 名前' は使わない。ESCAPE 付きの LIKE は trigram 索引が効かない。

import { CARD_SUMMARY_COLUMNS, type SqlQuery } from "./card-query";
import { slotTables, type CardSlot } from "./card-slots";
import { likePatternForQuery, normalizeForSearch } from "./search-text";

const MAX_PARAMS = 80;

export function deckListQueries(slot: CardSlot, names: readonly string[]): SqlQuery[] {
  const patterns: string[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const pattern = likePatternForQuery(normalizeForSearch(name));
    if (!pattern || seen.has(pattern)) continue;
    seen.add(pattern);
    patterns.push(pattern);
  }

  const { cards, fts } = slotTables(slot);
  const queries: SqlQuery[] = [];
  const batch = MAX_PARAMS - 1;
  for (let index = 0; index < patterns.length; index += batch) {
    const chunk = patterns.slice(index, index + batch);
    if (chunk.length === 0) continue;
    queries.push({
      sql: `
SELECT ${CARD_SUMMARY_COLUMNS}
FROM ${fts} f
JOIN ${cards} c ON c.id = f.rowid
WHERE (${chunk.map(() => "f.name_index LIKE ?").join(" OR ")})
LIMIT ?
`.trim(),
      params: [...chunk, String(Math.min(200, chunk.length * 5))],
    });
  }
  return queries;
}
