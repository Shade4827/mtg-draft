// 画面の接続状態。再接続するか、卓が消えたら止めるかを決める。

import {
  KICKED_CLOSE_CODE,
  LEFT_CLOSE_CODE,
  ROOM_EXPIRED_CLOSE_CODE,
  type RoomErrorCode,
  type RoomView,
  type ServerEvent,
} from "./draft-room";

export type RoomPresence =
  | "connecting"
  | "reconnecting"
  | "need_name"
  | "in_room"
  | "kicked"
  | "left"
  | "room_gone"
  | "room_started"
  | "room_full"
  | "invalid";

export interface RoomConnectionState {
  presence: RoomPresence;
  room: RoomView | null;
  actionError: string;
  stopped: boolean;
  kicked: boolean;
  pendingName: string | null;
  nameInput: string;
}

export function roomErrorMessage(code: RoomErrorCode): string {
  switch (code) {
    case "invalid_name":
    case "need_name":
      return "表示名は1文字から40文字にしてください。";
    case "invalid_participant":
      return "参加者を確認できません。ページを読み込み直してください。";
    case "room_gone":
      return "この部屋はもうありません。新しく作り直してください。";
    case "room_full":
      return "この部屋は満員です。参加できるのは4人までです。";
    case "room_started":
      return "ドラフトは始まっています。途中からは参加できません。";
    case "not_host":
      return "この操作は主催者だけができます。";
    case "not_in_room":
      return "あなたはこの部屋の参加者ではありません。";
    case "cannot_kick_host":
      return "主催者は追い出せません。";
    case "not_enough_players":
      return "4人そろうまで、あなたは始められません。";
    case "already_started":
      return "この部屋のドラフトは、すでに始まっています。";
    case "wrong_step":
      return "いまの進行では、この操作はできません。";
    case "need_count_confirm":
      return "枚数が違うときは、確認にチェックを入れてから登録してください。";
    case "need_selection":
      return "カードを1枚選んでから、確定してください。";
    case "invalid_card":
      return "このカードは登録できません。";
    case "too_many_packs":
      return "この巡に登録できるパックは4つまでです。";
    default:
      return "その操作はできませんでした。";
  }
}

export function applyRoomServerEvent(
  state: RoomConnectionState,
  event: ServerEvent,
  participantId: string,
): RoomConnectionState {
  if (event.type === "state") {
    const self = event.room.participants.find(
      (participant) => participant.participantId === participantId,
    );
    return {
      ...state,
      room: event.room,
      presence: "in_room",
      actionError: "",
      pendingName: null,
      nameInput: self ? self.displayName : state.nameInput,
    };
  }
  if (event.type === "kicked") {
    return { ...state, kicked: true, room: null, presence: "kicked", actionError: "" };
  }
  if (event.type === "left") return leaveRoomLocally(state);
  if (event.code === "need_name") return { ...state, presence: "need_name", actionError: "" };
  if (!state.room && event.code === "invalid_name") {
    return { ...state, presence: "need_name", actionError: roomErrorMessage(event.code) };
  }
  // 在室中でも、消えた卓の表示は残さない。文言は presence 側だけにする。
  if (event.code === "room_gone") {
    return { ...state, room: null, presence: "room_gone", stopped: true, actionError: "" };
  }
  if (!state.room && (event.code === "room_started" || event.code === "room_full")) {
    return { ...state, presence: event.code, stopped: true, actionError: "" };
  }
  return { ...state, actionError: roomErrorMessage(event.code) };
}

export function leaveRoomLocally(state: RoomConnectionState): RoomConnectionState {
  return {
    ...state,
    room: null,
    presence: "left",
    stopped: true,
    actionError: "",
    pendingName: null,
  };
}

export function applyRoomSocketClose(
  state: RoomConnectionState,
  code: number,
): { state: RoomConnectionState; retry: boolean } {
  if (state.stopped || state.kicked) return { state, retry: false };
  if (code === KICKED_CLOSE_CODE) {
    return {
      state: { ...state, kicked: true, room: null, presence: "kicked", actionError: "" },
      retry: false,
    };
  }
  if (code === LEFT_CLOSE_CODE) {
    return { state: leaveRoomLocally(state), retry: false };
  }
  if (code === ROOM_EXPIRED_CLOSE_CODE) {
    return {
      state: {
        ...state,
        room: null,
        presence: "room_gone",
        stopped: true,
        actionError: "",
      },
      retry: false,
    };
  }
  if (state.presence === "in_room") {
    return { state: { ...state, presence: "reconnecting" }, retry: true };
  }
  return { state, retry: true };
}
