import { describe, expect, it } from "vite-plus/test";
import { registerModeText } from "../app/display/draft-board-display";
import { lobbyCountLabel, roomStatusLabel } from "../app/display/room-screen";
import type { RoomView } from "../shared/draft-room";
import { roomErrorMessage } from "../shared/room-connection";

function started(count: number): RoomView {
  return {
    phase: "started",
    youAreHost: true,
    participants: Array.from({ length: count }, (_, index) => ({
      publicId: `11111111-1111-4111-8111-${(index + 1).toString(16).padStart(12, "0")}`,
      displayName: `P${index + 1}`,
      seat: index + 1,
      isHost: index === 0,
      isYou: index === 0,
      waiting: false,
      picking: false,
      registered: false,
    })),
    draft: {
      round: 1,
      step: "register",
      mode: "host",
      confirmedCount: null,
      registeredPackCount: 2,
      direction: "ccw",
    },
    you: null,
  };
}

describe("人数の表示", () => {
  it("3 人は開始前、4 から 7 人は上限を出し、8 人はそろったと出す", () => {
    expect(lobbyCountLabel(3)).toBe("3 / 4");
    expect(lobbyCountLabel(4)).toBe("4人（8人まで）");
    expect(lobbyCountLabel(7)).toBe("7人（8人まで）");
    expect(lobbyCountLabel(8)).toBe("8人そろいました");
  });

  it("登録の分母とパック上限は、その卓の人数になる", () => {
    expect(roomStatusLabel(started(4))).toBe("1巡目 · 登録 2 / 4");
    expect(roomStatusLabel(started(8))).toBe("1巡目 · 登録 2 / 8");
    expect(registerModeText("host", true, 4)).toBe("4人分を登録");
    expect(registerModeText("host", true, 8)).toBe("8人分を登録");
    expect(registerModeText("host", false, 6)).toBe("主催者が登録");
    expect(roomErrorMessage("too_many_packs", 4)).toBe("パックは4つまでです。");
    expect(roomErrorMessage("too_many_packs", 8)).toBe("パックは8つまでです。");
    expect(roomErrorMessage("too_many_packs", 9)).toBe("パックは人数までです。");
    expect(roomErrorMessage("too_many_packs")).toBe("パックは人数までです。");
    expect(roomErrorMessage("not_enough_players")).toBe("4人そろうまで始められません。");
  });
});
