import { isParticipantId } from "./draft-room";

const STORAGE_KEY = "mtg-draft:participant-id";

// ログインはしない。ブラウザに保存した ID で同じ参加者とみなす。
export function loadParticipantId(): string {
  if (typeof localStorage === "undefined") return "";
  const existing = localStorage.getItem(STORAGE_KEY);
  if (existing && isParticipantId(existing)) return existing;
  const created = crypto.randomUUID();
  localStorage.setItem(STORAGE_KEY, created);
  return created;
}
