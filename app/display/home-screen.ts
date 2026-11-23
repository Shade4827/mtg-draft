import type { CardMetaResponse } from "#shared/cards";
import { roomErrorMessage } from "#shared/room-connection";

export interface HomeScreenProps {
  displayName: string;
  creating: boolean;
  createError: string;
  meta: CardMetaResponse | null;
  metaError: boolean;
  helpOpen?: boolean;
}

export const createRoomError = "部屋を作れませんでした。";
export const cardDataError = "カードデータを読み込めません。";

export function createErrorText(error: unknown): string {
  const code =
    error &&
    typeof error === "object" &&
    "statusMessage" in error &&
    typeof error.statusMessage === "string"
      ? error.statusMessage
      : "";
  if (code === "invalid_name") return roomErrorMessage("invalid_name");
  return createRoomError;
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
