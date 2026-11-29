import { isParticipantId } from "./draft-room";
import { isRoomToken } from "./room-token";

const STORAGE_KEY = "mtg-draft:participant-id";
const tokenKey = (roomId: string) => `mtg-draft:room-token:${roomId}`;

// ログインはしない。ブラウザに保存した ID で同じ参加者とみなす。
export function loadParticipantId(): string {
  if (typeof localStorage === "undefined") return "";
  const existing = localStorage.getItem(STORAGE_KEY);
  if (existing && isParticipantId(existing)) return existing;
  const created = crypto.randomUUID();
  localStorage.setItem(STORAGE_KEY, created);
  return created;
}

export function loadRoomToken(roomId: string): string {
  if (typeof localStorage === "undefined") return "";
  const value = localStorage.getItem(tokenKey(roomId)) ?? "";
  return isRoomToken(value) ? value : "";
}

export function saveRoomToken(roomId: string, token: string): void {
  if (typeof localStorage === "undefined" || !isRoomToken(token)) return;
  localStorage.setItem(tokenKey(roomId), token);
}
