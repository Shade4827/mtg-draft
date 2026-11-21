import { PLAYER_COUNT, type RoomView } from "#shared/draft-room";
import { roomErrorMessage, type RoomPresence } from "#shared/room-connection";

export interface RoomScreenProps {
  presence: RoomPresence;
  shareUrl: string;
  copied: boolean;
  nameInput: string;
  room: RoomView | null;
  participantId: string;
  actionError: string;
  confirmLeave?: boolean;
}

export function presenceNotice(presence: RoomPresence): string {
  switch (presence) {
    case "connecting":
      return "接続しています…";
    case "reconnecting":
      return "再接続しています…";
    case "invalid":
      return "このリンクのルームは見つかりません。";
    case "room_gone":
      return roomErrorMessage("room_gone");
    case "room_started":
      return roomErrorMessage("room_started");
    case "room_full":
      return roomErrorMessage("room_full");
    case "kicked":
      return "ルームから出されました。";
    case "left":
      return "退室しました。";
    default:
      return "";
  }
}

export function presenceIsFailure(presence: RoomPresence): boolean {
  return (
    presence === "invalid" ||
    presence === "room_gone" ||
    presence === "room_started" ||
    presence === "room_full"
  );
}

export function roomStatusLabel(room: RoomView): string {
  if (room.phase === "lobby") {
    if (room.participants.length < PLAYER_COUNT) {
      return `${room.participants.length} / ${PLAYER_COUNT}`;
    }
    return "4人そろいました";
  }
  const draft = room.draft;
  if (!draft) return "進行の状態がありません。ルームを作り直してください。";
  if (draft.step === "register") {
    return `${draft.round}巡目 · 登録 ${draft.registeredPackCount} / 4`;
  }
  if (draft.step === "pick") return `${draft.round}巡目 · ピック中`;
  return "ピックが終わりました";
}

export function roomStatusIsFailure(room: RoomView): boolean {
  return room.phase === "started" && room.draft == null;
}

export function leavePromptCopy(phase: RoomView["phase"] | undefined): {
  title: string;
  body: string;
  confirm: string;
} {
  if (phase === "started") {
    return {
      title: "この画面を離れますか？",
      body: "進行は続きます。同じリンクから戻れます。",
      confirm: "離れる",
    };
  }
  return {
    title: "退室しますか？",
    body: "参加者から外れます。",
    confirm: "退室する",
  };
}
