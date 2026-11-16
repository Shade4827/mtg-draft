// MTG Arena と Moxfield のデッキリスト。
// 枚数、カード名、セット略号、コレクター番号を読み、同じ形の行を書き出せる。

import { MAX_CARD_NAME_LENGTH } from "./draft-progress";
import { normalizeForSearch } from "./search-text";

export const DECK_LIST_MAX_LINES = 400;
export const DECK_LIST_MAX_COPIES = 99;
export const DECK_LIST_MAX_CARDS = 500;
export const DECK_LIST_MAX_LOOKUP = 400;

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
  setCode: string;
  setName: string;
  releasedAt: string;
  collectorNumber?: string | null;
}

export interface DeckListPrintable {
  nameEn: string;
  nameJa: string | null;
  setCode?: string | null;
  collectorNumber?: string | null;
}

export interface ParsedDeckEntry {
  lineNumber: number;
  raw: string;
  count: number;
  name: string;
  setCode: string | null;
  collectorNumber: string | null;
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
  ambiguous: boolean;
  note: string;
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
  note: string;
}

export interface DeckListPreview {
  lines: DeckListPreviewLine[];
  matchedCount: number;
  failureCount: number;
  warning: string;
  violation: string;
}

type HeaderKind = "cards" | "about";
type MatchReason = "set" | "number" | "name" | "released";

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

