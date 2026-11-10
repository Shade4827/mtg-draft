import type { H3Event } from "h3";

interface RoomObjectId {
  toString(): string;
}

interface RoomStub {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface RoomNamespace {
  idFromName(name: string): RoomObjectId;
  get(id: RoomObjectId): RoomStub;
}

export function useRooms(event: H3Event): RoomNamespace {
  const env = event.context.cloudflare?.env as { ROOMS?: RoomNamespace } | undefined;
  const rooms = env?.ROOMS;
  if (!rooms) {
    throw createError({ statusCode: 503, statusMessage: "rooms_unavailable" });
  }
  return rooms;
}
