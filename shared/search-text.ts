// D1 の LIKE / GLOB パターンは 50 バイトまで。
// https://developers.cloudflare.com/d1/platform/limits/
export const LIKE_PATTERN_MAX_BYTES = 50;

// 2 文字クエリを trigram 索引に乗せるための印。カード名には出ない。
const BIGRAM_MARK = "\u0001";

const textEncoder = new TextEncoder();

/**
 * 検索用の正規化。取り込み時の列とクエリで同じ関数を使う。
 *
 * - NFKC で全角・半角を揃える
 * - 英字は小文字
 * - カタカナはひらがな
 * - 長音（ー）と中黒（・）は削り、有無を区別しない
 * - 連続する空白は1つにまとめ、端の空白は落とす
 */
export function normalizeForSearch(input: string): string {
  const text = input.normalize("NFKC").toLowerCase();
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (code === undefined) continue;
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCodePoint(code - 0x60);
      continue;
    }
    if (ch === "ー" || ch === "・" || ch === "·" || ch === "∙") continue;
    out += ch;
  }
  return out.replace(/\s+/g, " ").trim();
}

export function buildSearchText(parts: Array<string | null | undefined>): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    if (!part) continue;
    const normalized = normalizeForSearch(part);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out.join(" ");
}

/**
 * FTS5 trigram 用の索引テキスト。
 * 3 文字以上はそのまま部分一致できる。2 文字は各バイグラムの末尾に印を付け、
 * クエリ側も同じ印を足して 3 文字のトライグラムにする。
 */
export function buildNameIndex(nameSearch: string): string {
  if (!nameSearch) return "";
  const chars = codePoints(nameSearch);
  const marks: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < chars.length - 1; i++) {
    const mark = `${chars[i]}${chars[i + 1]}${BIGRAM_MARK}`;
    if (seen.has(mark)) continue;
    seen.add(mark);
    marks.push(mark);
  }
  return marks.length > 0 ? `${nameSearch} ${marks.join(" ")}` : nameSearch;
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function likePatternForQuery(normalizedQuery: string): string | null {
  // FTS5 trigram は ESCAPE 付きの LIKE に索引を使わない。
  // % _ \ はワイルドカードになるので、パターンから除く。
  const compact = normalizedQuery.trim().replace(/[\\%_]/g, "");
  const chars = codePoints(compact);
  if (chars.length < 2) return null;

  // 2 文字だけ trigram に届かないので、取り込み時と同じ印を足す。
  let body = chars.length >= 3 ? compact : `${compact}${BIGRAM_MARK}`;
  let pattern = wrapLike(body);
  while (utf8Length(pattern) > LIKE_PATTERN_MAX_BYTES && codePoints(body).length > 2) {
    body = codePoints(body).slice(0, -1).join("");
    pattern = wrapLike(body);
  }
  if (utf8Length(pattern) > LIKE_PATTERN_MAX_BYTES) return null;
  return pattern;
}

export function prefixLikePattern(normalizedQuery: string): string | null {
  const compact = normalizedQuery.trim();
  if (codePoints(compact).length < 2) return null;
  const pattern = `${escapeLike(compact)}%`;
  if (utf8Length(pattern) > LIKE_PATTERN_MAX_BYTES) return null;
  return pattern;
}

export function nameIndexMatches(nameSearch: string, rawQuery: string): boolean {
  const normalized = normalizeForSearch(rawQuery);
  const pattern = likePatternForQuery(normalized);
  if (!pattern) return false;
  return likeIncludes(buildNameIndex(nameSearch), pattern);
}

function codePoints(value: string): string[] {
  const chars: string[] = [];
  for (let index = 0; index < value.length;) {
    const code = value.codePointAt(index);
    if (code === undefined) break;
    const char = String.fromCodePoint(code);
    chars.push(char);
    index += char.length;
  }
  return chars;
}

function wrapLike(body: string): string {
  return `%${escapeLike(body)}%`;
}

function utf8Length(value: string): number {
  return textEncoder.encode(value).length;
}

function likeIncludes(value: string, pattern: string): boolean {
  if (!pattern.startsWith("%") || !pattern.endsWith("%")) return false;
  const inner = pattern.slice(1, -1);
  let body = "";
  let escaped = false;
  for (const ch of inner) {
    if (escaped) {
      body += ch;
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    body += ch;
  }
  return value.includes(body);
}
