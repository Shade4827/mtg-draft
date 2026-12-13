// 画面の接続状態。再接続するか、卓が消えたら止めるかを決める。

import {
  KICKED_CLOSE_CODE,
  LEFT_CLOSE_CODE,
  MAX_PLAYERS,
  MIN_PLAYERS,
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

export function roomErrorMessage(code: RoomErrorCode, playerCount?: number): string {
  switch (code) {
    case "invalid_name":
    case "need_name":
      return "表示名は1〜40文字です。";
    case "invalid_participant":
      return "参加者を確認できません。";
    case "room_gone":
      return "この部屋はもうありません。";
    case "room_full":
      return "満員です。";
    case "room_started":
      return "開始済みのため参加できません。";
    case "not_host":
      return "主催者だけができます。";
    case "not_in_room":
      return "この部屋の参加者ではありません。";
    case "cannot_kick_host":
      return "主催者は追い出せません。";
    case "not_enough_players":
      return "4人そろうまで始められません。";
    case "already_started":
      return "すでに始まっています。";
    case "wrong_step":
      return "いまはこの操作ができません。";
    case "need_count_confirm":
      return "枚数を確認してください。";
    case "need_selection":
      return "カードを選んでください。";
    case "invalid_card":
      return "登録できないカードです。";
    case "too_many_packs":
      return packLimitMessage(playerCount);
    default:
      return "操作できませんでした。";
  }
}

export function applyRoomServerEvent(
  state: RoomConnectionState,
  event: ServerEvent,
): RoomConnectionState {
  if (event.type === "state") {
    const self = event.room.participants.find((participant) => participant.isYou);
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
  return {
    ...state,
    actionError: roomErrorMessage(event.code, state.room?.participants.length),
  };
}

function packLimitMessage(playerCount: number | undefined): string {
  if (
    playerCount != null &&
    Number.isInteger(playerCount) &&
    playerCount >= MIN_PLAYERS &&
    playerCount <= MAX_PLAYERS
  ) {
    return `パックは${playerCount}つまでです。`;
  }
  return "パックは人数までです。";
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