export function deckListLookupNames(entries: readonly ParsedDeckEntry[]): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const entry of entries) {
    const key = normalizeForSearch(entry.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    names.push(entry.name);
  }
  return names;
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
    const chosen = chooseCard(hits, entry);
    const others = hits.filter((card) => card.oracleId !== chosen.card.oracleId);
    matched.push({
      entry,
      card: chosen.card,
      ambiguous: others.length > 0,
      note: others.length > 0 ? ambiguityNote(chosen.reason, chosen.card, others) : "",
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

export function deckListCardLabel(card: {
  nameEn: string;
  nameJa: string | null;
  setCode: string;
}): string {
  const name = card.nameJa ? `${card.nameJa}（${card.nameEn}）` : card.nameEn;
  const setCode = card.setCode.trim();
  return setCode ? `${name} / ${setCode.toUpperCase()}` : name;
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
  const lines: DeckListPreviewLine[] = [];
  if (!input.parsed.tooLong) {
    for (const failed of input.parsed.failed) {
      lines.push(failedLine(failed.lineNumber, failed.raw, failed.reason));
    }
    for (const item of input.resolved.matched) {
      lines.push({
        key: `m-${item.entry.lineNumber}`,
        lineNumber: item.entry.lineNumber,
        status: "matched",
        summary: `${item.entry.count} × ${deckListCardLabel(item.card)}`,
        note: item.note,
      });
    }
    for (const item of input.resolved.unmatched) {
      lines.push(failedLine(item.entry.lineNumber, item.entry.raw, item.reason));
    }
    lines.sort((left, right) => left.lineNumber - right.lineNumber);
  }

  const matchedCount = input.parsed.tooLong ? 0 : input.resolved.matchedCount;
  const hasCardLines = input.parsed.entries.length > 0 || input.parsed.failed.length > 0;
  const violation = violationMessage({
    tooLong: input.parsed.tooLong,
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
  const name = printableName(card, language);
  const setCode = card.setCode?.trim();
  const collectorNumber = card.collectorNumber?.trim();
  let line = `${count} ${name}`;
  if (setCode) {
    line += ` (${setCode.toUpperCase()})`;
    if (collectorNumber) line += ` ${collectorNumber}`;
  }
  return line;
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

  const printing = splitPrinting(body);
  const name = printing.name.replace(/\s+/g, " ").trim();
  if (!name) return { ok: false, reason: "unparsed" };
  if (codePointLength(name) > MAX_CARD_NAME_LENGTH) return { ok: false, reason: "name_too_long" };
  return {
    ok: true,
    entry: {
      count,
      name,
      setCode: printing.setCode,
      collectorNumber: printing.collectorNumber,
    },
  };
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

function splitPrinting(body: string): {
  name: string;
  setCode: string | null;
  collectorNumber: string | null;
} {
  const mtgo = body.match(/^\[([A-Za-z0-9]{3,5})(?:#([A-Za-z0-9-]{1,8}))?\]\s+(\S.*)$/);
  if (mtgo?.[1] && mtgo[3] && (!mtgo[2] || COLLECTOR_NUMBER.test(mtgo[2]))) {
    return {
      name: mtgo[3].trim(),
      setCode: mtgo[1].toUpperCase(),
      collectorNumber: mtgo[2] ?? null,
    };
  }

  const arena = body.match(/^(.*\S)\s+\(([A-Za-z0-9]{3,5})\)(?:\s+(\S+))?\s*$/);
  if (arena?.[1] && arena[2] && (!arena[3] || COLLECTOR_NUMBER.test(arena[3]))) {
    return {
      name: arena[1].trim(),
      setCode: arena[2].toUpperCase(),
      collectorNumber: arena[3] ?? null,
    };
  }

  return { name: body.trim(), setCode: null, collectorNumber: null };
}

function dedupeCards(cards: readonly DeckListCard[]): DeckListCard[] {
  const map = new Map<string, DeckListCard>();
  for (const card of cards) {
    const current = map.get(card.oracleId);
    if (!current) {
      map.set(card.oracleId, card);
      continue;
    }
    if (!current.collectorNumber && card.collectorNumber) {
      map.set(card.oracleId, { ...current, collectorNumber: card.collectorNumber });
    }
  }
  return [...map.values()];
}

function chooseCard(
  cards: readonly DeckListCard[],
  entry: ParsedDeckEntry,
): { card: DeckListCard; reason: MatchReason } {
  const byPrinting = narrowByPrinting(cards, entry);
  if (byPrinting) return byPrinting;

  const full = cards.filter((card) => isFullName(card, entry.name));
  const pool = full.length > 0 ? full : cards;
  const card = pickNewest(pool);
  if (full.length === 1 && cards.length > 1) return { card, reason: "name" };
  return { card, reason: "released" };
}

// カードデータは1枚につき1つの印刷だけを持つ。セットが無くても名前が一致すれば採用する。
function narrowByPrinting(
  cards: readonly DeckListCard[],
  entry: ParsedDeckEntry,
): { card: DeckListCard; reason: MatchReason } | null {
  const setCode = entry.setCode;
  if (!setCode) return null;
  const bySet = cards.filter((card) => sameToken(card.setCode, setCode));
  if (bySet.length === 0) return null;

  const collectorNumber = entry.collectorNumber;
  if (collectorNumber) {
    const byNumber = bySet.filter(
      (card) => card.collectorNumber && sameToken(card.collectorNumber, collectorNumber),
    );
    const numbered = pickIfAny(byNumber);
    if (numbered) return { card: numbered, reason: "number" };
  }
  return { card: pickNewest(bySet), reason: "set" };
}

function pickIfAny(cards: readonly DeckListCard[]): DeckListCard | null {
  if (cards.length === 0) return null;
  return pickNewest(cards);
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

function sameToken(left: string, right: string): boolean {
  return (
    left.normalize("NFKC").trim().toLowerCase() === right.normalize("NFKC").trim().toLowerCase()
  );
}

function ambiguityNote(
  reason: MatchReason,
  chosen: DeckListCard,
  others: readonly DeckListCard[],
): string {
  const why =
    reason === "number"
      ? `コレクター番号 ${chosen.collectorNumber ?? ""} のカードを使います。`
      : reason === "set"
        ? `セット ${chosen.setCode.toUpperCase()} のカードを使います。`
        : reason === "name"
          ? "カード名全体が一致したものを使います。"
          : "収録日が新しいものを使います。";
  const shown = others.slice(0, 3).map((card) => deckListCardLabel(card));
  const rest = others.length > 3 ? ` ほか${others.length - 3}件` : "";
  return `同名が複数あります。${why}ほか: ${shown.join("、")}${rest}`;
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
    note: "",
  };
}

function violationMessage(input: {
  tooLong: boolean;
  hasCardLines: boolean;
  matchedCount: number;
}): string {
  if (input.tooLong) return `一覧が長すぎます。${DECK_LIST_MAX_LINES}行までにしてください。`;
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
  return [
    printableName(card, language),
    card.nameEn.trim(),
    card.setCode?.trim().toUpperCase() ?? "",
    card.collectorNumber?.trim() ?? "",
  ].join("\0");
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
