import { isParticipantId, normalizeDisplayName } from "#shared/draft-room";
import { isRoomToken } from "#shared/room-token";
import { useRooms } from "../../utils/rooms";

interface CreateBody {
  participantId?: unknown;
  displayName?: unknown;
}

export default defineEventHandler(async (event) => {
  const body = (await readBody<CreateBody>(event)) ?? {};
  const participantId = typeof body.participantId === "string" ? body.participantId : "";
  const displayName = normalizeDisplayName(body.displayName);
  if (!isParticipantId(participantId)) {
    throw createError({ statusCode: 400, statusMessage: "invalid_participant" });
  }
  if (!displayName) {
    throw createError({ statusCode: 400, statusMessage: "invalid_name" });
  }

  const rooms = useRooms(event);
  const roomId = crypto.randomUUID();
  const response = await rooms
    .get(rooms.idFromName(roomId))
    .fetch("https://draft-room.internal/create", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ participantId, displayName }),
    });
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw createError({ statusCode: 503, statusMessage: "room_create_failed" });
  }
  const token =
    payload && typeof payload === "object" && "token" in payload ? payload.token : undefined;
  if (!response.ok || typeof token !== "string" || !isRoomToken(token)) {
    throw createError({ statusCode: 503, statusMessage: "room_create_failed" });
  }
  return { roomId, token };
});
