import type { H3Event } from "h3";

interface D1Result<T> {
  results?: T[];
}

interface D1Prepared {
  bind(...values: unknown[]): D1Prepared;
  all<T>(): Promise<D1Result<T>>;
  first<T>(): Promise<T | null>;
}

interface CardDatabase {
  prepare(sql: string): D1Prepared;
}

export function useCardDb(event: H3Event): CardDatabase {
  const env = event.context.cloudflare?.env as { DB?: CardDatabase } | undefined;
  const db = env?.DB;
  if (!db) {
    throw createError({ statusCode: 503, statusMessage: "database_unavailable" });
  }
  return db;
}

export function parseColors(value: unknown): string[] {
  if (typeof value !== "string" || value.length === 0) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

export function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}
