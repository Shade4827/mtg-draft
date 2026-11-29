import { readFileSync } from "node:fs";
import { parse } from "jsonc-parser";
import { describe, expect, it } from "vite-plus/test";
import {
  API_RATE_LIMIT,
  API_RATE_LIMIT_BINDING,
  API_RATE_LIMIT_NAMESPACE,
  API_RATE_PERIOD,
  DECK_LIST_RATE_DELTA,
  POOL_ART_RATE_DELTA,
  ROOM_RATE_LIMIT,
  ROOM_RATE_LIMIT_BINDING,
  ROOM_RATE_LIMIT_NAMESPACE,
  ROOM_RATE_PERIOD,
  allowMissingRateLimit,
  isAllowedApiOrigin,
  originDenial,
  rateLimitKey,
  rateLimitRule,
} from "../shared/api-guard";
import { site } from "../shared/site";

interface RateLimitConfig {
  name?: string;
  namespace_id?: string;
  simple?: { limit?: number; period?: number };
}

describe("API の Origin", () => {
  it("本番、ローカル、workers.dev を通し、他サイトは拒否する", () => {
    expect(isAllowedApiOrigin(undefined)).toBe(true);
    expect(isAllowedApiOrigin(null)).toBe(true);
    expect(isAllowedApiOrigin("")).toBe(true);
    expect(isAllowedApiOrigin(site.url)).toBe(true);
    expect(isAllowedApiOrigin("http://localhost:3000")).toBe(true);
    expect(isAllowedApiOrigin("http://127.0.0.1:8787")).toBe(true);
    expect(isAllowedApiOrigin("http://[::1]:3000")).toBe(true);
    expect(isAllowedApiOrigin("https://mtg-draft.example.workers.dev")).toBe(true);
    expect(isAllowedApiOrigin("https://branch-mtg-draft.example.workers.dev")).toBe(true);
    expect(isAllowedApiOrigin("https://evil.example")).toBe(false);
    expect(isAllowedApiOrigin("https://draft.shade4827.net.evil.example")).toBe(false);
    expect(isAllowedApiOrigin("https://notworkers.dev")).toBe(false);
    expect(isAllowedApiOrigin("http://mtg-draft.example.workers.dev")).toBe(false);
    expect(isAllowedApiOrigin("null")).toBe(false);
    expect(isAllowedApiOrigin(`${site.url}/room`)).toBe(false);
  });

  it("POST /api だけを見て、cross-site を拒否する", () => {
    expect(originDenial("GET", "/api/cards/search", { origin: "https://evil.example" })).toBeNull();
    expect(originDenial("POST", "/api/rooms", { origin: site.url })).toBeNull();
    expect(originDenial("POST", "/api/cards/deck-list", {})).toBeNull();
    expect(originDenial("POST", "/api/rooms", { origin: "https://evil.example" })).toEqual({
      statusCode: 403,
      statusMessage: "forbidden_origin",
    });
    expect(
      originDenial("POST", "/api/cards/pool-art", {
        origin: site.url,
        secFetchSite: "cross-site",
      }),
    ).toEqual({ statusCode: 403, statusMessage: "forbidden_origin" });
    expect(originDenial("POST", "/rooms/abc/ws", { origin: "https://evil.example" })).toBeNull();
  });
});

describe("API の回数", () => {
  it("部屋の作成は別の枠で、照合は重く数える", () => {
    expect(rateLimitRule("GET", "/api/cards/search")).toEqual({
      binding: API_RATE_LIMIT_BINDING,
      delta: 1,
    });
    expect(rateLimitRule("GET", "/api/health")).toEqual({
      binding: API_RATE_LIMIT_BINDING,
      delta: 1,
    });
    expect(rateLimitRule("POST", "/api/cards/deck-list")).toEqual({
      binding: API_RATE_LIMIT_BINDING,
      delta: DECK_LIST_RATE_DELTA,
    });
    expect(rateLimitRule("POST", "/api/cards/pool-art/")).toEqual({
      binding: API_RATE_LIMIT_BINDING,
      delta: POOL_ART_RATE_DELTA,
    });
    expect(rateLimitRule("POST", "/api/rooms")).toEqual({
      binding: ROOM_RATE_LIMIT_BINDING,
      delta: 1,
    });
    expect(rateLimitRule("GET", "/")).toBeNull();
  });

  it("接続元は CF-Connecting-IP だけを使い、ローカル以外はバインディングを必須にする", () => {
    expect(rateLimitKey(" 203.0.113.5 ")).toBe("203.0.113.5");
    expect(rateLimitKey("")).toBe("unknown");
    expect(rateLimitKey(undefined)).toBe("unknown");
    expect(allowMissingRateLimit("localhost:3000")).toBe(true);
    expect(allowMissingRateLimit("127.0.0.1:8787")).toBe(true);
    expect(allowMissingRateLimit("[::1]:3000")).toBe(true);
    expect(allowMissingRateLimit("draft.shade4827.net")).toBe(false);
    expect(allowMissingRateLimit("mtg-draft.example.workers.dev")).toBe(false);
  });

  it("wrangler.jsonc の ratelimits と上限が一致する", () => {
    const config = parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"), [], {
      allowTrailingComma: true,
    }) as {
      ratelimits?: RateLimitConfig[];
      previews?: { ratelimits?: RateLimitConfig[] };
    };
    const expected = [
      {
        name: API_RATE_LIMIT_BINDING,
        namespace_id: API_RATE_LIMIT_NAMESPACE,
        simple: { limit: API_RATE_LIMIT, period: API_RATE_PERIOD },
      },
      {
        name: ROOM_RATE_LIMIT_BINDING,
        namespace_id: ROOM_RATE_LIMIT_NAMESPACE,
        simple: { limit: ROOM_RATE_LIMIT, period: ROOM_RATE_PERIOD },
      },
    ];
    expect(config.ratelimits).toEqual(expected);
    expect(config.previews?.ratelimits).toEqual(expected);
  });
});
