// /api の回数と、POST の Origin。
// 回数の上限は wrangler.jsonc の ratelimits と揃える。

import { site } from "./site";

export const API_RATE_LIMIT_BINDING = "API_RATE_LIMIT";
export const ROOM_RATE_LIMIT_BINDING = "ROOM_RATE_LIMIT";
export const API_RATE_LIMIT_NAMESPACE = "51001";
export const ROOM_RATE_LIMIT_NAMESPACE = "51002";

// 60 秒あたりの回数。ロケーションごとの概算で、4〜8 人の検索に足りる数。
export const API_RATE_LIMIT = 240;
export const API_RATE_PERIOD = 60;
// 部屋の作成は Durable Object を作るので、検索より小さくする。
export const ROOM_RATE_LIMIT = 4;
export const ROOM_RATE_PERIOD = 60;

// 重い照合は 1 リクエストを複数回分として数える。
export const DECK_LIST_RATE_DELTA = 4;
export const POOL_ART_RATE_DELTA = 2;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export interface RateLimitRule {
  binding: typeof API_RATE_LIMIT_BINDING | typeof ROOM_RATE_LIMIT_BINDING;
  delta: number;
}

export interface ApiGuardDenial {
  statusCode: 403 | 429 | 503;
  statusMessage: "forbidden_origin" | "rate_limited" | "rate_limit_unavailable";
}

export function normalizeApiPath(path: string): string {
  const withoutQuery = path.split("?")[0] ?? path;
  if (withoutQuery.length > 1 && withoutQuery.endsWith("/")) return withoutQuery.slice(0, -1);
  return withoutQuery;
}

export function rateLimitRule(method: string, path: string): RateLimitRule | null {
  const normalized = normalizeApiPath(path);
  if (normalized !== "/api" && !normalized.startsWith("/api/")) return null;
  if (method.toUpperCase() === "POST" && isRoomPath(normalized)) {
    return { binding: ROOM_RATE_LIMIT_BINDING, delta: 1 };
  }
  return { binding: API_RATE_LIMIT_BINDING, delta: apiDelta(normalized) };
}

export function originDenial(
  method: string,
  path: string,
  headers: { origin?: string | null; secFetchSite?: string | null },
): ApiGuardDenial | null {
  const normalized = normalizeApiPath(path);
  if (method.toUpperCase() !== "POST") return null;
  if (normalized !== "/api" && !normalized.startsWith("/api/")) return null;
  if ((headers.secFetchSite ?? "").trim().toLowerCase() === "cross-site") {
    return { statusCode: 403, statusMessage: "forbidden_origin" };
  }
  if (!isAllowedApiOrigin(headers.origin)) {
    return { statusCode: 403, statusMessage: "forbidden_origin" };
  }
  return null;
}

// Origin が無いリクエストはブラウザ以外（curl など）なので通す。
export function isAllowedApiOrigin(origin: string | null | undefined): boolean {
  if (origin == null || origin === "") return true;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.origin.toLowerCase() !== origin.toLowerCase()) return false;
  if (url.username !== "" || url.password !== "") return false;
  if (url.origin === site.url) return true;
  if (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname)) return true;
  if (url.protocol === "https:" && isWorkersDevHost(url.hostname)) return true;
  return false;
}

// バインディングが無いとき、ローカルだけ通す。本番とプレビューは拒否する。
export function allowMissingRateLimit(hostHeader: string | null | undefined): boolean {
  return LOCAL_HOSTS.has(hostnameOf(hostHeader));
}

export function rateLimitKey(connectingIp: string | null | undefined): string {
  const trimmed = connectingIp?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : "unknown";
}

function apiDelta(path: string): number {
  if (path === "/api/cards/deck-list") return DECK_LIST_RATE_DELTA;
  if (path === "/api/cards/pool-art") return POOL_ART_RATE_DELTA;
  return 1;
}

function isRoomPath(path: string): boolean {
  return path === "/api/rooms" || path.startsWith("/api/rooms/");
}

function isWorkersDevHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "workers.dev" || host.endsWith(".workers.dev");
}

function hostnameOf(hostHeader: string | null | undefined): string {
  const host = (hostHeader ?? "").trim().toLowerCase();
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    return end === -1 ? host : host.slice(0, end + 1);
  }
  return host.split(":")[0] ?? "";
}
