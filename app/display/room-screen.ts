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
      return "部屋に接続しています…";
    case "reconnecting":
      return "部屋に再接続しています…";
    case "invalid":
      return "このリンクの部屋は見つかりません。トップから新しく作れます。";
    case "room_gone":
      return roomErrorMessage("room_gone");
    case "room_started":
      return roomErrorMessage("room_started");
    case "room_full":
      return roomErrorMessage("room_full");
    case "kicked":
      return "主催者に、この部屋から出されました。";
    case "left":
      return "この部屋から退室しました。";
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
  if (!draft) return "進行の状態がありません。部屋を作り直してください。";
  if (draft.step === "register") {
    return `${draft.round}巡目 · 登録 ${draft.registeredPackCount} / 4`;
  }
  if (draft.step === "pick") return `${draft.round}巡目 · ピック中`;
  return "3巡が終わりました";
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
      body: "ドラフトは続きます。同じリンクを開けば、あなたの番に戻れます。",
      action: "この画面を離れる",
      confirm: "離れる",
    };
  }
  return {
    title: "この部屋から出ますか？",
    body: "あなたは参加者から外れ、ほかの人の画面からも消えます。",
    action: "この部屋を出る",
    confirm: "出る",
  };
}

export function joinHint(presence: RoomPresence): string {
  if (presence === "kicked") return "もう一度参加するなら、表示名を入れてください。";
  if (presence === "left") return "戻るなら、表示名を入れて参加してください。";
  return "この部屋に参加するには、あなたの表示名を入れてください。";
}
