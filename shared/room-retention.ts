// 仕様の期間ではない。放置した卓が保存量を占有し続けないための実装値。
// 再接続では延ばさない。docs/draft-room.md の「実装で置いたこと」と同じ値。

import type { DraftStep } from "./draft-progress";
import type { Phase } from "./draft-room";

export const SCHEMA_VERSION = 1;

// 経過時間であり、暦の日付ではない。
export const LOBBY_RETENTION_MS = 24 * 60 * 60 * 1000;
export const ACTIVE_DRAFT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export const COMPLETE_RETENTION_MS = 48 * 60 * 60 * 1000;

export function retentionMs(phase: Phase, step: DraftStep | null): number {
  if (phase !== "started") return LOBBY_RETENTION_MS;
  if (step === "complete") return COMPLETE_RETENTION_MS;
  return ACTIVE_DRAFT_RETENTION_MS;
}
