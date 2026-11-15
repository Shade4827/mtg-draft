// 放置した卓が保存量を占有し続けないための期間。ユーザーが 24 時間に統一した。
// 未開始、進行中、3 巡の終了後で同じ。再接続では延ばさない。
// docs/draft-room.md の「実装で置いたこと」と同じ値。

export const SCHEMA_VERSION = 1;

// 経過時間であり、暦の日付ではない。最後に状態が変わった時刻から数える。
export const ROOM_RETENTION_MS = 24 * 60 * 60 * 1000;
