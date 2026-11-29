// 最後に状態が変わってから 24 時間で、卓のストレージを消す。
// 未開始、進行中、終了後で同じ。再接続では延ばさない。暦の日付ではなく経過時間で数える。

export const SCHEMA_VERSION = 2;

export const ROOM_RETENTION_MS = 24 * 60 * 60 * 1000;
