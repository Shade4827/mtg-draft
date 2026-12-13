import { MAX_PLAYERS, MIN_PLAYERS, type RoomView } from "#shared/draft-room";
import { roomErrorMessage, type RoomPresence } from "#shared/room-connection";

export interface RoomScreenProps {
  presence: RoomPresence;
  shareUrl: string;
  copied: boolean;
  nameInput: string;
  room: RoomView | null;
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
      return "この部屋は見つかりません。";
    case "room_gone":
      return roomErrorMessage("room_gone");
    case "room_started":
      return roomErrorMessage("room_started");
    case "room_full":
      return roomErrorMessage("room_full");
    case "kicked":
      return "この部屋から出されました。";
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
  if (room.phase === "lobby") return lobbyCountLabel(room.participants.length);
  const draft = room.draft;
  if (!draft) return "進行がありません。";
  if (draft.step === "register") {
    return `${draft.round}巡目 · 登録 ${draft.registeredPackCount} / ${room.participants.length}`;
  }
  if (draft.step === "pick") return `${draft.round}巡目 · ピック中`;
  return "3巡が終わりました";
}

export function lobbyCountLabel(count: number): string {
  if (count < MIN_PLAYERS) return `${count} / ${MIN_PLAYERS}`;
  if (count < MAX_PLAYERS) return `${count}人（${MAX_PLAYERS}人まで）`;
  return `${count}人そろいました`;
}

export function roomStatusIsFailure(room: RoomView): boolean {
  return room.phase === "started" && room.draft == null;
}

export function leavePromptCopy(phase: RoomView["phase"] | undefined): {
  title: string;
  body: string;
  action: string;
  confirm: string;
} {
  if (phase === "started") {
    return {
      title: "この画面を離れますか？",
      body: "進行は続きます。同じリンクで戻れます。",
      action: "離れる",
      confirm: "離れる",
    };
  }
  return {
    title: "この部屋を出ますか？",
    body: "参加者から外れます。",
    action: "出る",
    confirm: "出る",
  };
}
