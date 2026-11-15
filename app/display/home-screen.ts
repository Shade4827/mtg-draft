import type { CardMetaResponse, CardSearchResponse, CardSummary } from "#shared/cards";

export interface HomeScreenProps {
  displayName: string;
  creating: boolean;
  createError: string;
  query: string;
  cards: CardSummary[];
  searching: boolean;
  searchError: boolean;
  reason: CardSearchResponse["reason"] | null;
  meta: CardMetaResponse | null;
  metaError: boolean;
}

export function createErrorText(error: unknown): string {
  const code =
    error &&
    typeof error === "object" &&
    "statusMessage" in error &&
    typeof error.statusMessage === "string"
      ? error.statusMessage
      : "";
  if (code === "invalid_name") return "表示名は1文字以上40文字以内にしてください。";
  if (code === "rooms_unavailable") {
    return "ルームに接続できません。ローカルでは vp run preview を使ってください。";
  }
  return "ルームを作成できませんでした。";
}

export function formatUpdated(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
