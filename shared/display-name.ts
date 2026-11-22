// 退出したあとに、同じ表示名で部屋へ戻す。

const nameKey = (roomId: string) => `mtg-draft:display-name:${roomId}`;
const rejoinKey = (roomId: string) => `mtg-draft:rejoin:${roomId}`;

export function saveDisplayName(roomId: string, displayName: string): void {
  if (typeof sessionStorage === "undefined") return;
  sessionStorage.setItem(nameKey(roomId), displayName);
}

export function loadDisplayName(roomId: string): string {
  if (typeof sessionStorage === "undefined") return "";
  return sessionStorage.getItem(nameKey(roomId)) ?? "";
}

export function saveRejoinName(roomId: string, displayName: string): void {
  if (typeof sessionStorage === "undefined") return;
  sessionStorage.setItem(rejoinKey(roomId), displayName);
}

export function takeRejoinName(roomId: string): string {
  if (typeof sessionStorage === "undefined") return "";
  const name = sessionStorage.getItem(rejoinKey(roomId)) ?? "";
  if (name) sessionStorage.removeItem(rejoinKey(roomId));
  return name;
}
