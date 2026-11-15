// ブラウザ側の接続状態。再接続と、卓が消えたあとの止まり方をサーバと揃える。

import {
  KICKED_CLOSE_CODE,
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
      return "表示名は1文字以上40文字以内にしてください。";
    case "invalid_participant":
      return "参加者の識別子が不正です。ページを読み込み直してください。";
    case "room_gone":
      return "このルームは残っていません。最初からやり直してください。";
    case "room_full":
      return "満員です。4人までです。";
    case "room_started":
      return "開始後は参加できません。";
    case "not_host":
      return "ホストだけが実行できます。";
    case "not_in_room":
      return "参加者ではありません。";
    case "cannot_kick_host":
      return "ホストは追い出せません。";
    case "not_enough_players":
      return "4人揃うまで開始できません。";
    case "already_started":
      return "すでに開始しています。";
    case "wrong_step":
      return "いまはその操作ができません。";
    case "need_count_confirm":
      return "枚数を確認してから登録してください。";
    case "need_selection":
      return "カードを選んでから確定してください。";
    case "invalid_card":
      return "登録できないカードです。";
    case "too_many_packs":
      return "この巡のパックは4つまでです。";
    default:
      return "操作できませんでした。";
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
    return { ...state, kicked: true, room: null, presence: "kicked" };
  }
  const next: RoomConnectionState = { ...state, actionError: roomErrorMessage(event.code) };
  if (event.code === "need_name") return { ...next, presence: "need_name" };
  // 在室中でも、消えた卓の表示は残さない。開き直しても同じ状態は戻らない。
  if (event.code === "room_gone") {
    return { ...next, room: null, presence: "room_gone", stopped: true };
  }
  if (next.room) return next;
  if (event.code === "room_started" || event.code === "room_full") {
    return { ...next, presence: event.code, stopped: true };
  }
  return next;
}

export function applyRoomSocketClose(
  state: RoomConnectionState,
  code: number,
): { state: RoomConnectionState; retry: boolean } {
  if (state.stopped || state.kicked) return { state, retry: false };
  if (code === KICKED_CLOSE_CODE) {
    return {
      state: { ...state, kicked: true, room: null, presence: "kicked" },
      retry: false,
    };
  }
  if (code === ROOM_EXPIRED_CLOSE_CODE) {
    return {
      state: {
        ...state,
        room: null,
        presence: "room_gone",
        stopped: true,
        actionError: roomErrorMessage("room_gone"),
      },
      retry: false,
    };
  }
  if (state.presence === "in_room") {
    return { state: { ...state, presence: "reconnecting" }, retry: true };
  }
  return { state, retry: true };
}
