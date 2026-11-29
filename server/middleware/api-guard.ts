// /api の回数と、POST の Origin を見る。

import type { H3Event } from "h3";
import {
  allowMissingRateLimit,
  originDenial,
  rateLimitKey,
  rateLimitRule,
  type RateLimitRule,
} from "#shared/api-guard";

interface RateLimitBinding {
  limit(options: { key: string; delta?: number }): Promise<{ success: boolean }>;
}

export default defineEventHandler(async (event) => {
  const path = getRequestURL(event).pathname;
  const method = event.method;
  const denied = originDenial(method, path, {
    origin: getRequestHeader(event, "origin"),
    secFetchSite: getRequestHeader(event, "sec-fetch-site"),
  });
  if (denied) throw createError(denied);

  const rule = rateLimitRule(method, path);
  if (!rule) return;
  await enforceRateLimit(event, rule);
});

async function enforceRateLimit(event: H3Event, rule: RateLimitRule): Promise<void> {
  const env = event.context.cloudflare?.env as
    | Partial<Record<RateLimitRule["binding"], RateLimitBinding>>
    | undefined;
  const limiter = env?.[rule.binding];
  const local = allowMissingRateLimit(getRequestHeader(event, "host"));
  if (!limiter || typeof limiter.limit !== "function") {
    if (local) return;
    throw createError({ statusCode: 503, statusMessage: "rate_limit_unavailable" });
  }

  try {
    const result = await limiter.limit({
      key: rateLimitKey(getRequestHeader(event, "cf-connecting-ip")),
      delta: rule.delta,
    });
    if (result.success !== true) {
      throw createError({ statusCode: 429, statusMessage: "rate_limited" });
    }
  } catch (error) {
    if (isHttpError(error)) throw error;
    console.error("rate limit check failed", error);
    if (local) return;
    throw createError({ statusCode: 503, statusMessage: "rate_limit_unavailable" });
  }
}

function isHttpError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "statusCode" in error;
}
