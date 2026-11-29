// 部屋ごとの秘密。平文は本人のブラウザだけが持ち、サーバは SHA-256 だけを残す。

const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export function isRoomToken(value: string): boolean {
  return value.length === 64 && TOKEN_PATTERN.test(value);
}

export function isTokenHash(value: string): boolean {
  return isRoomToken(value);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function tokenHashesEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return diff === 0;
}
