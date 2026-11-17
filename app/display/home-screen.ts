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

export function createErrorText(error: unknown): string {
  const code =
    error &&
    typeof error === "object" &&
    "statusMessage" in error &&
    typeof error.statusMessage === "string"
      ? error.statusMessage
      : "";
  if (code === "invalid_name") return roomErrorMessage("invalid_name");
  if (code === "rooms_unavailable")
    return "ルームを作成できません。時間をおいて再度試してください。";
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
