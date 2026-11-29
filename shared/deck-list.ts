// MTG Arena と Moxfield のデッキリスト。
// 枚数とカード名を読み、同じ形で書き出す。セット略号とコレクター番号は捨てる。
// プールの HTML はスクリプトを置かない。カード名はエスケープし、画像とページの URL は Scryfall だけを使う。

import { MAX_CARD_NAME_LENGTH } from "./draft-progress";
import { normalizeForSearch } from "./search-text";
import { fanContentNotice, fanContentPolicyUrl, scryfallUrl } from "./site";

export const DECK_LIST_MAX_LINES = 400;
export const DECK_LIST_MAX_COPIES = 99;
export const DECK_LIST_MAX_CARDS = 500;
// 照合するカード名の種類。ドラフトのプールとデッキに足りる数で、重複は数えない。
export const DECK_LIST_MAX_LOOKUP = 80;

export type DeckListLanguage = "ja" | "en";

export type DeckListFailureReason =
  | "unparsed"
  | "bad_count"
  | "too_many_copies"
  | "name_too_long"
  | "not_found";

export interface DeckListCard {
  oracleId: string;
  nameEn: string;
  nameJa: string | null;
  releasedAt: string;
}

export interface DeckListPrintable {
  nameEn: string;
  nameJa: string | null;
}

export interface ParsedDeckEntry {
  lineNumber: number;
  raw: string;
  count: number;
  name: string;
}

export interface IgnoredDeckLine {
  lineNumber: number;
  raw: string;
  reason: "blank" | "header" | "comment" | "about";
}

export interface FailedDeckLine {
  lineNumber: number;
  raw: string;
  reason: DeckListFailureReason;
}

export interface ParsedDeckList {
  entries: ParsedDeckEntry[];
  ignored: IgnoredDeckLine[];
  failed: FailedDeckLine[];
  tooLong: boolean;
}

export interface MatchedDeckEntry {
  entry: ParsedDeckEntry;
  card: DeckListCard;
}

export interface UnmatchedDeckEntry {
  entry: ParsedDeckEntry;
  reason: "not_found";
}

export interface ResolvedDeckList {
  matched: MatchedDeckEntry[];
  unmatched: UnmatchedDeckEntry[];
  matchedCount: number;
}

export interface ExpandedDeckCard {
  oracleId: string;
  nameEn: string;
  nameJa: string | null;
}

export interface DeckListPreviewLine {
  key: string;
  lineNumber: number;
  status: "matched" | "failed";
  summary: string;
}

export interface DeckListPreview {
  lines: DeckListPreviewLine[];
  matchedCount: number;
  failureCount: number;
  warning: string;
  violation: string;
}

type HeaderKind = "cards" | "about";

const HEADER_SECTIONS: Record<string, HeaderKind> = {
  deck: "cards",
  main: "cards",
  mainboard: "cards",
  maindeck: "cards",
  sideboard: "cards",
  side: "cards",
  commander: "cards",
  companion: "cards",
  maybeboard: "cards",
  デッキ: "cards",
  メイン: "cards",
  メインボード: "cards",
  メインデッキ: "cards",
  サイドボード: "cards",
  サイド: "cards",
  統率者: "cards",
  相棒: "cards",
  about: "about",
};

const COLLECTOR_NUMBER = /^(?=.*\d)[A-Za-z0-9-]{1,8}$/;

export function parseDeckList(text: string): ParsedDeckList {
  const rawLines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  if (rawLines.length > DECK_LIST_MAX_LINES) {
    return { entries: [], ignored: [], failed: [], tooLong: true };
  }

  const entries: ParsedDeckEntry[] = [];
  const ignored: IgnoredDeckLine[] = [];
  const failed: FailedDeckLine[] = [];
  let skippingAbout = false;

  for (let index = 0; index < rawLines.length; index += 1) {
    const raw = rawLines[index] ?? "";
    const lineNumber = index + 1;
    const line = normalizeLine(raw);
    if (!line) {
      ignored.push({ lineNumber, raw, reason: "blank" });
      continue;
    }

    const section = headerSection(line);
    if (section === "about") {
      skippingAbout = true;
      ignored.push({ lineNumber, raw, reason: "header" });
      continue;
    }
    if (section === "cards") {
      skippingAbout = false;
      ignored.push({ lineNumber, raw, reason: "header" });
      continue;
    }
    // About はデッキ名などの説明で、カード行ではない。
    if (skippingAbout) {
      ignored.push({ lineNumber, raw, reason: "about" });
      continue;
    }
    if (line.startsWith("//") || line.startsWith("#")) {
      ignored.push({ lineNumber, raw, reason: "comment" });
      continue;
    }

    const parsed = parseEntry(line);
    if (!parsed.ok) {
      failed.push({ lineNumber, raw, reason: parsed.reason });
      continue;
    }
    entries.push({ lineNumber, raw, ...parsed.entry });
  }

  return { entries, ignored, failed, tooLong: false };
}

