import { describe, expect, it } from "vite-plus/test";
import {
  KICKED_CLOSE_CODE,
  LEFT_CLOSE_CODE,
  ROOM_EXPIRED_CLOSE_CODE,
  type RoomView,
} from "../shared/draft-room";
import {
  applyRoomServerEvent,
  applyRoomSocketClose,
  leaveRoomLocally,
  type RoomConnectionState,
} from "../shared/room-connection";

const hostId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function view(): RoomView {
  return {
    phase: "started",
    hostParticipantId: hostId,
    participants: [
      {
        participantId: hostId,
        displayName: "ホスト",
        seat: 1,
        isHost: true,
        waiting: false,
        picking: true,
        registered: false,
      },
    ],
    draft: {
      round: 1,
      step: "pick",
      mode: "self",
      confirmedCount: 1,
      registeredPackCount: 0,
      direction: "ccw",
    },
    you: null,
  };
}

function connected(): RoomConnectionState {
  return {
    presence: "in_room",
    room: view(),
    actionError: "",
    stopped: false,
    kicked: false,
    pendingName: "一時",
    nameInput: "",
  };
}

describe("ルーム画面の接続", () => {
  it("hello の状態で表示名と在室に戻る", () => {
    const next = applyRoomServerEvent(
      { ...connected(), presence: "reconnecting", pendingName: "ホスト" },
      { type: "state", room: view() },
      hostId,
    );
    expect(next.presence).toBe("in_room");
    expect(next.pendingName).toBeNull();
    expect(next.nameInput).toBe("ホスト");
    expect(next.room?.phase).toBe("started");
  });

  it("在室中に卓が消えても、古い卓は残さず再接続を止める", () => {
    const next = applyRoomServerEvent(connected(), { type: "error", code: "room_gone" }, hostId);
    expect(next.presence).toBe("room_gone");
    expect(next.room).toBeNull();
    expect(next.stopped).toBe(true);
    expect(next.actionError).toBe("");
  });

  it("退室は追い出しと分け、画面のエラーには重ねない", () => {
    const next = applyRoomServerEvent(connected(), { type: "left" }, hostId);
    expect(next.presence).toBe("left");
    expect(next.room).toBeNull();
    expect(next.stopped).toBe(true);
    expect(next.kicked).toBe(false);
    expect(next.actionError).toBe("");
    expect(leaveRoomLocally(connected()).presence).toBe("left");
  });

  it("在室中の操作エラーでは卓を消さない", () => {
    const next = applyRoomServerEvent(connected(), { type: "error", code: "invalid_card" }, hostId);
    expect(next.presence).toBe("in_room");
    expect(next.room?.hostParticipantId).toBe(hostId);
    expect(next.stopped).toBe(false);
  });

  it("未参加の満員と開始後は止める", () => {
    const waiting: RoomConnectionState = { ...connected(), presence: "connecting", room: null };
    const full = applyRoomServerEvent(waiting, { type: "error", code: "room_full" }, hostId);
    expect(full.presence).toBe("room_full");
    expect(full.stopped).toBe(true);
    const started = applyRoomServerEvent(waiting, { type: "error", code: "room_started" }, hostId);
    expect(started.presence).toBe("room_started");
    expect(started.stopped).toBe(true);
  });

  it("切断は在室中だけ再接続の表示にし、期限切れと追い出しでは止め", () => {
    const dropped = applyRoomSocketClose(connected(), 1006);
    expect(dropped.retry).toBe(true);
    expect(dropped.state.presence).toBe("reconnecting");
    expect(dropped.state.room?.phase).toBe("started");

    const connecting = applyRoomSocketClose(
      { ...connected(), presence: "connecting", room: null },
      1006,
    );
    expect(connecting.retry).toBe(true);
    expect(connecting.state.presence).toBe("connecting");

    const expired = applyRoomSocketClose(connected(), ROOM_EXPIRED_CLOSE_CODE);
    expect(expired.retry).toBe(false);
    expect(expired.state.presence).toBe("room_gone");
    expect(expired.state.stopped).toBe(true);
    expect(expired.state.room).toBeNull();
    expect(expired.state.actionError).toBe("");

    const left = applyRoomSocketClose(connected(), LEFT_CLOSE_CODE);
    expect(left.retry).toBe(false);
    expect(left.state.presence).toBe("left");
    expect(left.state.stopped).toBe(true);
    expect(left.state.kicked).toBe(false);

    const kicked = applyRoomSocketClose(connected(), KICKED_CLOSE_CODE);
    expect(kicked.retry).toBe(false);
    expect(kicked.state.presence).toBe("kicked");
    expect(kicked.state.kicked).toBe(true);

    const stopped = applyRoomSocketClose({ ...connected(), stopped: true }, 1006);
    expect(stopped.retry).toBe(false);
    expect(stopped.state.presence).toBe("in_room");
  });
});
