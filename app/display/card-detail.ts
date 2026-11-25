// ピック中のカード詳細。画像は文字が読める Scryfall の normal 以上だけを使う。

import type { CardDetail } from "#shared/cards";
import { CARD_DETAIL_MAX_IDS } from "#shared/card-detail-query";
import { isPoolOracleId, trustedScryfallImageUrl } from "#shared/deck-list";
import { cardLabel } from "./draft-board-display";

export type CardDetailStatus = "loading" | "ready" | "missing" | "error";

export interface OpenCardDetail {
  cardId: string;
  status: CardDetailStatus;
  detail: CardDetail | null;
}

export interface CardDetailFace {
  key: "front" | "back";
  src: string;
  alt: string;
  label: string;
}

export interface CardDetailField {
  label: string;
  value: string;
}

export interface CardDetailModel {
  title: string;
  message: string;
  tone: "error" | "muted" | "none";
  faces: CardDetailFace[];
  fields: CardDetailField[];
}

export interface DetailCacheUpdate {
  oracleId: string;
  card: CardDetail | null;
}

export const cardDetailLoadingMessage = "読み込んでいます…";
export const cardDetailErrorMessage = "詳細を読み込めません。";
export const cardDetailMissingMessage = "カードデータがありません。";

const READABLE_IMAGE = /\/(?:normal|large|png)\//;

const COLOR_NAMES: Record<string, string> = {
  W: "白",
  U: "青",
  B: "黒",
  R: "赤",
  G: "緑",
};

const RARITY_NAMES: Record<string, string> = {
  common: "コモン",
  uncommon: "アンコモン",
  rare: "レア",
  mythic: "神話レア",
  special: "特別",
  bonus: "ボーナス",
};

export function detailButtonLabel(card: { nameEn: string; nameJa: string | null }): string {
  return `${cardLabel(card)}の詳細`;
}

export function readableCardImageUrl(value: string | null | undefined): string | null {
  const trusted = trustedScryfallImageUrl(value);
  if (!trusted) return null;
  return READABLE_IMAGE.test(new URL(trusted).pathname) ? trusted : null;
}

export function detailRequestIds(
  oracleIds: readonly string[],
  openedOracleId: string,
  cached: ReadonlySet<string>,
  limit = CARD_DETAIL_MAX_IDS,
): string[] {
  const cap = Math.max(0, Math.floor(limit));
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const id of [openedOracleId, ...oracleIds]) {
    if (ids.length >= cap) break;
    if (!isPoolOracleId(id) || cached.has(id) || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export function detailCacheUpdates(
  requestedIds: readonly string[],
  cards: readonly CardDetail[],
): DetailCacheUpdate[] {
  const found = new Map<string, CardDetail>();
  for (const card of cards) {
    if (!card || !isPoolOracleId(card.oracleId) || found.has(card.oracleId)) continue;
    found.set(card.oracleId, card);
  }

  const updates: DetailCacheUpdate[] = [];
  const seen = new Set<string>();
  for (const id of requestedIds) {
    if (!isPoolOracleId(id) || seen.has(id)) continue;
    seen.add(id);
    updates.push({ oracleId: id, card: found.get(id) ?? null });
  }
  return updates;
}

export function cardDetailModel(
  card: { nameEn: string; nameJa: string | null },
  open: { status: CardDetailStatus; detail: CardDetail | null },
): CardDetailModel {
  const title = cardLabel(card);
  if (open.status === "loading") {
    return { title, message: cardDetailLoadingMessage, tone: "muted", faces: [], fields: [] };
  }
  if (open.status === "error") {
    return { title, message: cardDetailErrorMessage, tone: "error", faces: [], fields: [] };
  }
  if (open.status === "missing" || !open.detail) {
    return { title, message: cardDetailMissingMessage, tone: "muted", faces: [], fields: [] };
  }

  return {
    title,
    message: "",
    tone: "none",
    faces: detailFaces(title, open.detail),
    fields: detailFields(open.detail),
  };
}

function detailFaces(title: string, detail: CardDetail): CardDetailFace[] {
  const front = readableCardImageUrl(detail.imageNormal);
  const back = readableCardImageUrl(detail.imageNormalBack);
  const faces: CardDetailFace[] = [];
  if (front) {
    faces.push({ key: "front", src: front, alt: title, label: back ? "表面" : "" });
  }
  if (back) {
    faces.push({ key: "back", src: back, alt: `${title}（裏面）`, label: "裏面" });
  }
  return faces;
}

function detailFields(detail: CardDetail): CardDetailField[] {
  const fields: CardDetailField[] = [];
  const typeLine = detail.typeLine.trim();
  if (typeLine) fields.push({ label: "タイプ", value: typeLine });

  const manaCost = detail.manaCost?.trim() ?? "";
  if (manaCost) fields.push({ label: "マナコスト", value: manaCost });

  fields.push({ label: "色", value: colorLabel(detail.colors) });

  const rarity = rarityLabel(detail.rarity);
  if (rarity) fields.push({ label: "レアリティ", value: rarity });

  const set = setLabel(detail.setName, detail.setCode);
  if (set) fields.push({ label: "セット", value: set });
  return fields;
}

function colorLabel(colors: readonly string[]): string {
  if (colors.length === 0) return "無色";
  return colors.map((color) => COLOR_NAMES[color] ?? color).join("・");
}

function rarityLabel(rarity: string): string {
  const value = rarity.trim();
  if (!value) return "";
  return RARITY_NAMES[value.toLowerCase()] ?? value;
}

function setLabel(setName: string, setCode: string): string {
  const name = setName.trim();
  const code = setCode.trim().toUpperCase();
  if (name && code) return `${name}（${code}）`;
  return name || code;
}