export function deckListNames(card: { nameEn: string; nameJa: string | null }): string[] {
  const names = [card.nameEn];
  if (card.nameJa) names.push(card.nameJa);
  for (const name of [card.nameEn, card.nameJa]) {
    if (!name || !name.includes("//")) continue;
    for (const face of name.split(/\s*\/\/\s*/)) {
      const trimmed = face.trim();
      if (trimmed && trimmed !== name) names.push(trimmed);
    }
  }
  return names;
}

export function cardMatchesDeckName(
  card: { nameEn: string; nameJa: string | null },
  query: string,
): boolean {
  const normalized = normalizeForSearch(query);
  if (!normalized) return false;
  return deckListNames(card).some((name) => normalizeForSearch(name) === normalized);
}

export function dedupeDeckNames(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const name of names) {
    const key = normalizeForSearch(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(name);
  }
  return unique;
}

export function deckListLookupNames(entries: readonly ParsedDeckEntry[]): string[] {
  return dedupeDeckNames(entries.map((entry) => entry.name));
}

export function emptyResolvedDeckList(): ResolvedDeckList {
  return { matched: [], unmatched: [], matchedCount: 0 };
}

export function resolveDeckList(
  entries: readonly ParsedDeckEntry[],
  cards: readonly DeckListCard[],
): ResolvedDeckList {
  const catalog = dedupeCards(cards);
  const matched: MatchedDeckEntry[] = [];
  const unmatched: UnmatchedDeckEntry[] = [];
  let matchedCount = 0;

  for (const entry of entries) {
    const hits = catalog.filter((card) => cardMatchesDeckName(card, entry.name));
    if (hits.length === 0) {
      unmatched.push({ entry, reason: "not_found" });
      continue;
    }
    matched.push({
      entry,
      card: chooseCard(hits, entry.name),
    });
    matchedCount += entry.count;
  }

  return { matched, unmatched, matchedCount };
}

export function expandDeckList(matched: readonly MatchedDeckEntry[]): ExpandedDeckCard[] {
  const cards: ExpandedDeckCard[] = [];
  for (const line of matched) {
    for (let index = 0; index < line.entry.count; index += 1) {
      cards.push({
        oracleId: line.card.oracleId,
        nameEn: line.card.nameEn,
        nameJa: line.card.nameJa,
      });
    }
  }
  return cards;
}

export function deckListCardLabel(card: { nameEn: string; nameJa: string | null }): string {
  return card.nameJa ? `${card.nameJa}（${card.nameEn}）` : card.nameEn;
}

export function deckListFailureText(reason: DeckListFailureReason): string {
  switch (reason) {
    case "unparsed":
      return "この行は読み取れません";
    case "bad_count":
      return "枚数が 0 です";
    case "too_many_copies":
      return "1行の枚数は99までです";
    case "name_too_long":
      return "カード名が長すぎます";
    case "not_found":
      return "カードデータにありません";
    default:
      return "読み取れません";
  }
}

