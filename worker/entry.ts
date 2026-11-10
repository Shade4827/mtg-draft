// @ts-nocheck
// Nitro の Worker 入口の型定義は @cloudflare/workers-types を参照する。
// その巨大なグローバル型を Nuxt のサーバ設定へ混ぜると DOM の型と衝突する。
// このファイルは WebSocket の転送と DraftRoom の export だけなので、型検査は room-object.ts に任せる。
import nitroEntry from "nitropack/presets/cloudflare/runtime/cloudflare-module";
import { isRoomId } from "../shared/draft-room";
import { DraftRoom } from "./room-object";

export { DraftRoom };

export default {
  ...nitroEntry,
  async fetch(request, env, ctx) {
    const proxied = proxyRoomSocket(request, env);
    if (proxied) return proxied;
    return nitroEntry.fetch(request, env, ctx);
  },
};

function proxyRoomSocket(request, env) {
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return null;
  const url = new URL(request.url);
  const match = /^\/rooms\/([^/]+)\/ws$/.exec(url.pathname);
  if (!match) return null;
  let roomId = "";
  try {
    roomId = decodeURIComponent(match[1] ?? "");
  } catch {
    return new Response("invalid room", { status: 400 });
  }
  if (!isRoomId(roomId)) return new Response("invalid room", { status: 400 });
  const rooms = env?.ROOMS;
  if (!rooms) return new Response("rooms_unavailable", { status: 503 });
  return rooms.get(rooms.idFromName(roomId)).fetch(request);
}
