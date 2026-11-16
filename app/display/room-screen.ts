import type { RoomPresence } from "#shared/room-connection";
import type { RoomView } from "#shared/draft-room";

export interface RoomScreenProps {
  presence: RoomPresence;
  shareUrl: string;
  copied: boolean;
  nameInput: string;
  room: RoomView | null;
  participantId: string;
  actionError: string;
}