export function deckListPreview(input: {
  parsed: ParsedDeckList;
  resolved: ResolvedDeckList;
  warning: string;
}): DeckListPreview {
  const tooManyNames =
    !input.parsed.tooLong &&
    deckListLookupNames(input.parsed.entries).length > DECK_LIST_MAX_LOOKUP;
  const lines: DeckListPreviewLine[] = [];
  if (!input.parsed.tooLong && !tooManyNames) {
    for (const failed of input.parsed.failed) {
      lines.push(failedLine(failed.lineNumber, failed.raw, failed.reason));
    }
    for (const item of input.resolved.matched) {
      lines.push({
        key: `m-${item.entry.lineNumber}`,
        lineNumber: item.entry.lineNumber,
        status: "matched",
        summary: `${item.entry.count} × ${deckListCardLabel(item.card)}`,
      });
    }
    for (const item of input.resolved.unmatched) {
      lines.push(failedLine(item.entry.lineNumber, item.entry.raw, item.reason));
    }
    lines.sort((left, right) => left.lineNumber - right.lineNumber);
  }

  const matchedCount = input.parsed.tooLong || tooManyNames ? 0 : input.resolved.matchedCount;
  const hasCardLines = input.parsed.entries.length > 0 || input.parsed.failed.length > 0;
  const violation = violationMessage({
    tooLong: input.parsed.tooLong,
    tooManyNames,
    hasCardLines,
    matchedCount,
  });
  return {
    lines,
    matchedCount,
    failureCount: lines.filter((line) => line.status === "failed").length,
    warning: violation ? "" : input.warning,
    violation,
  };
}

export function formatDeckListLine(
  card: DeckListPrintable,
  language: DeckListLanguage,
  count = 1,
): string {
  return `${count} ${printableName(card, language)}`;
}

export function formatDeckList(
  cards: readonly DeckListPrintable[],
  language: DeckListLanguage,
): string {
  const groups: { card: DeckListPrintable; count: number }[] = [];
  for (const card of cards) {
    const key = printKey(card, language);
    const found = groups.find((group) => printKey(group.card, language) === key);
    if (found) found.count += 1;
    else groups.push({ card, count: 1 });
  }
  return groups.map((group) => formatDeckListLine(group.card, language, group.count)).join("\n");
}

export interface PoolCardArt {
  oracleId: string;
  imageNormal: string | null;
  imageNormalBack: string | null;
}

export interface PoolHtmlCard extends DeckListPrintable {
  oracleId: string;
}

const ORACLE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const IMAGE_HOSTS = new Set(["cards.scryfall.io", "img.scryfall.com"]);

export function isPoolOracleId(value: string): boolean {
  return ORACLE_ID.test(value);
}

export function trustedScryfallImageUrl(value: string | null | undefined): string | null {
  if (!value || hasUnsafeImageChar(value)) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username !== "" || url.password !== "") return null;
  if (!IMAGE_HOSTS.has(url.hostname)) return null;
  if (/[<>"'\\]/.test(url.href)) return null;
  return url.href;
}

export function scryfallOraclePageUrl(oracleId: string): string | null {
  if (!isPoolOracleId(oracleId)) return null;
  return `https://scryfall.com/search?q=oracleid%3A${oracleId}`;
}

export function formatPoolHtml(
  cards: readonly PoolHtmlCard[],
  language: DeckListLanguage,
  art: readonly PoolCardArt[] = [],
): string {
  const images = new Map<string, PoolFaces>();
  for (const item of art) {
    if (!isPoolOracleId(item.oracleId)) continue;
    images.set(item.oracleId, {
      front: trustedScryfallImageUrl(item.imageNormal),
      back: trustedScryfallImageUrl(item.imageNormalBack),
    });
  }

  const title = language === "ja" ? "ドラフトプール" : "Draft pool";
  const note =
    language === "ja"
      ? "画像は Scryfall から読み込みます。カードデータと画像は Scryfall を使っています。"
      : "Images are loaded from Scryfall. Card data and images come from Scryfall.";
  const items = groupPool(cards)
    .map((group) => renderPoolItem(group, language, images.get(group.oracleId)))
    .join("\n");

  return `<!DOCTYPE html>
<html lang="${language === "ja" ? "ja" : "en"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https://cards.scryfall.io https://img.scryfall.com; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escapeHtml(title)}</title>
<style>
  body { margin: 0; padding: 1.25rem; color: #f4f4f5; background: #0e0e10; font-family: "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif; line-height: 1.5; }
  h1 { margin: 0; padding-bottom: 0.45rem; border-bottom: 2px solid #c81e2c; font-size: 1.45rem; letter-spacing: -0.03em; }
  .note { margin: 0.7rem 0 0; color: #a1a1aa; }
  ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 0.7rem; margin: 1rem 0 0; padding: 0; list-style: none; }
  li { margin: 0; padding: 0.55rem; background: #18181b; border: 1px solid #2e2e33; border-radius: 10px; }
  p { margin: 0.25rem 0; }
  img { display: block; width: 100%; height: auto; margin: 0.35rem 0; border-radius: 6px; }
  a { color: #ff9aa2; }
  footer { margin-top: 1.6rem; color: #a1a1aa; font-size: 0.75rem; }
  footer p { margin: 0.35rem 0; }
  @media (max-width: 640px) {
    body { padding: 1rem; }
    ul { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
<p class="note">${escapeHtml(note)}</p>
<ul>
${items}
</ul>
<footer>
<p>${escapeHtml(fanContentNotice)}</p>
<p><a href="${escapeHtml(fanContentPolicyUrl)}">Fan Content Policy</a></p>
<p><a href="${escapeHtml(scryfallUrl)}">Scryfall</a></p>
</footer>
</body>
</html>
`;
}

interface PoolFaces {
  front: string | null;
  back: string | null;
}

interface PoolGroup {
  oracleId: string;
  card: DeckListPrintable;
  count: number;
}

function groupPool(cards: readonly PoolHtmlCard[]): PoolGroup[] {
  const groups: PoolGroup[] = [];
  for (const card of cards) {
    const found = groups.find((group) => group.oracleId === card.oracleId);
    if (found) {
      found.count += 1;
      continue;
    }
    groups.push({ oracleId: card.oracleId, card, count: 1 });
  }
  return groups;
}

function renderPoolItem(
  group: PoolGroup,
  language: DeckListLanguage,
  art: PoolFaces | undefined,
): string {
  const name = printableName(group.card, language);
  const line = escapeHtml(formatDeckListLine(group.card, language, group.count));
  const page = scryfallOraclePageUrl(group.oracleId);
  const images = art ? imageTags(name, language, art) : "";
  const linkLabel = language === "ja" ? "Scryfallで開く" : "Open on Scryfall";
  const link = page
    ? `<a href="${escapeHtml(page)}" rel="noreferrer">${images}${escapeHtml(linkLabel)}</a>`
    : images;
  return `<li><p>${line}</p>${link}</li>`;
}

function imageTags(name: string, language: DeckListLanguage, art: PoolFaces): string {
  const tags: string[] = [];
  if (art.front) tags.push(imageTag(art.front, name));
  if (art.back) {
    const backName = language === "ja" ? `${name}（裏面）` : `${name} (back)`;
    tags.push(imageTag(art.back, backName));
  }
  return tags.join("");
}

function imageTag(src: string, alt: string): string {
  return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" referrerpolicy="no-referrer">`;
}

function hasUnsafeImageChar(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x1f || code === 0x7f || char.trim() !== char) return true;
    if (char === "<" || char === ">" || char === '"' || char === "'" || char === "\\") return true;
  }
  return false;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeLine(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[\u3000\u00a0]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function headerSection(line: string): HeaderKind | null {
  const token = line
    .replace(/\s*:\s*$/, "")
    .trim()
    .toLowerCase();
  return HEADER_SECTIONS[token] ?? null;
}

function parseEntry(
  line: string,
):
  | { ok: true; entry: Omit<ParsedDeckEntry, "lineNumber" | "raw"> }
  | { ok: false; reason: DeckListFailureReason } {
  const stripped = stripDecorations(line);
  if (!stripped || /^\d+$/.test(stripped)) return { ok: false, reason: "unparsed" };

  let count = 1;
  let body = stripped;
  const counted = stripped.match(/^(\d+)\s*[xX×]\s*(\S.*)$/) ?? stripped.match(/^(\d+)\s+(\S.*)$/);
  if (counted?.[1] && counted[2] && counted[1].length < 4) {
    const value = Number(counted[1]);
    if (value === 0) return { ok: false, reason: "bad_count" };
    if (value > DECK_LIST_MAX_COPIES) return { ok: false, reason: "too_many_copies" };
    count = value;
    body = counted[2];
  }

  const name = cardName(body).replace(/\s+/g, " ").trim();
  if (!name) return { ok: false, reason: "unparsed" };
  if (codePointLength(name) > MAX_CARD_NAME_LENGTH) return { ok: false, reason: "name_too_long" };
  return { ok: true, entry: { count, name } };
}

function stripDecorations(line: string): string {
  let text = line.replace(/^(?:sb|sideboard)\s*:\s*/i, "").trim();
  for (let guard = 0; guard < 5; guard += 1) {
    const next = text
      .replace(/\s*\*[^*]{1,16}\*\s*$/i, "")
      .replace(/\s*\[[a-z][a-z0-9 -]{0,24}\]\s*$/i, "")
      .trim();
    if (next === text) break;
    text = next;
  }
  return text;
}

// 括弧内のセット略号と、続くコレクター番号はカード名に含めない。
function cardName(body: string): string {
  const mtgo = body.match(/^\[([A-Za-z0-9]{3,5})(?:#([A-Za-z0-9-]{1,8}))?\]\s+(\S.*)$/);
  if (mtgo?.[3] && (!mtgo[2] || COLLECTOR_NUMBER.test(mtgo[2]))) return mtgo[3].trim();

  const arena = body.match(/^(.*\S)\s+\(([A-Za-z0-9]{3,5})\)(?:\s+(\S+))?\s*$/);
  if (arena?.[1] && (!arena[3] || COLLECTOR_NUMBER.test(arena[3]))) return arena[1].trim();

  return body.trim();
}

function dedupeCards(cards: readonly DeckListCard[]): DeckListCard[] {
  const map = new Map<string, DeckListCard>();
  for (const card of cards) {
    if (!map.has(card.oracleId)) map.set(card.oracleId, card);
  }
  return [...map.values()];
}

// 同名が複数あるときは、カード名全体を優先する。それでも複数なら収録日が新しい方を使う。
function chooseCard(cards: readonly DeckListCard[], name: string): DeckListCard {
  const full = cards.filter((card) => isFullName(card, name));
  return pickNewest(full.length > 0 ? full : cards);
}

function isFullName(card: DeckListCard, query: string): boolean {
  const normalized = normalizeForSearch(query);
  if (normalizeForSearch(card.nameEn) === normalized) return true;
  return card.nameJa != null && normalizeForSearch(card.nameJa) === normalized;
}

function pickNewest(cards: readonly DeckListCard[]): DeckListCard {
  const first = cards[0];
  if (!first) throw new Error("candidates");
  let chosen = first;
  for (const card of cards.slice(1)) {
    if (preferCard(card, chosen)) chosen = card;
  }
  return chosen;
}

function preferCard(card: DeckListCard, current: DeckListCard): boolean {
  if (card.releasedAt !== current.releasedAt) return card.releasedAt > current.releasedAt;
  return card.oracleId < current.oracleId;
}

function failedLine(
  lineNumber: number,
  raw: string,
  reason: DeckListFailureReason,
): DeckListPreviewLine {
  const source = raw.trim() || "（空）";
  return {
    key: `f-${lineNumber}`,
    lineNumber,
    status: "failed",
    summary: `${source} — ${deckListFailureText(reason)}`,
  };
}

function violationMessage(input: {
  tooLong: boolean;
  tooManyNames: boolean;
  hasCardLines: boolean;
  matchedCount: number;
}): string {
  if (input.tooLong) return `一覧が長すぎます。${DECK_LIST_MAX_LINES}行までにしてください。`;
  if (input.tooManyNames) {
    return `一度に読み取れるカード名は${DECK_LIST_MAX_LOOKUP}種類までです。`;
  }
  if (!input.hasCardLines) return "カードの行がありません。";
  if (input.matchedCount === 0) return "一致したカードがないため、パックに入れられません。";
  if (input.matchedCount > DECK_LIST_MAX_CARDS) {
    return `一度に入れられるのは${DECK_LIST_MAX_CARDS}枚までです。`;
  }
  return "";
}

function printableName(card: DeckListPrintable, language: DeckListLanguage): string {
  if (language === "ja") {
    const nameJa = card.nameJa?.trim();
    if (nameJa) return nameJa;
  }
  return card.nameEn.trim();
}

function printKey(card: DeckListPrintable, language: DeckListLanguage): string {
  return [printableName(card, language), card.nameEn.trim()].join("\0");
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
